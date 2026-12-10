import { Vector3 } from 'three';
import type { CameraPreset } from '../photo/cameraPresets.ts';
import type { PhotoBar, PhotoSize } from '../photo/photoBar.ts';
import type { Look } from '../render/look.ts';
import type { CityInstance } from './cityInstance.ts';
import type { CityScene } from './cityScene.ts';
import { withView } from './router.ts';

export interface PhotoTarget {
  readonly repo: string;
  /** Date of the data shown (a snapshot's date, or when the city was loaded). */
  readonly date: number;
  readonly instance: CityInstance;
}

export interface PhotoControlOptions {
  readonly root: HTMLElement;
  readonly scene: CityScene;
  readonly target: () => PhotoTarget | null;
  /** The visitor's own look, restored when photo mode ends. */
  readonly look: () => Look;
  readonly onToggle: (open: boolean) => void;
  /** The shareable hash of what is on screen (no tour, no view). */
  readonly shareHash: () => string;
  readonly showImage: (blob: Blob, fileName: string, alt: string) => void;
  /** Its code could not be downloaded (the next attempt tries again). */
  readonly onLoadError: (error: unknown) => void;
}

/**
 * Photo mode: hides the interface, offers camera presets, light and output
 * size, exports a captioned picture and copies a link to the exact view.
 * The bar and its caption code load on first use.
 */
export class PhotoControl {
  private readonly options: PhotoControlOptions;
  private bar: PhotoBar | null = null;
  private loading: Promise<PhotoBar> | null = null;
  private isOpen = false;
  private generation = 0;

  constructor(options: PhotoControlOptions) {
    this.options = options;
  }

  get open(): boolean {
    return this.isOpen;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else void this.show();
  }

  async show(): Promise<void> {
    if (!this.options.target()) return;
    this.isOpen = true;
    const generation = ++this.generation;
    this.options.onToggle(true);
    let bar: PhotoBar;
    try {
      bar = await this.load();
    } catch (error) {
      // A failed download is not remembered: the next attempt fetches again.
      this.loading = null;
      if (generation === this.generation) this.close();
      this.options.onLoadError(error);
      return;
    }
    if (generation !== this.generation) return;
    this.options.root.dataset.photo = 'on';
    bar.show();
    bar.element.focus({ preventScroll: true });
    this.options.scene.stage.requestRender();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.generation++;
    delete this.options.root.dataset.photo;
    this.bar?.hide();
    this.options.scene.setLook(this.options.look());
    this.options.onToggle(false);
  }

  refresh(): void {
    this.bar?.refresh();
  }

  private load(): Promise<PhotoBar> {
    if (this.bar) return Promise.resolve(this.bar);
    this.loading ??= import('../photo/photoBar.ts').then(({ PhotoBar: Bar }) => {
      const bar = new Bar({
        camera: (preset) => {
          void this.camera(preset);
        },
        light: (time) => {
          const look = this.options.look();
          this.options.scene.setLook({
            ...look,
            timeOfDay: time === 'look' ? look.timeOfDay : time,
          });
        },
        capture: async (size) => {
          await this.capture(size);
        },
        copyView: () => this.copyView(),
        exit: () => {
          this.close();
        },
      });
      this.options.root.append(bar.element);
      this.bar = bar;
      return bar;
    });
    return this.loading;
  }

  private async camera(preset: CameraPreset): Promise<void> {
    const target = this.options.target();
    if (!target) return;
    const { presetView } = await import('../photo/cameraPresets.ts');
    const { instance } = target;
    let tallest = 0;
    for (const building of instance.model.buildings) {
      tallest = Math.max(tallest, instance.view.heightOf(building.id));
    }
    const camera = this.options.scene.stage.camera;
    const view = presetView(preset, {
      center: [instance.offsetX, 0, 0],
      size: instance.layout.size,
      tallest,
      fov: camera.fov,
      aspect: camera.aspect,
    });
    this.options.scene.rig.goTo(new Vector3(...view.position), new Vector3(...view.target));
  }

  private async capture(size: PhotoSize): Promise<void> {
    const target = this.options.target();
    if (!target) return;
    const canvas = this.options.scene.stage.captureFrameAt(size.width, size.height);
    const [{ drawCaption }, { canvasToPng }] = await Promise.all([
      import('../export/caption.ts'),
      import('../export/cityCard.ts'),
    ]);
    drawCaption(canvas, target.repo, target.date);
    const blob = await canvasToPng(canvas);
    const name = `${target.repo.replace('/', '-')}-code-city-${String(canvas.width)}x${String(canvas.height)}.png`;
    this.options.showImage(blob, name, target.repo);
  }

  private async copyView(): Promise<boolean> {
    const { camera, controls } = this.options.scene.stage;
    const hash = withView(this.options.shareHash(), {
      position: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.target.x, controls.target.y, controls.target.z],
    });
    // The address bar shows the view too, without reloading the city.
    window.history.replaceState(null, '', hash);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false;
    }
  }
}
