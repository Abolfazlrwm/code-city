import type { StringKey } from '../i18n/en.ts';
import { isStringKey, t } from '../i18n/i18n.ts';

type Child = Node | string | number | null | undefined | false;

export interface ElementProps {
  class?: string;
  id?: string;
  text?: string;
  /** Translated text that follows language switches (see relabel). */
  i18n?: StringKey;
  /** Translated attributes (e.g. placeholder, aria-label, title) that follow language switches. */
  i18nAttrs?: Readonly<Record<string, StringKey>>;
  title?: string;
  attrs?: Record<string, string | number | boolean | undefined>;
  dataset?: Record<string, string>;
  on?: Partial<{ [K in keyof HTMLElementEventMap]: (event: HTMLElementEventMap[K]) => void }>;
}

/** Create an element with attributes, listeners and children in one call. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class !== undefined) {
    element.className = props.class;
  }
  if (props.id !== undefined) {
    element.id = props.id;
  }
  if (props.title !== undefined) {
    element.title = props.title;
  }
  if (props.text !== undefined) {
    element.textContent = props.text;
  }
  if (props.i18n !== undefined) {
    element.textContent = t(props.i18n);
    element.dataset.i18n = props.i18n;
  }
  if (props.i18nAttrs !== undefined) {
    const pairs = Object.entries(props.i18nAttrs);
    for (const [name, key] of pairs) {
      element.setAttribute(name, t(key));
    }
    element.dataset.i18nAttrs = pairs.map(([name, key]) => `${name}=${key}`).join(' ');
  }
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    if (value === false || value === undefined) {
      continue;
    }
    element.setAttribute(name, value === true ? '' : String(value));
  }
  for (const [name, value] of Object.entries(props.dataset ?? {})) {
    element.dataset[name] = value;
  }
  for (const [type, listener] of Object.entries(props.on ?? {})) {
    element.addEventListener(type, listener as EventListener);
  }
  append(element, ...children);
  return element;
}

export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** Replace all children of `parent`. */
export function replaceChildren(parent: Element, ...children: Child[]): void {
  parent.replaceChildren();
  append(parent, ...children);
}

/**
 * Re-translate every element created with `i18n` / `i18nAttrs` props under
 * `root`, after the language changed.
 */
export function relabel(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = element.dataset.i18n ?? '';
    if (isStringKey(key)) {
      element.textContent = t(key);
    }
  }
  for (const element of root.querySelectorAll<HTMLElement>('[data-i18n-attrs]')) {
    for (const pair of (element.dataset.i18nAttrs ?? '').split(' ')) {
      const [name = '', key = ''] = pair.split('=');
      if (name !== '' && isStringKey(key)) {
        element.setAttribute(name, t(key));
      }
    }
  }
}

/** Small, locally drawn line icons. Text supplies the accessible name. */
const ICONS = {
  atlas: 'M3 18V9l6-3v12m0-5 6-3v8m0-13 6-3v16M2 21h20',
  gallery: 'M3 4h8v7H3zM14 4h7v7h-7zM3 14h8v6H3zM14 14h7v6h-7z',
  tour: 'M4 18c0-7 16-2 16-9a3 3 0 0 0-6 0c0 2 3 5 3 5s3-3 3-5M2 19h5',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 5 6 6',
  clock: 'M20 12a8 8 0 1 1-4-7M12 7v5l4 2M16 2v4h4',
  card: 'M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6',
  film: 'M3 5h18v14H3zM7 5v14m10-14v14M3 9h4m-4 6h4m10-6h4m-4 6h4',
  compare: 'M3 4h7v16H3zM14 7h7v13h-7z',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  prev: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  key: 'M13 9a5 5 0 1 1 3 4l-6 6H5v-4l4-4h2z',
  spark: 'm12 2 2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z',
  layers: 'm2 8 10-5 10 5-10 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  network: 'M3 3h5v5H3zM16 5h5v5h-5zM9 16h5v5H9zM8 6l8 1M6 8l5 8m7-6-5 6',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM19.4 13.5l1.7 1.3-1.9 3.3-2-.8a7 7 0 0 1-1.8 1l-.3 2.2h-3.8l-.3-2.2a7 7 0 0 1-1.8-1l-2 .8-1.9-3.3 1.7-1.3a7 7 0 0 1 0-3l-1.7-1.3 1.9-3.3 2 .8a7 7 0 0 1 1.8-1l.3-2.2h3.8l.3 2.2a7 7 0 0 1 1.8 1l2-.8 1.9 3.3-1.7 1.3a7 7 0 0 1 0 3Z',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  share: 'M8 12h8M14 6l6 6-6 6M4 4v16',
  camera: 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  play: 'M7 4v16l13-8z',
  pause: 'M7 4h4v16H7zM14 4h4v16h-4z',
  close: 'M6 6l12 12M18 6 6 18',
  sun: 'M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m0-12.8L7 7m10 10 1.4 1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  cloud: 'M7 18h10a4 4 0 0 0 .4-8A6 6 0 0 0 5.8 11.6 3.3 3.3 0 0 0 7 18Z',
  storm: 'M7 15h10a4 4 0 0 0 .4-8A6 6 0 0 0 5.8 8.6 3.3 3.3 0 0 0 7 15Zm6 0-2.5 4h3L11 23',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z',
  pulse: 'M2 12h4l3-7 4 14 3-7h6',
  commit: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 12h7m6 0h7',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.4 3.1-5.8 6.5-5.8s6.1 2.4 6.5 5.8M16 4.3a3.5 3.5 0 0 1 0 6.4m2.2 4c2 .8 3.1 2.7 3.3 5.3',
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 17): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'glyph');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}
