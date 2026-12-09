import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Relay } from './relay.ts';
import { startRelay } from './relay.ts';

let relay: Relay;

beforeAll(async () => {
  relay = await startRelay({ port: 0, host: '127.0.0.1', maxRoom: 3 });
});

afterAll(async () => {
  await relay.close();
});

function connect(session: string): Promise<{ socket: WebSocket; received: string[] }> {
  const received: string[] = [];
  const socket = new WebSocket(`ws://127.0.0.1:${String(relay.port)}/?session=${session}`);
  socket.addEventListener('message', (event) => {
    received.push(String(event.data));
  });
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => {
      resolve({ socket, received });
    });
    socket.addEventListener('error', () => {
      reject(new Error('could not connect'));
    });
  });
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !check(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('session relay', () => {
  it('forwards messages to the other members of the same session only', async () => {
    const ana = await connect('room123');
    const bo = await connect('room123');
    const stranger = await connect('other456');
    ana.socket.send('{"hello":"bo"}');
    await until(() => bo.received.length > 0);
    expect(bo.received).toEqual(['{"hello":"bo"}']);
    expect(ana.received).toEqual([]);
    expect(stranger.received).toEqual([]);
    // Large messages use the extended length encoding.
    const big = 'x'.repeat(5000);
    bo.socket.send(big);
    await until(() => ana.received.length > 0);
    expect(ana.received[0]).toHaveLength(5000);
    expect(relay.sessions()).toBe(2);
    for (const client of [ana, bo, stranger]) client.socket.close();
    await until(() => relay.sessions() === 0);
    expect(relay.sessions()).toBe(0);
  });

  it('refuses connections without a valid session', async () => {
    await expect(connect('bad id!')).rejects.toThrow();
  });

  it('turns newcomers away from a full session, and lets them in once someone leaves', async () => {
    const members = await Promise.all([connect('full789'), connect('full789'), connect('full789')]);
    await expect(connect('full789')).rejects.toThrow();
    expect(relay.members('full789')).toBe(3);
    const [first] = members;
    first.socket.close();
    await until(() => relay.members('full789') === 2);
    const late = await connect('full789');
    for (const member of [...members, late]) member.socket.close();
    await until(() => relay.sessions() === 0);
    expect(relay.sessions()).toBe(0);
  });
});
