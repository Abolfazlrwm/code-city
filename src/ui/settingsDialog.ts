import type { StringKey } from '../i18n/en.ts';
import { formatNumber } from '../i18n/i18n.ts';
import type { HeightScale } from '../model/metrics.ts';
import { HEIGHT_SCALES } from '../model/metrics.ts';
import type { Look, PresetId } from '../render/look.ts';
import {
  applyPreset,
  DEFAULT_LOOK,
  LOOK_CHOICES,
  matchPreset,
  PRESET_IDS,
} from '../render/look.ts';
import { h } from './dom.ts';

export interface SettingsState {
  readonly look: Look;
  readonly heightScale: HeightScale;
  /** Dependency roads. */
  readonly roads: boolean;
  /** Weather particles, clouds, lightning and fire. */
  readonly life: boolean;
}

type Sync = (state: SettingsState) => void;

const HEIGHT_KEYS: Record<HeightScale, StringKey> = {
  sqrt: 'height.sqrt',
  linear: 'height.linear',
  log: 'height.log',
};

/** Visual style, time of day, quality and comfort, applied live and remembered. */
export class SettingsDialog {
  readonly element: HTMLDialogElement;
  private state: SettingsState = {
    look: DEFAULT_LOOK,
    heightScale: 'sqrt',
    roads: true,
    life: true,
  };
  private onChange: ((next: SettingsState) => void) | null = null;
  private readonly syncs: Sync[] = [];

  constructor() {
    const body = h(
      'div',
      { class: 'dialog-body settings-body' },
      h(
        'header',
        { class: 'settings-head' },
        h('h2', { class: 'dialog-title', id: 'settings-title', i18n: 'settings.title' }),
        h('p', { class: 'dialog-text', i18n: 'settings.intro' }),
      ),
      h(
        'fieldset',
        { class: 'settings-group' },
        h('legend', { i18n: 'settings.presets' }),
        this.presets(),
      ),
      h(
        'fieldset',
        { class: 'settings-group' },
        h('legend', { i18n: 'settings.atmosphere' }),
        this.choice(
          'setting.time',
          LOOK_CHOICES.timeOfDay,
          (s) => s.look.timeOfDay,
          (s, v) => this.withLook(s, { timeOfDay: v }),
        ),
        this.choice(
          'setting.weather',
          LOOK_CHOICES.weather,
          (s) => s.look.weather,
          (s, v) => this.withLook(s, { weather: v }),
        ),
        this.choice(
          'setting.windows',
          LOOK_CHOICES.windows,
          (s) => s.look.windows,
          (s, v) => this.withLook(s, { windows: v }),
        ),
        this.switch(
          'setting.streets',
          (s) => s.look.streets,
          (s, v) => this.withLook(s, { streets: v }),
        ),
        this.switch(
          'setting.atmosphere',
          (s) => s.look.atmosphere,
          (s, v) => this.withLook(s, { atmosphere: v }),
        ),
        this.switch(
          'setting.traffic',
          (s) => s.look.traffic,
          (s, v) => this.withLook(s, { traffic: v }),
        ),
        this.switch(
          'life.toggle',
          (s) => s.life,
          (s, v) => ({ ...s, life: v }),
        ),
      ),
      h(
        'fieldset',
        { class: 'settings-group' },
        h('legend', { i18n: 'settings.city' }),
        this.choice(
          'setting.density',
          LOOK_CHOICES.density,
          (s) => s.look.density,
          (s, v) => this.withLook(s, { density: v }),
          'setting.density.hint',
        ),
        this.choice(
          'height.label',
          HEIGHT_SCALES,
          (s) => s.heightScale,
          (s, v) => ({ ...s, heightScale: v }),
          undefined,
          (v) => HEIGHT_KEYS[v],
        ),
        this.switch(
          'roads.toggle',
          (s) => s.roads,
          (s, v) => ({ ...s, roads: v }),
        ),
        this.switch(
          'setting.labels',
          (s) => s.look.labels,
          (s, v) => this.withLook(s, { labels: v }),
        ),
      ),
      h(
        'fieldset',
        { class: 'settings-group' },
        h('legend', { i18n: 'settings.comfort' }),
        this.choice(
          'setting.quality',
          LOOK_CHOICES.quality,
          (s) => s.look.quality,
          (s, v) => this.withLook(s, { quality: v }),
          'setting.quality.hint',
        ),
        this.speed(),
        this.choice(
          'setting.motion',
          LOOK_CHOICES.motion,
          (s) => s.look.motion,
          (s, v) => this.withLook(s, { motion: v }),
        ),
      ),
      h(
        'div',
        { class: 'dialog-actions' },
        h('button', {
          class: 'button ghost',
          attrs: { type: 'button' },
          i18n: 'settings.reset',
          on: {
            click: () => {
              this.commit({ look: DEFAULT_LOOK, heightScale: 'sqrt', roads: true, life: true });
            },
          },
        }),
        h('button', {
          class: 'button primary',
          attrs: { type: 'button' },
          i18n: 'settings.done',
          on: {
            click: () => {
              this.element.close();
            },
          },
        }),
      ),
    );
    this.element = h(
      'dialog',
      { class: 'dialog settings-dialog', attrs: { 'aria-labelledby': 'settings-title' } },
      body,
    );
  }

