import type { QuestCity, QuestPanel } from '../quests/questPanel.ts';
import type { CityInstance } from './cityInstance.ts';
import type { CityScene } from './cityScene.ts';

export interface QuestTarget {
  readonly city: QuestCity;
  readonly instance: CityInstance;
}

export interface QuestControlOptions {
  readonly mount: (element: HTMLElement) => void;
  readonly scene: CityScene;
  readonly target: () => QuestTarget | null;
  readonly onToggle: (open: boolean, restoreFocus: boolean) => void;
  /** Its code could not be downloaded (the next attempt tries again). */
  readonly onLoadError: (error: unknown) => void;
}

/** Loads City Quests on first use and connects them to the city on stage. */
export class QuestControl {
  readonly elementId = 'quest-panel';
  private readonly options: QuestControlOptions;
  private panel: QuestPanel | null = null;
  private loading: Promise<QuestPanel> | null = null;
  private isOpen = false;
  private generation = 0;
  private lit: CityInstance | null = null;

  constructor(options: QuestControlOptions) {
    this.options = options;
  }

  get open(): boolean {
    return this.isOpen;
  }

  toggle(): void {
    if (this.isOpen) this.close(true);
    else void this.show();
  }

  async show(): Promise<void> {
    if (!this.options.target()) return;
    this.isOpen = true;
    const generation = ++this.generation;
    this.options.onToggle(true, false);
    let panel: QuestPanel;
    try {
      panel = await this.load();
    } catch (error) {
      // A failed download is not remembered: the next attempt fetches again.
      this.loading = null;
      if (generation === this.generation) this.close();
      this.options.onLoadError(error);
      return;
    }
    if (generation !== this.generation) return;
    const current = this.options.target();
    if (!current) {
      this.close();
      return;
    }
    const shown = panel.show(current.city);
    panel.element.focus({ preventScroll: true });
    await shown;
  }

  close(restoreFocus = false): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.generation++;
    this.panel?.hide();
    this.options.onToggle(false, restoreFocus);
  }

  /** New data or language: re-plan (the report is shared and cached). */
  refresh(): void {
    if (!this.isOpen || !this.panel) return;
    const current = this.options.target();
    if (!current) {
      this.close();
      return;
    }
    void this.panel.show(current.city);
  }

  /** A building was selected: maybe it answers the quest. */
  check(path: string | null): void {
    if (this.isOpen) this.panel?.check(path);
  }

  private load(): Promise<QuestPanel> {
    if (this.panel) return Promise.resolve(this.panel);
    this.loading ??= import('../quests/questPanel.ts').then(({ QuestPanel: Panel }) => {
      const { scene } = this.options;
      const panel = new Panel({
        showMe: (paths) => {
          const current = this.options.target();
          if (!current) return;
          const ids = new Set<number>();
          for (const path of paths) {
            const building = current.city.model.buildingForFile.get(path);
            if (building) ids.add(building.id);
          }
          this.clear();
          this.lit = current.instance;
          scene.setSpotlight(current.instance, ids);
          scene.frameBuildings(current.instance, ids);
        },
        clearCity: () => {
          this.clear();
        },
        close: () => {
          this.close(true);
        },
      });
      this.options.mount(panel.element);
      this.panel = panel;
      return panel;
    });
    return this.loading;
  }

  private clear(): void {
    if (this.lit) this.options.scene.setSpotlight(this.lit, null);
    this.lit = null;
  }
}
