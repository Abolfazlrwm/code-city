import './photo.css';
import type { StringKey } from '../i18n/en.ts';
import { t } from '../i18n/i18n.ts';
import type { TimeOfDay } from '../render/look.ts';
import { h, icon, replaceChildren } from '../ui/dom.ts';
import type { CameraPreset } from './cameraPresets.ts';
import { CAMERA_PRESETS } from './cameraPresets.ts';

export interface PhotoSize {
  readonly id: string;
  /** A name everyone writes the same way ("4K"), or a translated one. */
  readonly label: { readonly text: string } | { readonly key: StringKey };
  readonly width: number;
  readonly height: number;
}

export const PHOTO_SIZES: readonly PhotoSize[] = [
  { id: '1080p', label: { text: '1080p' }, width: 1920, height: 1080 },
  { id: '1440p', label: { text: '1440p' }, width: 2560, height: 1440 },
  { id: '4k', label: { text: '4K' }, width: 3840, height: 2160 },
  { id: 'square', label: { key: 'photo.size.square' }, width: 2048, height: 2048 },
];

const LIGHTS: readonly (TimeOfDay | 'look')[] = ['look', 'day', 'sunset', 'night'];

export interface PhotoHost {
  camera(preset: CameraPreset): void;
  /** A time of day for the photo, or 'look' for the visitor's own setting. */
  light(time: TimeOfDay | 'look'): void;
  capture(size: PhotoSize): Promise<void>;
  copyView(): Promise<boolean>;
  exit(): void;
}

/**
 * Photo mode's floating bar: camera presets, light, output size, a captured
 * picture and a link to the exact view. The rest of the interface hides.
 */
export class PhotoBar {
  readonly element: HTMLElement;
  private readonly host: PhotoHost;
  private readonly status = h('p', { class: 'photo-status', attrs: { 'aria-live': 'polite' } });
  private readonly cameraGroup: HTMLElement;
  private readonly lightGroup: HTMLElement;
  private readonly sizeGroup: HTMLElement;
  private readonly captureButton: HTMLButtonElement;
  private camera: CameraPreset | null = null;
  private lighting: TimeOfDay | 'look' = 'look';
  private size: PhotoSize = PHOTO_SIZES[0] ?? {
    id: '1080p',
    label: { text: '1080p' },
    width: 1920,
    height: 1080,
  };

  constructor(host: PhotoHost) {
    this.host = host;
    this.cameraGroup = h('div', {
      class: 'segmented',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'photo.camera' },
    });
    this.lightGroup = h('div', {
      class: 'segmented',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'photo.light' },
    });
    this.sizeGroup = h('div', {
      class: 'segmented',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'photo.size' },
    });
    this.captureButton = h(
      'button',
      {
        class: 'button primary photo-capture',
        attrs: { type: 'button' },
        on: {
          click: () => {
            void this.capture();
          },
        },
      },
      icon('camera', 16),
      h('span', { i18n: 'photo.capture' }),
    );
    this.element = h(
      'section',
      {
        class: 'photo-bar',
        id: 'photo-bar',
        attrs: { 'aria-labelledby': 'photo-title', tabindex: '-1' },
        on: {
          keydown: (event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              this.host.exit();
            }
          },
        },
      },
      h(
        'header',
        { class: 'photo-head' },
        h('h2', { class: 'photo-title', id: 'photo-title', i18n: 'photo.title' }),
        h('p', { class: 'photo-hint', i18n: 'photo.hint' }),
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'photo.exit', 'aria-label': 'photo.exit' },
            on: {
              click: () => {
                this.host.exit();
              },
            },
          },
          icon('close'),
        ),
      ),
      h(
        'div',
        { class: 'photo-rows' },
        h(
          'div',
          { class: 'photo-row' },
          h('span', { class: 'photo-label', i18n: 'photo.camera' }),
          this.cameraGroup,
        ),
        h(
          'div',
          { class: 'photo-row' },
          h('span', { class: 'photo-label', i18n: 'photo.light' }),
          this.lightGroup,
        ),
        h(
          'div',
          { class: 'photo-row' },
          h('span', { class: 'photo-label', i18n: 'photo.size' }),
          this.sizeGroup,
        ),
      ),
      h(
        'div',
        { class: 'photo-actions' },
        h(
          'button',
          {
            class: 'button ghost',
            attrs: { type: 'button' },
            on: {
              click: () => {
                void this.host.copyView().then((copied) => {
                  this.status.textContent = t(copied ? 'photo.copied' : 'photo.copyFailed');
                });
              },
            },
          },
          icon('link', 15),
          h('span', { i18n: 'photo.copyView' }),
        ),
        this.captureButton,
      ),
      this.status,
    );
    this.element.hidden = true;
    this.render();
  }

  show(): void {
    this.camera = null;
    this.lighting = 'look';
    this.status.textContent = '';
    this.element.hidden = false;
    this.render();
  }

  hide(): void {
    this.element.hidden = true;
  }

  refresh(): void {
    this.render();
  }

  private render(): void {
    const option = (label: string, pressed: boolean, onClick: () => void): HTMLButtonElement =>
      h('button', {
        class: 'segment',
        text: label,
        attrs: { type: 'button', 'aria-pressed': pressed ? 'true' : 'false' },
        on: { click: onClick },
      });
    replaceChildren(
      this.cameraGroup,
      ...CAMERA_PRESETS.map((preset) =>
        option(t(`photo.camera.${preset}`), preset === this.camera, () => {
          this.camera = preset;
          this.host.camera(preset);
          this.render();
        }),
      ),
    );
    replaceChildren(
      this.lightGroup,
      ...LIGHTS.map((light) =>
        option(
          t(light === 'look' ? 'photo.light.look' : `setting.time.${light}`),
          light === this.lighting,
          () => {
            this.lighting = light;
            this.host.light(light);
            this.render();
          },
        ),
      ),
    );
    replaceChildren(
      this.sizeGroup,
      ...PHOTO_SIZES.map((size) =>
        option(
          'key' in size.label ? t(size.label.key) : size.label.text,
          size.id === this.size.id,
          () => {
            this.size = size;
            this.render();
          },
        ),
      ),
    );
  }

  private async capture(): Promise<void> {
    this.captureButton.disabled = true;
    this.status.textContent = t('photo.taking');
    try {
      await this.host.capture(this.size);
      this.status.textContent = '';
    } finally {
      this.captureButton.disabled = false;
    }
  }
}
