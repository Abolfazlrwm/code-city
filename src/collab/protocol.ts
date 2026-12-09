/**
 * The shared-session protocol: small JSON messages that explorers of the
 * same city exchange through a transport (see transport.ts). Every message
 * from the network is validated here before it touches the interface.
 */

export const PROTOCOL_VERSION = 1;

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Camera {
  readonly position: Vec3;
  readonly target: Vec3;
}

export interface Peer {
  readonly id: string;
  readonly name: string;
  /** Hex colour, `#rrggbb`. */
  readonly color: string;
}

export interface Bookmark {
  readonly id: string;
  readonly by: string;
  /** The city it was saved in (a route such as `#/gallery/redis/redis`). */
  readonly city: string;
  readonly name: string;
  readonly camera: Camera;
  /** File selected when the bookmark was made. */
  readonly path: string | null;
  readonly at: number;
}

export interface Annotation {
  readonly id: string;
  readonly by: string;
  /** The city of the annotated file. */
  readonly city: string;
  readonly path: string;
  readonly text: string;
  readonly at: number;
}

export type Message =
  | { readonly type: 'hello'; readonly peer: Peer; readonly city: string }
  | {
      readonly type: 'presence';
      readonly peer: Peer;
      readonly city: string;
      readonly camera: Camera;
      readonly selected: string | null;
      readonly district: string | null;
      /** The sender asks followers to keep their camera on theirs. */
      readonly leading: boolean;
    }
  | {
      readonly type: 'state';
      readonly peer: Peer;
      readonly bookmarks: readonly Bookmark[];
      readonly annotations: readonly Annotation[];
    }
  | { readonly type: 'bookmark'; readonly peer: Peer; readonly bookmark: Bookmark }
  | { readonly type: 'annotation'; readonly peer: Peer; readonly annotation: Annotation }
  | {
      readonly type: 'remove';
      readonly peer: Peer;
      readonly kind: 'bookmark' | 'annotation';
      readonly id: string;
    }
  | { readonly type: 'bye'; readonly peer: Peer };

/** What one explorer knows about a session. */
export interface SessionState {
  readonly peers: ReadonlyMap<string, PeerState>;
  readonly bookmarks: readonly Bookmark[];
  readonly annotations: readonly Annotation[];
}

export interface PeerState extends Peer {
  readonly city: string | null;
  readonly camera: Camera | null;
  readonly selected: string | null;
  readonly district: string | null;
  readonly leading: boolean;
  readonly lastSeen: number;
}

export const LIMITS = {
  name: 32,
  text: 500,
  path: 400,
  id: 64,
  bookmarks: 100,
  annotations: 300,
  /** A peer not heard from for this long has left. */
  peerTimeoutMs: 15_000,
} as const;

export const EMPTY_SESSION: SessionState = { peers: new Map(), bookmarks: [], annotations: [] };

type Unknown = Record<string, unknown>;

function record(value: unknown): Unknown | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Unknown)
    : null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // Control characters have no place in names, paths or notes.
  let clean = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if ((code >= 32 && code !== 127) || code === 9 || code === 10 || code === 13) clean += char;
  }
  clean = clean.trim();
  return clean.length > 0 && clean.length <= max ? clean : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e6
    ? value
    : null;
}

/** Milliseconds since 1970, as from Date.now(). */
function timestamp(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 8.64e15
    ? value
    : null;
}

function vec3(value: unknown): Vec3 | null {
  const raw = record(value);
  if (!raw) return null;
  const x = finite(raw.x);
  const y = finite(raw.y);
  const z = finite(raw.z);
  return x === null || y === null || z === null ? null : { x, y, z };
}

function camera(value: unknown): Camera | null {
  const raw = record(value);
  const position = vec3(raw?.position);
  const target = vec3(raw?.target);
  return position && target ? { position, target } : null;
}

function peer(value: unknown): Peer | null {
  const raw = record(value);
  if (!raw) return null;
  const id = text(raw.id, LIMITS.id);
  const name = text(raw.name, LIMITS.name);
  const color =
    typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : null;
  return id && name && color ? { id, name, color } : null;
}

function optionalPath(value: unknown): string | null | undefined {
  if (value === null) return null;
  return text(value, LIMITS.path) ?? undefined;
}

function bookmark(value: unknown): Bookmark | null {
  const raw = record(value);
  if (!raw) return null;
  const id = text(raw.id, LIMITS.id);
  const by = text(raw.by, LIMITS.id);
  const city = text(raw.city, LIMITS.path);
  const name = text(raw.name, LIMITS.name);
  const view = camera(raw.camera);
  const path = optionalPath(raw.path);
  const at = timestamp(raw.at);
  if (!id || !by || !city || !name || !view || path === undefined || at === null) return null;
  return { id, by, city, name, camera: view, path, at };
}

function annotation(value: unknown): Annotation | null {
  const raw = record(value);
  if (!raw) return null;
  const id = text(raw.id, LIMITS.id);
  const by = text(raw.by, LIMITS.id);
  const city = text(raw.city, LIMITS.path);
  const path = text(raw.path, LIMITS.path);
  const note = text(raw.text, LIMITS.text);
  const at = timestamp(raw.at);
  if (!id || !by || !city || !path || !note || at === null) return null;
  return { id, by, city, path, text: note, at };
}

