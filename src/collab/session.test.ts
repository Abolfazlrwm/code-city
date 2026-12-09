import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Camera, Message } from './protocol.ts';
import { encodeMessage, LIMITS, parseMessage } from './protocol.ts';
import { SessionClient } from './session.ts';
import type { Transport, TransportStatus } from './transport.ts';

/** An in-memory room: what one member sends reaches the others, through the wire format. */
class Room {
  readonly members = new Set<FakeTransport>();
  /** Every message on the wire, for assertions. */
  readonly wire: Message[] = [];

  join(): FakeTransport {
    const transport = new FakeTransport(this);
    this.members.add(transport);
    return transport;
  }
}

class FakeTransport implements Transport {
  readonly kind = 'relay';
  status: TransportStatus = 'open';
  /** A crashed tab: nothing in or out, without saying goodbye. */
  silent = false;
  private readonly room: Room;
  private readonly listeners = new Set<(message: Message) => void>();
  private readonly statusListeners = new Set<(status: TransportStatus) => void>();

  constructor(room: Room) {
    this.room = room;
  }

  send(message: Message): void {
    if (this.silent || this.status !== 'open') return;
    const encoded = encodeMessage(message);
    const parsed = parseMessage(encoded);
    if (parsed) this.room.wire.push(parsed);
    for (const member of this.room.members) {
      if (member !== this) member.deliver(encoded);
    }
  }

  deliver(encoded: string): void {
    if (this.silent || this.status !== 'open') return;
    const message = parseMessage(encoded);
    if (!message) return;
    for (const listener of this.listeners) listener(message);
  }

  onMessage(listener: (message: Message) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (status: TransportStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  setStatus(status: TransportStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }

  close(): void {
    this.room.members.delete(this);
    this.listeners.clear();
  }
}

const camera: Camera = { position: { x: 10, y: 40, z: 60 }, target: { x: 0, y: 0, z: 0 } };
const city = 'gallery:redis/redis';
const START = Date.UTC(2026, 11, 9, 23, 0, 0);
let clock = START;

function explorer(room: Room, id: string, name: string, where = city): SessionClient {
  return new SessionClient({
    transport: room.join(),
    self: { id, name, color: '#81dcc6' },
    city: where,
    now: () => clock,
  });
}

describe('SessionClient', () => {
  const open: SessionClient[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    clock = START;
  });
  afterEach(() => {
    for (const client of open.splice(0)) client.close();
    vi.useRealTimers();
  });

  it('introduces explorers to each other with where they are and what they selected', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    open.push(ana);
    ana.setPresence({ camera, selected: 'src/server.c', district: 'src', leading: false });
    const ben = explorer(room, 'ben', 'Ben');
    open.push(ben);

    // Ana heard Ben's hello and answered with her presence.
    expect([...ana.snapshot.peers.keys()]).toEqual(['ben']);
    const seenByBen = ben.snapshot.peers.get('ana');
    expect(seenByBen).toMatchObject({
      name: 'Ana',
      city,
      selected: 'src/server.c',
      district: 'src',
      camera,
    });
    // Nobody lists themselves.
    expect(ben.snapshot.peers.has('ben')).toBe(false);
  });

  it('shares bookmarks and notes, and brings newcomers up to date', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    const ben = explorer(room, 'ben', 'Ben');
    open.push(ana, ben);
    const bookmark = ana.addBookmark('  Event loop  ', camera, 'src/ae.c');
    const note = ben.addAnnotation('src/ae.c', 'Start reading here.');
    expect(bookmark.name).toBe('Event loop');
    expect(bookmark.city).toBe(city);
    expect(note).not.toBeNull();
    expect(ben.addAnnotation('src/ae.c', '   ')).toBeNull();
    expect(ben.snapshot.bookmarks.map((item) => item.name)).toEqual(['Event loop']);
    expect(ana.snapshot.annotations.map((item) => item.text)).toEqual(['Start reading here.']);

    const cleo = explorer(room, 'cleo', 'Cleo');
    open.push(cleo);
    expect(cleo.snapshot.bookmarks.map((item) => item.id)).toEqual([bookmark.id]);
    expect(cleo.snapshot.annotations.map((item) => item.path)).toEqual(['src/ae.c']);

    ana.remove('bookmark', bookmark.id);
    expect(ben.snapshot.bookmarks).toEqual([]);
    expect(cleo.snapshot.bookmarks).toEqual([]);
    // Sharing never lists the sharer among the others.
    expect(ana.snapshot.peers.has('ana')).toBe(false);
    expect(ben.snapshot.peers.has('ben')).toBe(false);
  });

