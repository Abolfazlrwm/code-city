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
