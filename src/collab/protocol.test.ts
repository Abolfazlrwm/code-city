import { describe, expect, it } from 'vitest';
import type { Message, Peer } from './protocol.ts';
import {
  applyMessage,
  colorFor,
  EMPTY_SESSION,
  encodeMessage,
  expirePeers,
  LIMITS,
  parseMessage,
  randomId,
} from './protocol.ts';

const ana: Peer = { id: 'ana-1', name: 'Ana', color: '#81dcc6' };
const bo: Peer = { id: 'bo-2', name: 'Bo', color: '#f5c778' };
const camera = { position: { x: 10, y: 20, z: 30 }, target: { x: 0, y: 1, z: 0 } };
const city = '#/gallery/redis/redis';

const roundTrip = (message: Message): Message | null => parseMessage(encodeMessage(message));

describe('parseMessage', () => {
  it('round-trips every message type', () => {
    const messages: Message[] = [
      { type: 'hello', peer: ana, city: 'gallery:redis/redis' },
      {
        type: 'presence',
        peer: ana,
        city: 'gallery:redis/redis',
        camera,
        selected: 'src/server.c',
        district: 'src',
        leading: true,
      },
      {
        type: 'bookmark',
        peer: ana,
        bookmark: { id: 'b1', by: ana.id, city, name: 'Core', camera, path: null, at: 5 },
      },
      {
        type: 'annotation',
        peer: bo,
        annotation: {
          id: 'n1',
          by: bo.id,
          city,
          path: 'src/server.c',
          text: 'Start here',
          at: 6,
        },
      },
      { type: 'remove', peer: bo, kind: 'annotation', id: 'n1' },
      { type: 'state', peer: ana, bookmarks: [], annotations: [] },
      { type: 'bye', peer: ana },
    ];
    for (const message of messages) expect(roundTrip(message)).toEqual(message);
  });

  it('rejects anything malformed, oversized or from another protocol version', () => {
    expect(parseMessage('not json')).toBeNull();
    expect(parseMessage({ v: 2, type: 'bye', peer: ana })).toBeNull();
    expect(parseMessage({ v: 1, type: 'bye', peer: { ...ana, color: 'red' } })).toBeNull();
    expect(parseMessage({ v: 1, type: 'shout', peer: ana })).toBeNull();
    const longNote = {
      id: 'n',
      by: 'x',
      city,
      path: 'a.ts',
      text: 'x'.repeat(LIMITS.text + 1),
      at: 1,
    };
    expect(parseMessage({ v: 1, type: 'annotation', peer: ana, annotation: longNote })).toBeNull();
    const farAway = { position: { x: 1e9, y: 0, z: 0 }, target: camera.target };
    expect(
      parseMessage({
        v: 1,
        type: 'presence',
        peer: ana,
        city: 'c',
        camera: farAway,
        selected: null,
        district: null,
      }),
    ).toBeNull();
  });

  it('accepts real Date.now() timestamps but not nonsense times', () => {
    const at = Date.UTC(2026, 11, 9, 23, 0, 0);
    const bookmark = { id: 'b1', by: ana.id, city, name: 'Core', camera, path: null, at };
    const message: Message = { type: 'bookmark', peer: ana, bookmark };
    expect(roundTrip(message)).toEqual(message);
    const { city: _dropped, ...homeless } = bookmark;
    expect(parseMessage({ v: 1, type: 'bookmark', peer: ana, bookmark: homeless })).toBeNull();
    for (const bad of [-1, 1.5, 1e17, Number.NaN]) {
      expect(
        parseMessage({ v: 1, type: 'bookmark', peer: ana, bookmark: { ...bookmark, at: bad } }),
      ).toBeNull();
    }
  });

  it('strips control characters from text', () => {
    const message = parseMessage({
      v: 1,
      type: 'hello',
      peer: { ...ana, name: 'A\u0000na\u0007' },
      city: 'c',
    });
    expect(message?.peer.name).toBe('Ana');
  });
});

describe('applyMessage', () => {
  it('tracks peers, their view and what they selected', () => {
    let state = applyMessage(EMPTY_SESSION, { type: 'hello', peer: ana, city: 'c' }, 1000);
    state = applyMessage(
      state,
      {
        type: 'presence',
        peer: ana,
        city: 'c',
        camera,
        selected: 'a.ts',
        district: 'src',
        leading: false,
      },
      2000,
    );
    expect(state.peers.get(ana.id)).toMatchObject({
      selected: 'a.ts',
      district: 'src',
      lastSeen: 2000,
    });
    state = applyMessage(state, { type: 'bye', peer: ana }, 3000);
    expect(state.peers.size).toBe(0);
  });

  it('shares bookmarks and notes, replacing by id and removing on request', () => {
    const bookmark = { id: 'b1', by: ana.id, city, name: 'Core', camera, path: null, at: 5 };
    let state = applyMessage(EMPTY_SESSION, { type: 'bookmark', peer: ana, bookmark }, 1);
    state = applyMessage(
      state,
      { type: 'bookmark', peer: ana, bookmark: { ...bookmark, name: 'Kernel' } },
      2,
    );
    expect(state.bookmarks.map((b) => b.name)).toEqual(['Kernel']);
    const note = { id: 'n1', by: bo.id, city, path: 'a.ts', text: 'Read me', at: 3 };
    state = applyMessage(state, { type: 'annotation', peer: bo, annotation: note }, 3);
    state = applyMessage(
      state,
      { type: 'state', peer: bo, bookmarks: [bookmark], annotations: [note] },
      4,
    );
    expect(state.annotations).toHaveLength(1);
    expect(state.bookmarks.map((b) => b.name)).toEqual(['Core']);
    state = applyMessage(state, { type: 'remove', peer: bo, kind: 'annotation', id: 'n1' }, 5);
    expect(state.annotations).toEqual([]);
  });

  it('forgets peers that went quiet', () => {
    const state = applyMessage(EMPTY_SESSION, { type: 'hello', peer: ana, city: 'c' }, 0);
    expect(expirePeers(state, LIMITS.peerTimeoutMs).peers.size).toBe(1);
    expect(expirePeers(state, LIMITS.peerTimeoutMs + 1).peers.size).toBe(0);
  });
});

describe('identities', () => {
  it('makes random ids and stable colours', () => {
    expect(randomId()).toMatch(/^[0-9a-z]{18}$/);
    expect(randomId()).not.toBe(randomId());
    expect(colorFor('ana-1')).toBe(colorFor('ana-1'));
    expect(colorFor('x')).toMatch(/^#[0-9a-f]{6}$/);
  });
});