  it('keeps names and notes within the protocol limits', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    open.push(ana);
    const bookmark = ana.addBookmark('x'.repeat(200), camera, null);
    const note = ana.addAnnotation('a.ts', 'y'.repeat(2000));
    expect(bookmark.name).toHaveLength(LIMITS.name);
    expect(note?.text).toHaveLength(LIMITS.text);
  });

  it('repeats presence as a heartbeat and forgets explorers who went quiet', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    const ben = explorer(room, 'ben', 'Ben');
    open.push(ana, ben);
    ben.setPresence({ camera, selected: null, district: null, leading: true });
    expect(ana.snapshot.peers.get('ben')?.leading).toBe(true);

    const before = room.wire.length;
    clock += 5000;
    vi.advanceTimersByTime(5000);
    expect(room.wire.length).toBeGreaterThan(before);
    expect(room.wire.at(-1)).toMatchObject({ type: 'presence' });

    // Ben's tab crashes: no goodbye, just silence.
    const benTransport = [...room.members].at(-1);
    if (benTransport) benTransport.silent = true;
    clock += LIMITS.peerTimeoutMs;
    vi.advanceTimersByTime(5000);
    expect(ana.snapshot.peers.has('ben')).toBe(true);
    clock += 5000;
    vi.advanceTimersByTime(5000);
    expect(ana.snapshot.peers.has('ben')).toBe(false);
  });

  it('tells the others about a new name', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    const ben = explorer(room, 'ben', 'Ben');
    open.push(ana, ben);
    ana.rename('  Ana K.  ');
    expect(ana.self.name).toBe('Ana K.');
    expect(ben.snapshot.peers.get('ana')?.name).toBe('Ana K.');
    ana.rename('   ');
    expect(ana.self.name).toBe('Ana K.');
  });

  it('removes an explorer at once when they leave', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    open.push(ana);
    const ben = explorer(room, 'ben', 'Ben');
    const changes: number[] = [];
    ana.onChange((state) => changes.push(state.peers.size));
    expect(ana.snapshot.peers.has('ben')).toBe(true);
    ben.close();
    expect(ana.snapshot.peers.has('ben')).toBe(false);
    expect(changes.at(-1)).toBe(0);
  });

  it('announces itself again when the relay connection comes back', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    open.push(ana);
    ana.setPresence({ camera, selected: null, district: null, leading: false });
    const anaTransport = [...room.members][0];
    const statuses: TransportStatus[] = [];
    ana.onStatus((status) => statuses.push(status));
    anaTransport?.setStatus('closed');
    const ben = explorer(room, 'ben', 'Ben');
    open.push(ben);
    expect(ben.snapshot.peers.has('ana')).toBe(false);
    anaTransport?.setStatus('open');
    expect(ben.snapshot.peers.get('ana')?.camera).toEqual(camera);
    expect(statuses).toEqual(['open', 'closed', 'open']);
  });

  it('stops sending a stale camera after moving to another city', () => {
    const room = new Room();
    const ana = explorer(room, 'ana', 'Ana');
    const ben = explorer(room, 'ben', 'Ben');
    open.push(ana, ben);
    ana.setPresence({ camera, selected: 'src/ae.c', district: 'src', leading: false });
    ana.setCity('repo:vitejs/vite');
    const before = room.wire.length;
    clock += 5000;
    vi.advanceTimersByTime(5000);
    const fromAna = room.wire.slice(before).filter((message) => message.peer.id === 'ana');
    expect(fromAna).toEqual([]);
    ana.setPresence({ camera, selected: null, district: null, leading: false });
    expect(ben.snapshot.peers.get('ana')?.city).toBe('repo:vitejs/vite');
  });
});
