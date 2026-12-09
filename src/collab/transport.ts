import type { Message } from './protocol.ts';
import { encodeMessage, parseMessage } from './protocol.ts';

export type TransportStatus = 'connecting' | 'open' | 'closed';

/**
 * How session messages travel. `local` reaches the other tabs and windows of
 * this browser only; `relay` goes through a WebSocket relay server that
 * someone runs (see scripts/relay.ts and docs/adr/0011).
 */
export interface Transport {
  readonly kind: 'local' | 'relay';
  send(message: Message): void;
  onMessage(listener: (message: Message) => void): () => void;
  onStatus(listener: (status: TransportStatus) => void): () => void;
  close(): void;
}

interface ChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

/** Sessions between tabs and windows of the same browser: nothing leaves the device. */
export class BroadcastTransport implements Transport {
  readonly kind = 'local';
  private readonly channel: ChannelLike;
  private readonly listeners = new Set<(message: Message) => void>();

  constructor(
    session: string,
    channel: (name: string) => ChannelLike = (name) => new BroadcastChannel(name),
  ) {
    this.channel = channel(`codecity:session:${session}`);
    this.channel.onmessage = (event) => {
      const message = parseMessage(event.data);
      if (!message) return;
      for (const listener of this.listeners) listener(message);
    };
  }

  send(message: Message): void {
    this.channel.postMessage(encodeMessage(message));
  }

  onMessage(listener: (message: Message) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatus(listener: (status: TransportStatus) => void): () => void {
    listener('open');
    return () => undefined;
  }

  close(): void {
    this.listeners.clear();
    this.channel.onmessage = null;
    this.channel.close();
  }
}

interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
}

const OPEN = 1;
const MAX_BACKOFF_MS = 30_000;

/**
 * Sessions across devices through a relay: every message goes to the
 * relay, which forwards it to the other members of the session. Reconnects
 * with growing pauses; messages sent while disconnected are dropped
 * (presence is resent every few seconds anyway).
 */
export class RelayTransport implements Transport {
  readonly kind = 'relay';
  private readonly url: string;
  private readonly connect: (url: string) => SocketLike;
  private socket: SocketLike | null = null;
  private readonly listeners = new Set<(message: Message) => void>();
  private readonly statusListeners = new Set<(status: TransportStatus) => void>();
  private status: TransportStatus = 'connecting';
  private backoff = 1000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(
    relay: string,
    session: string,
    connect: (url: string) => SocketLike = (url) => new WebSocket(url) as unknown as SocketLike,
  ) {
    const url = new URL(relay);
    url.searchParams.set('session', session);
    this.url = url.href;
    this.connect = connect;
    this.open();
  }

  send(message: Message): void {
    if (this.socket?.readyState === OPEN) this.socket.send(encodeMessage(message));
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

  close(): void {
    this.closed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
    this.setStatus('closed');
    this.listeners.clear();
  }

  private open(): void {
    if (this.closed) return;
    this.setStatus('connecting');
    let socket: SocketLike;
    try {
      socket = this.connect(this.url);
    } catch {
      // Refused before connecting (blocked address, mixed content): try again later.
      this.setStatus('closed');
      this.retry();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.backoff = 1000;
      this.setStatus('open');
    };
    socket.onmessage = (event) => {
      const message = parseMessage(event.data);
      if (!message) return;
      for (const listener of this.listeners) listener(message);
    };
    socket.onerror = () => {
      socket.close();
    };
    socket.onclose = () => {
      if (this.socket !== socket || this.closed) return;
      this.socket = null;
      this.setStatus('closed');
      this.retry();
    };
  }

  private retry(): void {
    if (this.closed) return;
    this.timer = setTimeout(() => {
      this.open();
    }, this.backoff);
    this.backoff = Math.min(MAX_BACKOFF_MS, this.backoff * 2);
  }

  private setStatus(status: TransportStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }
}
