/** What a key press asks the app to do. */
export type ShortcutAction =
  | 'search'
  | 'find'
  | 'insights'
  | 'architecture'
  | 'quests'
  | 'timeline'
  | 'photo'
  | 'together'
  | 'settings'
  | 'tour'
  | 'gallery'
  | 'escape'
  | 'reset'
  | 'time'
  | 'play'
  | 'step-back'
  | 'step-forward'
  | 'roads'
  | 'life'
  | 'height'
  | 'language'
  | 'help'
  | 'orbit-left'
  | 'orbit-right'
  | 'tilt-up'
  | 'tilt-down'
  | 'zoom-in'
  | 'zoom-out';

/** The parts of a KeyboardEvent (plus focus context) that decide the shortcut. */
export interface KeyInput {
  readonly key: string;
  readonly code: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  /** Focus is in a text field: only Escape is a shortcut. */
  readonly typing: boolean;
  /** Focus is on a control with its own keys (button, link, slider…): no arrows or Space. */
  readonly onControl: boolean;
  /** A modal dialog is open: it handles its own keys. */
  readonly dialogOpen: boolean;
}

const PHYSICAL: Readonly<Record<string, string>> = {
  Slash: '/',
  BracketLeft: '[',
  BracketRight: ']',
  Equal: '=',
  Minus: '-',
  NumpadAdd: '+',
  NumpadSubtract: '-',
  Space: ' ',
};

/**
 * The character a key stands for. Letters follow the printed label on Latin
 * layouts (QWERTY, AZERTY…); on other layouts (Persian) the physical US
 * position is used, so shortcuts keep working without switching layouts.
 */
export function normalizeKey(key: string, code: string, shiftKey: boolean): string {
  if (key.length === 1 && key >= ' ' && key <= '~') {
    return key.toLowerCase();
  }
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter !== undefined) {
    return letter.toLowerCase();
  }
  const physical = PHYSICAL[code];
  if (physical !== undefined) {
    return physical === '/' && shiftKey ? '?' : physical;
  }
  return key;
}

const BY_KEY: Readonly<Record<string, ShortcutAction>> = {
  '/': 'search',
  f: 'find',
  i: 'insights',
  a: 'architecture',
  q: 'quests',
  c: 'timeline',
  p: 'photo',
  m: 'together',
  s: 'settings',
  j: 'tour',
  g: 'gallery',
  r: 'reset',
  t: 'time',
  '[': 'step-back',
  ']': 'step-forward',
  d: 'roads',
  w: 'life',
  h: 'height',
  l: 'language',
  '?': 'help',
  '+': 'zoom-in',
  '=': 'zoom-in',
  '-': 'zoom-out',
  _: 'zoom-out',
};

const NAVIGATION: Readonly<Record<string, ShortcutAction>> = {
  ' ': 'play',
  ArrowLeft: 'orbit-left',
  ArrowRight: 'orbit-right',
  ArrowUp: 'tilt-up',
  ArrowDown: 'tilt-down',
};

/** Map a key press to an action, or null when the key belongs to whatever has focus. */
export function shortcutFor(input: KeyInput): ShortcutAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) {
    return null;
  }
  if (input.key === 'Escape') {
    return input.dialogOpen ? null : 'escape';
  }
  if (input.typing || input.dialogOpen) {
    return null;
  }
  const key = normalizeKey(input.key, input.code, input.shiftKey);
  const navigation = NAVIGATION[key];
  if (navigation !== undefined) {
    return input.onControl ? null : navigation;
  }
  return BY_KEY[key] ?? null;
}
