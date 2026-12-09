import './session.css';
import { formatRelativeTime, t } from '../i18n/i18n.ts';
import { h, icon, replaceChildren } from '../ui/dom.ts';
import type { Annotation, Bookmark, Peer, PeerState, SessionState } from './protocol.ts';
import { LIMITS } from './protocol.ts';
import type { TransportStatus } from './transport.ts';

/** Everything the card shows, recomputed by the session control. */
export interface SessionView {
  readonly kind: 'local' | 'relay';
  readonly relay: string | null;
  readonly status: TransportStatus;
  readonly self: Peer;
  readonly leading: boolean;
  /** The explorer whose camera this one follows. */
  readonly following: string | null;
  /** Where this explorer is (a route such as `#/gallery/redis/redis`), or null. */
  readonly city: string | null;
  /** The file selected here: notes are written about it. */
  readonly selected: string | null;
  readonly state: SessionState;
  /** A readable name for another explorer's whereabouts. */
  readonly describeCity: (city: string) => string;
  /** Whether a reported city is a place this app can open. */
  readonly canVisit: (city: string) => boolean;
  /** Whether a city is the one on stage here (time travel included). */
  readonly isHere: (city: string) => boolean;
}

export interface SessionPanelHost {
  copyInvite(): Promise<boolean>;
  rename(name: string): void;
  setLeading(on: boolean): void;
  follow(peer: string | null): void;
  goTo(peer: string): void;
  saveView(): void;
  flyTo(bookmark: Bookmark): void;
  remove(kind: 'bookmark' | 'annotation', id: string): void;
  addNote(text: string): void;
  showFile(path: string): void;
  /** Move the session to a relay (null: back to this browser only). Returns false if invalid. */
  useRelay(relay: string | null): boolean;
  leave(): void;
}

interface PersonRow {
  readonly element: HTMLLIElement;
  readonly name: HTMLElement;
  readonly badge: HTMLElement;
  readonly place: HTMLElement;
  readonly button: HTMLButtonElement;
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Where someone is, in words. */
function placeOf(peer: PeerState, view: SessionView): string {
  if (peer.city === null) return t('session.nowhere');
  if (peer.city !== view.city)
    return t('session.elsewhere', { city: view.describeCity(peer.city) });
  if (peer.selected !== null) return t('session.lookingAt', { place: peer.selected });
  if (peer.district) return t('session.lookingAt', { place: `${peer.district}/` });
  return t('session.atCentre');
}

/**
 * The "Together" card in the side panel: how the session travels, an invite
 * link, the explorers here and where they look, shared views and notes.
 * Rows update in place, so live presence never steals focus.
 */
export class SessionPanel {
  readonly element: HTMLElement;
  private readonly host: SessionPanelHost;
  private readonly mode = h('p', { class: 'session-mode' });
  private readonly status = h('span', { class: 'session-status' });
  private readonly swatch = h('span', {
    class: 'session-swatch',
    attrs: { 'aria-hidden': 'true' },
  });
  private readonly nameInput: HTMLInputElement;
  private readonly guideButton: HTMLButtonElement;
  private readonly feedback = h('p', {
    class: 'session-feedback',
    attrs: { 'aria-live': 'polite' },
  });
  private readonly peopleTitle = h('h3', { class: 'session-heading', id: 'session-people' });
  private readonly people = h('ul', {
    class: 'session-people',
    attrs: { 'aria-labelledby': 'session-people' },
  });
  private readonly alone = h('p', { class: 'session-empty' });
  private readonly rows = new Map<string, PersonRow>();
  private readonly viewsTitle = h('h3', { class: 'session-heading', id: 'session-views' });
  private readonly views = h('ul', {
    class: 'session-list',
    attrs: { 'aria-labelledby': 'session-views' },
  });
  private readonly notesTitle = h('h3', { class: 'session-heading', id: 'session-notes' });
  private readonly noteLabel = h('label', {
    class: 'session-note-label',
    attrs: { for: 'session-note' },
  });
  private readonly noteInput: HTMLTextAreaElement;
  private readonly noteForm: HTMLFormElement;
  private readonly noteHint = h('p', { class: 'session-empty', i18n: 'session.selectForNote' });
  private readonly notes = h('ul', {
    class: 'session-list',
    attrs: { 'aria-labelledby': 'session-notes' },
  });
  private readonly relayInput: HTMLInputElement;
  private readonly relayError = h('p', {
    class: 'session-error',
    attrs: { 'aria-live': 'polite' },
  });
  private readonly relayLocal: HTMLButtonElement;
  private view: SessionView | null = null;
  private shownBookmarks: readonly Bookmark[] | null = null;
  private shownNotes: readonly Annotation[] | null = null;
  private shownSelected: string | null = null;
  private shownPeers: SessionState['peers'] | null = null;
  private selfElement: HTMLLIElement | null = null;