  open(state: SettingsState, onChange: (next: SettingsState) => void): void {
    this.onChange = onChange;
    this.sync(state);
    if (!this.element.open) this.element.showModal();
  }

  /** Redraw labels and values (after a language switch). */
  refresh(): void {
    this.sync(this.state);
  }

  private withLook(state: SettingsState, patch: Partial<Look>): SettingsState {
    const look = { ...state.look, ...patch };
    return { ...state, look: { ...look, preset: matchPreset(look) } };
  }

  private commit(next: SettingsState): void {
    this.sync(next);
    this.onChange?.(next);
  }

  private sync(state: SettingsState): void {
    this.state = state;
    for (const sync of this.syncs) sync(state);
  }

  private presets(): HTMLElement {
    const group = h('div', {
      class: 'preset-grid',
      attrs: { role: 'group' },
      i18nAttrs: { 'aria-label': 'settings.presets' },
    });
    const buttons = PRESET_IDS.map((id: PresetId) => {
      const button = h(
        'button',
        {
          class: 'preset-card',
          dataset: { preset: id },
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.commit({ ...this.state, look: applyPreset(this.state.look, id) });
            },
          },
        },
        h('span', { class: 'preset-swatch', attrs: { 'aria-hidden': 'true' } }),
        h('strong', { i18n: `preset.${id}` as StringKey }),
        h('small', { i18n: `preset.${id}.hint` as StringKey }),
      );
      group.append(button);
      return button;
    });
    const custom = h('p', { class: 'preset-custom', i18n: 'settings.custom' });
    this.syncs.push((state) => {
      for (const button of buttons)
        button.setAttribute('aria-pressed', String(button.dataset.preset === state.look.preset));
      custom.hidden = state.look.preset !== 'custom';
    });
    return h('div', {}, group, custom);
  }

  private choice<T extends string>(
    label: StringKey,
    options: readonly T[],
    read: (state: SettingsState) => T,
    write: (state: SettingsState, value: T) => SettingsState,
    hint?: StringKey,
    labelOf: (value: T) => StringKey = (value) => `${label}.${value}` as StringKey,
  ): HTMLElement {
    const id = `setting-${label.replace(/\W/g, '-')}`;
    const buttons = options.map((value) =>
      h('button', {
        class: 'segment',
        dataset: { value },
        i18n: labelOf(value),
        attrs: { type: 'button', role: 'radio' },
        on: {
          click: () => {
            this.commit(write(this.state, value));
          },
        },
      }),
    );
    const group = h(
      'div',
      {
        class: 'segmented',
        attrs: { role: 'radiogroup', 'aria-labelledby': id },
        on: {
          keydown: (event) => {
            const rtl = getComputedStyle(group).direction === 'rtl';
            const moves: Record<string, number> = {
              ArrowDown: 1,
              ArrowUp: -1,
              ArrowRight: rtl ? -1 : 1,
              ArrowLeft: rtl ? 1 : -1,
            };
            const step = moves[event.key];
            if (step === undefined) return;
            event.preventDefault();
            const index = options.indexOf(read(this.state));
            const next = options[(index + step + options.length) % options.length];
            if (next === undefined) return;
            this.commit(write(this.state, next));
            buttons[options.indexOf(next)]?.focus();
          },
        },
      },
      ...buttons,
    );
    this.syncs.push((state) => {
      const current = read(state);
      for (const button of buttons) {
        const on = button.dataset.value === current;
        button.setAttribute('aria-checked', String(on));
        button.tabIndex = on ? 0 : -1;
      }
    });
    return h(
      'div',
      { class: 'setting-row' },
      h('span', { class: 'setting-label', id, i18n: label }),
      group,
      hint ? h('p', { class: 'setting-hint', i18n: hint }) : null,
    );
  }

  private switch(
    label: StringKey,
    read: (s: SettingsState) => boolean,
    write: (s: SettingsState, v: boolean) => SettingsState,
  ): HTMLElement {
    const button = h('button', {
      class: 'toggle',
      i18n: label,
      attrs: { type: 'button', role: 'switch' },
      on: {
        click: () => {
          this.commit(write(this.state, !read(this.state)));
        },
      },
    });
    this.syncs.push((state) => {
      button.setAttribute('aria-checked', String(read(state)));
      button.setAttribute('aria-pressed', String(read(state)));
    });
    return h('div', { class: 'setting-row' }, button);
  }

  private speed(): HTMLElement {
    const output = h('output', { class: 'setting-value', attrs: { for: 'camera-speed' } });
    const input = h('input', {
      id: 'camera-speed',
      class: 'setting-range',
      attrs: { type: 'range', min: 0.5, max: 2, step: 0.25 },
      on: {
        input: () => {
          this.commit(this.withLook(this.state, { cameraSpeed: Number(input.value) }));
        },
      },
    });
    this.syncs.push((state) => {
      input.value = String(state.look.cameraSpeed);
      output.textContent = `${formatNumber(state.look.cameraSpeed)}×`;
    });
    return h(
      'div',
      { class: 'setting-row' },
      h('label', { class: 'setting-label', attrs: { for: 'camera-speed' }, i18n: 'setting.speed' }),
      input,
      output,
    );
  }
}
