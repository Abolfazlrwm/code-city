import { describe, expect, it } from 'vitest';
import type { KeyInput } from './shortcuts.ts';
import { normalizeKey, shortcutFor } from './shortcuts.ts';

function press(key: string, options: Partial<KeyInput> = {}): ReturnType<typeof shortcutFor> {
  return shortcutFor({
    key,
    code: options.code ?? '',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    typing: false,
    onControl: false,
    dialogOpen: false,
    ...options,
  });
}

describe('normalizeKey', () => {
  it('uses printed Latin characters, ignoring case', () => {
    expect(normalizeKey('T', 'KeyT', true)).toBe('t');
    expect(normalizeKey('/', 'Slash', false)).toBe('/');
    // AZERTY: the key labelled W sits where QWERTY has Z.
    expect(normalizeKey('w', 'KeyZ', false)).toBe('w');
  });

  it('falls back to the physical key on non-Latin layouts', () => {
    expect(normalizeKey('ف', 'KeyT', false)).toBe('t');
    expect(normalizeKey('ج', 'BracketLeft', false)).toBe('[');
    expect(normalizeKey('؟', 'Slash', true)).toBe('?');
  });
});

describe('shortcutFor', () => {
  it('maps the documented keys', () => {
    expect(press('/')).toBe('search');
    expect(press('f')).toBe('find');
    expect(press('i')).toBe('insights');
    expect(press('a')).toBe('architecture');
    expect(press('q')).toBe('quests');
    expect(press('c')).toBe('timeline');
    expect(press('p')).toBe('photo');
    expect(press('m')).toBe('together');
    expect(press('ش', { code: 'KeyA' })).toBe('architecture');
    expect(press('s')).toBe('settings');
    expect(press('j')).toBe('tour');
    expect(press('g')).toBe('gallery');
    expect(press('R')).toBe('reset');
    expect(press('t')).toBe('time');
    expect(press(' ')).toBe('play');
    expect(press('[')).toBe('step-back');
    expect(press(']')).toBe('step-forward');
    expect(press('d')).toBe('roads');
    expect(press('w')).toBe('life');
    expect(press('h')).toBe('height');
    expect(press('l')).toBe('language');
    expect(press('?', { shiftKey: true })).toBe('help');
    expect(press('ArrowLeft')).toBe('orbit-left');
    expect(press('ArrowDown')).toBe('tilt-down');
    expect(press('+')).toBe('zoom-in');
    expect(press('-')).toBe('zoom-out');
    expect(press('Escape')).toBe('escape');
    expect(press('x')).toBeNull();
  });

  it('works with the Persian keyboard layout', () => {
    expect(press('ف', { code: 'KeyT' })).toBe('time');
    expect(press('پ', { code: 'Backslash' })).toBeNull();
  });

  it('leaves keys to text fields, focused controls and dialogs', () => {
    expect(press('t', { typing: true })).toBeNull();
    expect(press('/', { typing: true })).toBeNull();
    expect(press('Escape', { typing: true })).toBe('escape');
    expect(press(' ', { onControl: true })).toBeNull();
    expect(press('ArrowLeft', { onControl: true })).toBeNull();
    expect(press('t', { onControl: true })).toBe('time');
    expect(press('t', { dialogOpen: true })).toBeNull();
    expect(press('Escape', { dialogOpen: true })).toBeNull();
  });

  it('ignores browser and system shortcuts', () => {
    expect(press('r', { ctrlKey: true })).toBeNull();
    expect(press('l', { metaKey: true })).toBeNull();
    expect(press('d', { altKey: true })).toBeNull();
  });
});
