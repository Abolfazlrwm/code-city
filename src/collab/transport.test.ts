import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Message } from './protocol.ts';
import { encodeMessage } from './protocol.ts';
import { BroadcastTransport, RelayTransport } from './transport.ts';

const peer = { id: 'p1', name: 'Ana', color: '#81dcc6' };
const hello: Message = { type: 'hello', peer, city: 'gallery:redis/redis' };

describe('BroadcastTransport', () => {
  const opened: BroadcastTransport[] = [];
  afterEach(() => {
    for (const transport of opened.splice(0)) transport.close();
  });

  it('delivers validated messages between transports of one session only', async () => {
    const [a, b, other] = [
      new BroadcastTransport('s1'),
      new BroadcastTransport('s1'),
      new BroadcastTransport('s2'),
    ];
    opened.push(a, b, other);
    const received: Message[] = [];
    const elsewhere: Message[] = [];
    b.onMessage((message) => received.push(message));
    other.onMessage((message) => elsewhere.push(message));
    a.send(hello);
    await vi.waitFor(() => {
      expect(received).toEqual([hello]);
    });
    expect(elsewhere).toEqual([]);
  });
});

class FakeSocket {
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
}

describe('RelayTransport', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('joins the session room, relays messages and reconnects with backoff', () => {
    vi.useFakeTimers();
    const sockets: FakeSocket[] = [];
    const statuses: string[] = [];
    const transport = new RelayTransport('wss://relay.example/ws', 'abc', (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    });
    transport.onStatus((status) => statuses.push(status));
    expect(sockets[0]?.url).toBe('wss://relay.example/ws?session=abc');
    transport.send(hello); // not open yet: dropped
    sockets[0]?.open();
    transport.send(hello);
    expect(sockets[0]?.sent).toEqual([encodeMessage(hello)]);

    const received: Message[] = [];
    transport.onMessage((message) => received.push(message));
    sockets[0]?.onmessage?.({ data: encodeMessage(hello) });
    sockets[0]?.onmessage?.({ data: '{"v":1,"type":"nonsense"}' });
    expect(received).toEqual([hello]);

    sockets[0]?.close();
    expect(statuses.at(-1)).toBe('closed');
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    transport.close();
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(2);
  });
});