/** A message from the network, or null when it is not one we understand. */
export function parseMessage(raw: unknown): Message | null {
  const value = record(typeof raw === 'string' ? safeJson(raw) : raw);
  if (value?.v !== PROTOCOL_VERSION) return null;
  const from = peer(value.peer);
  if (!from) return null;
  switch (value.type) {
    case 'hello': {
      const city = text(value.city, LIMITS.path);
      return city ? { type: 'hello', peer: from, city } : null;
    }
    case 'presence': {
      const city = text(value.city, LIMITS.path);
      const view = camera(value.camera);
      const selected = optionalPath(value.selected);
      const district = value.district === '' ? '' : optionalPath(value.district);
      if (!city || !view || selected === undefined || district === undefined) return null;
      return {
        type: 'presence',
        peer: from,
        city,
        camera: view,
        selected,
        district,
        leading: value.leading === true,
      };
    }
    case 'state': {
      if (!Array.isArray(value.bookmarks) || !Array.isArray(value.annotations)) return null;
      return {
        type: 'state',
        peer: from,
        bookmarks: value.bookmarks
          .slice(0, LIMITS.bookmarks)
          .map(bookmark)
          .filter((item): item is Bookmark => item !== null),
        annotations: value.annotations
          .slice(0, LIMITS.annotations)
          .map(annotation)
          .filter((item): item is Annotation => item !== null),
      };
    }
    case 'bookmark': {
      const item = bookmark(value.bookmark);
      return item ? { type: 'bookmark', peer: from, bookmark: item } : null;
    }
    case 'annotation': {
      const item = annotation(value.annotation);
      return item ? { type: 'annotation', peer: from, annotation: item } : null;
    }
    case 'remove': {
      const id = text(value.id, LIMITS.id);
      const kind = value.kind === 'bookmark' || value.kind === 'annotation' ? value.kind : null;
      return id && kind ? { type: 'remove', peer: from, kind, id } : null;
    }
    case 'bye':
      return { type: 'bye', peer: from };
    default:
      return null;
  }
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The wire form of a message. */
export function encodeMessage(message: Message): string {
  return JSON.stringify({ v: PROTOCOL_VERSION, ...message });
}

function upsert<T extends { id: string }>(list: readonly T[], item: T, limit: number): T[] {
  const others = list.filter((existing) => existing.id !== item.id);
  return [...others, item].slice(-limit);
}

/** Fold a message into the session state (pure). */
export function applyMessage(state: SessionState, message: Message, now: number): SessionState {
  const peers = new Map(state.peers);
  const known = peers.get(message.peer.id);
  const base: PeerState = {
    ...message.peer,
    city: known?.city ?? null,
    camera: known?.camera ?? null,
    selected: known?.selected ?? null,
    district: known?.district ?? null,
    leading: known?.leading ?? false,
    lastSeen: now,
  };
  switch (message.type) {
    case 'bye':
      peers.delete(message.peer.id);
      return { ...state, peers };
    case 'hello':
      peers.set(message.peer.id, { ...base, city: message.city });
      return { ...state, peers };
    case 'presence':
      peers.set(message.peer.id, {
        ...base,
        city: message.city,
        camera: message.camera,
        selected: message.selected,
        district: message.district,
        leading: message.leading,
      });
      return { ...state, peers };
    case 'state': {
      peers.set(message.peer.id, base);
      let bookmarks = state.bookmarks;
      for (const item of message.bookmarks) bookmarks = upsert(bookmarks, item, LIMITS.bookmarks);
      let annotations = state.annotations;
      for (const item of message.annotations) {
        annotations = upsert(annotations, item, LIMITS.annotations);
      }
      return { peers, bookmarks, annotations };
    }
    case 'bookmark':
      peers.set(message.peer.id, base);
      return {
        ...state,
        peers,
        bookmarks: upsert(state.bookmarks, message.bookmark, LIMITS.bookmarks),
      };
    case 'annotation':
      peers.set(message.peer.id, base);
      return {
        ...state,
        peers,
        annotations: upsert(state.annotations, message.annotation, LIMITS.annotations),
      };
    case 'remove':
      peers.set(message.peer.id, base);
      return message.kind === 'bookmark'
        ? { ...state, peers, bookmarks: state.bookmarks.filter((item) => item.id !== message.id) }
        : {
            ...state,
            peers,
            annotations: state.annotations.filter((item) => item.id !== message.id),
          };
  }
}

/** Forget peers that have not been heard from for a while. */
export function expirePeers(state: SessionState, now: number): SessionState {
  const peers = new Map(
    [...state.peers].filter(([, peer]) => now - peer.lastSeen <= LIMITS.peerTimeoutMs),
  );
  return peers.size === state.peers.size ? state : { ...state, peers };
}

/** A random identifier (sessions, peers, bookmarks). */
export function randomId(bytes = 9): string {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return [...values]
    .map((value) => value.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, bytes * 2);
}

const COLORS = [
  '#81dcc6',
  '#f5c778',
  '#ff8a7a',
  '#7fb3ff',
  '#c792ea',
  '#9be36b',
  '#ffa35c',
  '#5fd6f0',
];

/** A pleasant colour, chosen from the peer's id so it stays the same. */
export function colorFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return COLORS[hash % COLORS.length] ?? '#81dcc6';
}
