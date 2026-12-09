import type { StringKey } from '../i18n/en.ts';
import { h } from './dom.ts';

/** Keys (as printed on the keycaps) and what they do. */
const SHORTCUTS: readonly (readonly [keys: readonly string[], action: StringKey])[] = [
  [['/'], 'shortcuts.search'],
  [['G'], 'shortcuts.gallery'],
  [['F'], 'find.title'],
  [['I'], 'shortcuts.insights'],
  [['A'], 'shortcuts.architecture'],
  [['Q'], 'shortcuts.quests'],
  [['C'], 'shortcuts.timeline'],
  [['P'], 'shortcuts.photo'],
  [['M'], 'shortcuts.together'],
  [['S'], 'shortcuts.settings'],
  [['J'], 'tour.keys'],
  [['Esc'], 'shortcuts.escape'],
  [['←', '→', '↑', '↓'], 'shortcuts.orbit'],
  [['+', '−'], 'shortcuts.zoom'],
  [['R'], 'shortcuts.reset'],
  [['T'], 'shortcuts.time'],
  [['Space'], 'tour.keysPlay'],
  [['[', ']'], 'tour.keysNav'],
  [['D'], 'shortcuts.roads'],
  [['W'], 'shortcuts.life'],
  [['H'], 'shortcuts.height'],
  [['L'], 'shortcuts.language'],
  [['?'], 'shortcuts.help'],
];

/** Modal list of keyboard shortcuts (opened with ? or the top bar button). */
export class ShortcutsDialog {
  readonly element: HTMLDialogElement;

  constructor(onReplay?: () => void) {
    this.element = h(
      'dialog',
      { class: 'dialog shortcuts-dialog', attrs: { 'aria-labelledby': 'shortcuts-title' } },
      h(
        'div',
        { class: 'dialog-body' },
        h('h2', { class: 'dialog-title', id: 'shortcuts-title', i18n: 'shortcuts.title' }),
        h(
          'table',
          { class: 'shortcuts-table' },
          h(
            'tbody',
            {},
            ...SHORTCUTS.map(([keys, action]) =>
              h(
                'tr',
                {},
                h(
                  'th',
                  { attrs: { scope: 'row', dir: 'ltr' } },
                  ...keys.map((key) => h('kbd', { text: key })),
                ),
                h('td', { i18n: action }),
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'dialog-actions' },
          onReplay
            ? h('button', {
                class: 'button ghost',
                i18n: 'shortcuts.replay',
                attrs: { type: 'button' },
                on: { click: onReplay },
              })
            : null,
          h('button', {
            class: 'button primary',
            i18n: 'info.close',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.element.close();
              },
            },
          }),
        ),
      ),
    );
  }

  open(): void {
    if (!this.element.open) {
      this.element.showModal();
    }
  }
}