  constructor(host: SessionPanelHost) {
    this.host = host;
    this.nameInput = h('input', {
      class: 'text-input',
      id: 'session-name',
      attrs: {
        type: 'text',
        maxlength: String(LIMITS.name),
        autocomplete: 'nickname',
        dir: 'auto',
      },
      on: {
        change: () => {
          this.host.rename(this.nameInput.value);
        },
        keydown: (event) => {
          if (event.key === 'Enter') this.host.rename(this.nameInput.value);
        },
      },
    });
    this.guideButton = h(
      'button',
      {
        class: 'button',
        attrs: { type: 'button', 'aria-pressed': 'false' },
        i18nAttrs: { title: 'session.guideTitle' },
        on: {
          click: () => {
            this.host.setLeading(this.guideButton.getAttribute('aria-pressed') !== 'true');
          },
        },
      },
      icon('tour'),
      h('span', { i18n: 'session.guide' }),
    );
    this.noteInput = h('textarea', {
      class: 'text-input',
      id: 'session-note',
      attrs: { rows: '2', maxlength: String(LIMITS.text), dir: 'auto' },
      i18nAttrs: { placeholder: 'session.notePlaceholder' },
    });
    this.noteForm = h(
      'form',
      {
        class: 'session-note-form',
        on: {
          submit: (event) => {
            event.preventDefault();
            const text = this.noteInput.value.trim();
            if (text === '') return;
            this.host.addNote(text);
            this.noteInput.value = '';
          },
        },
      },
      this.noteLabel,
      this.noteInput,
      h('button', {
        class: 'button',
        i18n: 'session.addNote',
        attrs: { type: 'submit' },
      }),
    );
    this.relayInput = h('input', {
      class: 'text-input',
      id: 'session-relay',
      attrs: { type: 'url', inputmode: 'url', spellcheck: 'false', dir: 'ltr' },
      i18nAttrs: { placeholder: 'session.relayPlaceholder' },
    });
    this.relayLocal = h('button', {
      class: 'button ghost',
      i18n: 'session.relayLocal',
      attrs: { type: 'button' },
      on: {
        click: () => {
          this.relayError.textContent = '';
          this.host.useRelay(null);
        },
      },
    });

    this.element = h(
      'section',
      {
        class: 'card session-card',
        id: 'session-card',
        attrs: { 'aria-labelledby': 'session-title', tabindex: '-1' },
      },
      h(
        'header',
        { class: 'session-head' },
        h('p', { class: 'atlas-eyebrow', id: 'session-title', i18n: 'session.eyebrow' }),
        this.status,
      ),
      this.mode,
      h(
        'div',
        { class: 'session-name' },
        this.swatch,
        h('label', { i18n: 'session.name', attrs: { for: 'session-name' } }),
        this.nameInput,
      ),
      h(
        'div',
        { class: 'session-actions' },
        h(
          'button',
          {
            class: 'button primary',
            attrs: { type: 'button' },
            on: {
              click: () => {
                void this.copyInvite();
              },
            },
          },
          icon('link'),
          h('span', { i18n: 'session.invite' }),
        ),
        this.guideButton,
        h('button', {
          class: 'button ghost',
          i18n: 'session.leave',
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.host.leave();
            },
          },
        }),
      ),
      this.feedback,
      h('div', { class: 'session-section' }, this.peopleTitle, this.people, this.alone),
      h(
        'div',
        { class: 'session-section' },
        h(
          'div',
          { class: 'session-section-head' },
          this.viewsTitle,
          h(
            'button',
            {
              class: 'button ghost',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.host.saveView();
                },
              },
            },
            icon('camera'),
            h('span', { i18n: 'session.saveView' }),
          ),
        ),
        this.views,
      ),
      h(
        'div',
        { class: 'session-section' },
        this.notesTitle,
        this.noteForm,
        this.noteHint,
        this.notes,
      ),
      h(
        'details',
        { class: 'session-relay' },
        h('summary', { i18n: 'session.relayLabel' }),
        h('p', { class: 'session-empty', i18n: 'session.relayHow' }),
        h(
          'form',
          {
            class: 'session-relay-row',
            on: {
              submit: (event) => {
                event.preventDefault();
                const ok = this.host.useRelay(this.relayInput.value.trim());
                this.relayError.textContent = ok ? '' : t('session.relayInvalid');
              },
            },
          },
          h('label', {
            class: 'visually-hidden',
            i18n: 'session.relayLabel',
            attrs: { for: 'session-relay' },
          }),
          this.relayInput,
          h('button', { class: 'button', i18n: 'session.relayUse', attrs: { type: 'submit' } }),
        ),
        this.relayError,
        this.relayLocal,
      ),
    );
  }

  /** Redraw what changed (cheap to call on every presence update). */
  update(view: SessionView): void {
    const before = this.view;
    this.view = view;
    const relay = view.kind === 'relay';
    this.mode.replaceChildren(
      h('strong', { text: t(relay ? 'session.relay' : 'session.local') }),
      ' · ',
      relay ? t('session.relayHelp', { relay: view.relay ?? '' }) : t('session.localHelp'),
    );
    this.status.dataset.status = view.status;
    this.status.textContent = relay ? t(`session.status.${view.status}`) : '';
    this.status.hidden = !relay;
    this.element.style.setProperty('--peer', view.self.color);
    if (document.activeElement !== this.nameInput) this.nameInput.value = view.self.name;
    this.guideButton.setAttribute('aria-pressed', String(view.leading));
    this.relayLocal.hidden = !relay;
    if (document.activeElement !== this.relayInput) this.relayInput.value = view.relay ?? '';

    if (view.state.peers !== this.shownPeers || before?.following !== view.following) {
      this.shownPeers = view.state.peers;
      this.renderPeople(view);
    }
    const moved = before?.city !== view.city;
    if (
      view.state.bookmarks !== this.shownBookmarks ||
      before?.state.peers !== view.state.peers ||
      moved
    ) {
      this.shownBookmarks = view.state.bookmarks;
      this.renderViews(view);
    }
    if (
      view.state.annotations !== this.shownNotes ||
      view.selected !== this.shownSelected ||
      before?.state.peers !== view.state.peers ||
      moved
    ) {
      this.shownNotes = view.state.annotations;
      this.shownSelected = view.selected;
      this.renderNotes(view);
    }
  }

  /** Strings changed language: draw everything again. */
  refresh(): void {
    const view = this.view;
    if (!view) return;
    this.shownPeers = null;
    this.shownBookmarks = null;
    this.shownNotes = null;
    for (const row of this.rows.values()) row.element.remove();
    this.rows.clear();
    this.update(view);
  }

  say(message: string): void {
    this.feedback.textContent = message;
  }

  focus(): void {
    this.element.focus({ preventScroll: false });
    this.element.scrollIntoView({ block: 'nearest' });
  }

  private async copyInvite(): Promise<void> {
    const copied = await this.host.copyInvite();
    this.say(t(copied ? 'session.inviteCopied' : 'session.inviteFailed'));
  }

  private nameOf(id: string, view: SessionView): string {
    if (id === view.self.id) return view.self.name;
    return view.state.peers.get(id)?.name ?? t('session.someone');
  }

  private renderPeople(view: SessionView): void {
    const peers = [...view.state.peers.values()].sort((a, b) => a.name.localeCompare(b.name));
    this.peopleTitle.textContent = t('session.people', { count: peers.length + 1 });
    const present = new Set<string>();
    const ordered: HTMLElement[] = [this.selfRow(view)];
    for (const peer of peers) {
      present.add(peer.id);
      const row = this.rows.get(peer.id) ?? this.createRow(peer.id);
      this.fillRow(row, peer, view);
      ordered.push(row.element);
    }
    for (const [id, row] of this.rows) {
      if (present.has(id)) continue;
      row.element.remove();
      this.rows.delete(id);
    }
    // Re-append in order; existing nodes move without losing focus state.
    for (const [index, element] of ordered.entries()) {
      if (this.people.children[index] !== element) {
        this.people.insertBefore(element, this.people.children[index] ?? null);
      }
    }
    while (this.people.children.length > ordered.length) this.people.lastElementChild?.remove();
    this.alone.hidden = peers.length > 0;
    this.alone.textContent = t(view.kind === 'relay' ? 'session.aloneRelay' : 'session.alone');
  }

  private selfRow(view: SessionView): HTMLLIElement {
    const row = this.selfElement ?? h('li', { class: 'session-person', dataset: { self: 'true' } });
    this.selfElement = row;
    row.style.setProperty('--peer', view.self.color);
    replaceChildren(
      row,
      h('span', { class: 'session-dot', attrs: { 'aria-hidden': 'true' } }),
      h(
        'span',
        { class: 'session-person-name' },
        h('bdi', { text: view.self.name }),
        h('span', { class: 'session-you', text: ` · ${t('session.you')}` }),
        view.leading ? h('span', { class: 'session-badge', text: t('session.guiding') }) : null,
      ),
    );
    return row;
  }

  private createRow(id: string): PersonRow {
    const name = h('bdi');
    const badge = h('span', { class: 'session-badge' });
    const place = h('span', { class: 'session-person-place', attrs: { dir: 'auto' } });
    const button = h('button', {
      class: 'button ghost',
      attrs: { type: 'button' },
      on: {
        click: () => {
          const view = this.view;
          const peer = view?.state.peers.get(id);
          if (!view || !peer) return;
          if (peer.city !== view.city && peer.city !== null) this.host.goTo(id);
          else this.host.follow(view.following === id ? null : id);
        },
      },
    });
    const element = h(
      'li',
      { class: 'session-person' },
      h('span', { class: 'session-dot', attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'session-person-name' }, name, badge),
      place,
      button,
    );
    const row = { element, name, badge, place, button };
    this.rows.set(id, row);
    return row;
  }

  private fillRow(row: PersonRow, peer: PeerState, view: SessionView): void {
    row.element.style.setProperty('--peer', peer.color);
    row.name.textContent = peer.name;
    row.badge.textContent = peer.leading ? t('session.guiding') : '';
    row.badge.hidden = !peer.leading;
    row.place.textContent = placeOf(peer, view);
    const elsewhere = peer.city !== null && peer.city !== view.city;
    const following = view.following === peer.id;
    row.button.hidden =
      peer.city === null ||
      (elsewhere ? !view.canVisit(peer.city) : peer.camera === null || view.city === null);
    row.button.textContent = t(
      elsewhere ? 'session.goThere' : following ? 'session.following' : 'session.follow',
    );
    row.button.setAttribute('aria-pressed', elsewhere ? 'false' : String(following));
    if (elsewhere) row.button.removeAttribute('aria-pressed');
    row.button.setAttribute(
      'aria-label',
      t(elsewhere ? 'session.goThereLabel' : 'session.followLabel', { name: peer.name }),
    );
  }

  private renderViews(view: SessionView): void {
    const bookmarks = [...view.state.bookmarks].reverse();
    this.viewsTitle.textContent = t('session.views', { count: bookmarks.length });
    if (bookmarks.length === 0) {
      replaceChildren(this.views, h('li', { class: 'session-empty', i18n: 'session.noViews' }));
      return;
    }
    const now = Date.now();
    replaceChildren(
      this.views,
      ...bookmarks.map((bookmark) =>
        h(
          'li',
          { class: 'session-item' },
          h(
            'button',
            {
              class: 'session-item-main',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.host.flyTo(bookmark);
                },
              },
            },
            h('span', { class: 'session-item-title' }, h('bdi', { text: bookmark.name })),
            h('span', {
              class: 'session-item-meta',
              text: this.meta(bookmark, view, now),
            }),
          ),
          this.removeButton('bookmark', bookmark.id, bookmark.by, view),
        ),
      ),
    );
  }

  private renderNotes(view: SessionView): void {
    const selected = view.selected;
    this.noteForm.hidden = selected === null;
    this.noteHint.hidden = selected !== null;
    if (selected !== null)
      this.noteLabel.textContent = t('session.noteOn', { file: fileName(selected) });
    // Notes on the selected file first, then the newest.
    const current = (note: Annotation): boolean => note.path === selected && view.isHere(note.city);
    const notes = [...view.state.annotations].sort(
      (a, b) => Number(current(b)) - Number(current(a)) || b.at - a.at,
    );
    this.notesTitle.textContent = t('session.notes', { count: notes.length });
    if (notes.length === 0) {
      replaceChildren(this.notes, h('li', { class: 'session-empty', i18n: 'session.noNotes' }));
      return;
    }
    const now = Date.now();
    replaceChildren(
      this.notes,
      ...notes.map((note) =>
        h(
          'li',
          { class: 'session-item', dataset: { current: String(current(note)) } },
          h(
            'div',
            { class: 'session-item-body' },
            h('button', {
              class: 'session-file',
              text: note.path,
              attrs: { type: 'button', dir: 'ltr', title: t('session.showFile') },
              on: {
                click: () => {
                  this.host.showFile(note.path);
                },
              },
            }),
            h('p', { class: 'session-note-text', text: note.text, attrs: { dir: 'auto' } }),
            h('span', { class: 'session-item-meta', text: this.meta(note, view, now) }),
          ),
          this.removeButton('annotation', note.id, note.by, view),
        ),
      ),
    );
  }

  /** "by Ana · 2 minutes ago", plus the city when it is not this one. */
  private meta(item: Bookmark | Annotation, view: SessionView, now: number): string {
    const line = t('session.byWhen', {
      name: this.nameOf(item.by, view),
      when: formatRelativeTime(item.at, now),
    });
    return view.isHere(item.city)
      ? line
      : `${line} · ${t('session.inCity', { city: view.describeCity(item.city) })}`;
  }

  /** Explorers can take back what they shared (not what others did). */
  private removeButton(
    kind: 'bookmark' | 'annotation',
    id: string,
    by: string,
    view: SessionView,
  ): HTMLButtonElement | null {
    if (by !== view.self.id) return null;
    return h(
      'button',
      {
        class: 'button ghost icon-only',
        attrs: { type: 'button' },
        i18nAttrs: { title: 'session.remove', 'aria-label': 'session.remove' },
        on: {
          click: () => {
            this.host.remove(kind, id);
          },
        },
      },
      icon('close', 14),
    );
  }
}
