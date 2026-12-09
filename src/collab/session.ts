import type { Annotation, Bookmark, Camera, Message, Peer, SessionState } from './protocol.ts';
import { applyMessage, EMPTY_SESSION, expirePeers, LIMITS, randomId } from './protocol.ts';
import type { Transport, TransportStatus } from './transport.ts';

export interface Presence {
  readonly camera: Camera;
  readonly selected: string | null;
  readonly district: string | null;
  readonly leading: boolean;
}

export interface SessionClientOptions {
  readonly transport: Transport;
  readonly self: Peer;
  /** The city being explored (other explorers on another city are listed, not drawn). */
  readonly city: string;
  readonly now?: () => number;
  /** How often presence is repeated even when nothing moved (keeps peers alive). */
  readonly heartbeatMs?: number;
}

/**
 * One explorer's side of a shared session: announces itself, keeps the
 * session state from validated messages, answers newcomers with the shared
 * bookmarks and notes, and forgets explorers who went quiet.
 */
export class SessionClient {
  private me: Peer;
  private readonly transport: Transport;
  private city: string;
  private readonly now: () => number;
  private state: SessionState = EMPTY_SESSION;
  private presence: Presence | null = null;
  private status: TransportStatus = 'connecting';
  private readonly listeners = new Set<(state: SessionState) => void>();
  private readonly statusListeners = new Set<(status: TransportStatus) => void>();
  private readonly stopListening: () => void;
  private readonly stopStatus: () => void;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(options: SessionClientOptions) {
    this.me = options.self;
    this.transport = options.transport;
    this.city = options.city;
    this.now = options.now ?? Date.now;
    this.stopListening = this.transport.onMessage((message) => {
      this.receive(message);
    });
    // Announce ourselves whenever the transport (re)opens, so a relay that
    // dropped and came back learns about us again.
    this.stopStatus = this.transport.onStatus((status) => {
      this.status = status;
      if (status === 'open') {
        this.transport.send({ type: 'hello', peer: this.me, city: this.city });
        this.sendPresence();
      }
      for (const listener of this.statusListeners) listener(status);
    });
    this.timer = setInterval(() => {
      this.sendPresence();
      const expired = expirePeers(this.state, this.now());
      if (expired !== this.state) this.update(expired);
    }, options.heartbeatMs ?? 5000);
  }

  get self(): Peer {
    return this.me;
  }

  /** A new display name; the others learn it from the next message. */
  rename(name: string): void {
    const clean = name.trim().slice(0, LIMITS.name);
    if (clean === '' || clean === this.me.name) return;
    this.me = { ...this.me, name: clean };
    this.transport.send({ type: 'hello', peer: this.me, city: this.city });
    this.sendPresence();
  }

  get snapshot(): SessionState {
    return this.state;
  }

  get kind(): Transport['kind'] {
    return this.transport.kind;
  }

  onChange(listener: (state: SessionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  /** Whether messages currently get through (a relay may be reconnecting). */
  onStatus(listener: (status: TransportStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  /** The explorer opened another city; presence starts again from there. */
  setCity(city: string): void {
    if (city === this.city) return;
    this.city = city;
    this.presence = null;
  }

  /** Where this explorer is and what they look at (call when it changes). */
  setPresence(presence: Presence): void {
    this.presence = presence;
    this.sendPresence();
  }

  addBookmark(name: string, camera: Camera, path: string | null): Bookmark {
    const bookmark: Bookmark = {
      id: randomId(),
      by: this.me.id,
      city: this.city,
      name: name.trim().slice(0, LIMITS.name) || '…',
      camera,
      path,
      at: this.now(),
    };
    this.share({ type: 'bookmark', peer: this.me, bookmark });
    return bookmark;
  }

  addAnnotation(path: string, text: string): Annotation | null {
    const note = text.trim().slice(0, LIMITS.text);
    if (note === '') return null;
    const annotation: Annotation = {
      id: randomId(),
      by: this.me.id,
      city: this.city,
      path,
      text: note,
      at: this.now(),
    };
    this.share({ type: 'annotation', peer: this.me, annotation });
    return annotation;
  }

  remove(kind: 'bookmark' | 'annotation', id: string): void {
    this.share({ type: 'remove', peer: this.me, kind, id });
  }

  /** Leave the session and stop listening. */
  close(): void {
    clearInterval(this.timer);
    this.transport.send({ type: 'bye', peer: this.me });
    this.stopListening();
    this.stopStatus();
    this.transport.close();
    this.listeners.clear();
    this.statusListeners.clear();
  }

  private sendPresence(): void {
    const presence = this.presence;
    if (!presence) return;
    this.transport.send({ type: 'presence', peer: this.me, city: this.city, ...presence });
  }

  /** Apply our own change locally and send it to everyone else. */
  private share(message: Message): void {
    const next = applyMessage(this.state, message, this.now());
    // Our own messages change what is shared, never who else is here.
    this.update({ ...next, peers: this.state.peers });
    this.transport.send(message);
  }

  private receive(message: Message): void {
    if (message.peer.id === this.me.id) return;
    this.update(applyMessage(this.state, message, this.now()));
    if (message.type === 'hello') {
      // Bring the newcomer up to date with what this session already shares.
      this.transport.send({
        type: 'state',
        peer: this.me,
        bookmarks: this.state.bookmarks,
        annotations: this.state.annotations,
      });
      this.sendPresence();
    }
  }

  private update(next: SessionState): void {
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }
}
