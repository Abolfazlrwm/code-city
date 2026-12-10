import type { ChangeReport, TimelineCity, TimelinePanel } from '../timeline/timelinePanel.ts';
import type { CityInstance } from './cityInstance.ts';
import type { CityScene } from './cityScene.ts';

export interface TimelineTarget {
  readonly city: TimelineCity;
  readonly instance: CityInstance;
}

export interface TimelineControlOptions {
  readonly mount: (element: HTMLElement) => void;
  readonly scene: CityScene;
  readonly target: () => TimelineTarget | null;
  readonly onToggle: (open: boolean, restoreFocus: boolean) => void;
  /** Its code could not be downloaded (the next attempt tries again). */
  readonly onLoadError: (error: unknown) => void;
}

/** Loads the commit timeline on first use and lets it light up the city on stage. */
export class TimelineControl {
  readonly elementId = 'timeline-panel';
  private readonly options: TimelineControlOptions;
  private panel: TimelinePanel | null = null;
  private loading: Promise<TimelinePanel> | null = null;
  private isOpen = false;
  private generation = 0;
  private lit: CityInstance | null = null;

  constructor(options: TimelineControlOptions) {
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
    let panel: TimelinePanel;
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
    panel.show(current.city);
    panel.element.focus({ preventScroll: true });
  }

  close(restoreFocus = false): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.generation++;
    this.panel?.hide();
    this.panel?.showChanges(null);
    this.options.onToggle(false, restoreFocus);
  }

  /** Open the timeline with what a refresh found. */
  async report(report: ChangeReport): Promise<void> {
    if (!this.isOpen) await this.show();
    this.panel?.showChanges(report);
  }

  /** New activity or language: redraw. */
  refresh(): void {
    if (!this.isOpen || !this.panel) return;
    const current = this.options.target();
    if (!current) {
      this.close();
      return;
    }
    this.panel.show(current.city);
  }

  private load(): Promise<TimelinePanel> {
    if (this.panel) return Promise.resolve(this.panel);
    this.loading ??= import('../timeline/timelinePanel.ts').then(({ TimelinePanel: Panel }) => {
      const { scene } = this.options;
      const panel = new Panel({
        light: (paths, frame, links = []) => {
          const current = this.options.target();
          if (this.lit && this.lit !== current?.instance) {
            scene.setSpotlight(this.lit, null);
            scene.setRoute(this.lit, null);
          }
          if (!current) return;
          this.lit = current.instance;
          const model = current.instance.model;
          const edges: [number, number][] = [];
          for (const [from, to] of links) {
            const a = model.buildingForFile.get(from);
            const b = model.buildingForFile.get(to);
            if (a && b && a.id !== b.id) edges.push([a.id, b.id]);
          }
          scene.setRoute(current.instance, edges.length > 0 ? edges : null);
          if (paths === null) {
            scene.setSpotlight(current.instance, null);
            return;
          }
          const ids = new Set<number>();
          for (const path of paths) {
            const building = current.instance.model.buildingForFile.get(path);
            if (building) ids.add(building.id);
          }
          scene.setSpotlight(current.instance, ids);
          if (frame && ids.size > 0) scene.frameBuildings(current.instance, ids);
        },
        selectFile: (path) => {
          const current = this.options.target();
          const building = current?.instance.model.buildingForFile.get(path);
          if (current && building) scene.select(current.instance, building);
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
}
