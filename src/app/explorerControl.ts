import type { ArchitectureExplorer, ExplorerCity, ExplorerHost } from '../explorer/explorer.ts';
import type { CityInstance } from './cityInstance.ts';
import type { CityScene } from './cityScene.ts';

/** The single city the explorer may describe, with its instance on the stage. */
export interface ExplorerTarget {
  readonly city: ExplorerCity;
  readonly instance: CityInstance;
}

export interface ExplorerControlOptions {
  readonly mount: (element: HTMLElement) => void;
  readonly scene: CityScene;
  /** Today's single city, or null (compare mode, time travel, no city). */
  readonly target: () => ExplorerTarget | null;
  /** The panel opened or closed (keep buttons and other panels in step). */
  readonly onToggle: (open: boolean, restoreFocus: boolean) => void;
  /** Phones: panels are sheets over the city, so get out of the way after a jump. */
  readonly compact: () => boolean;
  /** Its code could not be downloaded (the next attempt tries again). */
  readonly onLoadError: (error: unknown) => void;
}

/**
 * Owns the Architecture Explorer for the app: loads its chunk on first use,
 * and answers its requests (fly, select, spotlight, lens) on the city that
 * is on stage. Keeps the controller's interface to a handful of calls.
 */
export class ExplorerControl {
  private readonly options: ExplorerControlOptions;
  private explorer: ArchitectureExplorer | null = null;
  private loading: Promise<ArchitectureExplorer> | null = null;
  private isOpen = false;
  /** Counts opens and closes, so a slow chunk load cannot reopen a closed panel. */
  private generation = 0;
  /** The instance whose look the explorer changed (to restore it on close). */
  private touched: CityInstance | null = null;

  constructor(options: ExplorerControlOptions) {
    this.options = options;
  }

  get open(): boolean {
    return this.isOpen;
  }

  /** The explorer once loaded (for tests and quests). */
  get instance(): ArchitectureExplorer | null {
    return this.explorer;
  }

  readonly elementId = 'explorer-panel';

  toggle(): void {
    if (this.isOpen) this.close(true);
    else void this.show();
  }

  async show(): Promise<void> {
    const target = this.options.target();
    if (!target) return;
    this.isOpen = true;
    const generation = ++this.generation;
    this.options.onToggle(true, false);
    let explorer: ArchitectureExplorer;
    try {
      explorer = await this.load();
    } catch (error) {
      // A failed download is not remembered: the next attempt fetches again.
      this.loading = null;
      if (generation === this.generation) this.close();
      this.options.onLoadError(error);
      return;
    }
    // Closed (or reopened) while the chunk was loading.
    if (generation !== this.generation) return;
    const current = this.options.target();
    if (!current) {
      this.close();
      return;
    }
    const shown = explorer.show(current.city);
    explorer.element.focus({ preventScroll: true });
    await shown;
    const selected = current.instance.selectedBuilding;
    explorer.reveal(selected?.fileCount === 1 ? selected.path : null);
  }

  close(restoreFocus = false): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.generation++;
    this.explorer?.hide();
    this.options.onToggle(false, restoreFocus);
  }

  /** New data or a new language: redraw (re-analyzing only when the data changed). */
  refresh(): void {
    if (!this.isOpen || !this.explorer) return;
    const target = this.options.target();
    if (!target) {
      this.close();
      return;
    }
    void this.explorer.show(target.city);
  }

  /** A building was selected in the city (null: cleared). */
  reveal(path: string | null): void {
    if (this.isOpen) this.explorer?.reveal(path);
  }

  private load(): Promise<ArchitectureExplorer> {
    if (this.explorer) return Promise.resolve(this.explorer);
    this.loading ??= import('../explorer/explorer.ts').then(
      ({ ArchitectureExplorer: Explorer }) => {
        const explorer = new Explorer(this.host());
        this.options.mount(explorer.element);
        this.explorer = explorer;
        return explorer;
      },
    );
    return this.loading;
  }

  private host(): ExplorerHost {
    const { scene } = this.options;
    const target = (): ExplorerTarget | null => {
      const current = this.options.target();
      if (current && current.instance !== this.touched) {
        this.restore();
        this.touched = current.instance;
      }
      return current;
    };
    const after = (): void => {
      if (this.options.compact()) this.close();
    };
    return {
      selectFile: (path) => {
        const current = target();
        const building = current?.city.model.buildingForFile.get(path);
        if (!current || !building) return;
        after();
        if (building.fileCount > 1) {
          scene.focusDistrict(current.instance, building.dir);
        } else {
          scene.select(current.instance, building);
        }
      },
      focusFolder: (path) => {
        const current = target();
        if (!current) return;
        after();
        const districts = current.instance.layout.districts;
        if (districts.some((district) => district.path === path)) {
          scene.focusDistrict(current.instance, path);
          return;
        }
        // A folder merged into a longer district name, or the root's own files.
        const prefix = path === '' ? '' : `${path}/`;
        const ids = current.city.model.buildings
          .filter((building) => building.atHead && building.path.startsWith(prefix))
          .map((building) => building.id);
        scene.frameBuildings(current.instance, ids);
      },
      showInCity: (paths, links) => {
        const current = target();
        if (!current) return;
        const model = current.city.model;
        const ids = new Set<number>();
        for (const path of paths) {
          const building = model.buildingForFile.get(path);
          if (building) ids.add(building.id);
        }
        const edges: [number, number][] = [];
        for (const [from, to] of links) {
          const a = model.buildingForFile.get(from);
          const b = model.buildingForFile.get(to);
          if (a && b && a.id !== b.id) edges.push([a.id, b.id]);
        }
        scene.setSpotlight(current.instance, ids);
        scene.setRoute(current.instance, edges);
        if (ids.size > 0) scene.frameBuildings(current.instance, ids);
      },
      clearCity: () => {
        const current = target();
        if (!current) return;
        scene.setSpotlight(current.instance, null);
        scene.setRoute(current.instance, null);
      },
      setLens: (colors) => {
        const current = target();
        if (current) scene.setLens(current.instance, colors);
      },
      close: () => {
        this.close(true);
      },
    };
  }

  /** Give a previous city back its ordinary look. */
  private restore(): void {
    const previous = this.touched;
    if (!previous) return;
    const { scene } = this.options;
    scene.setSpotlight(previous, null);
    scene.setRoute(previous, null);
    scene.setLens(previous, null);
    this.touched = null;
  }
}
