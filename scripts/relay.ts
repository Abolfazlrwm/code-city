/**
 * Reference relay for shared Code City sessions across devices.
 *
 *   npm run relay                     (listens on :8787)
 *   PORT=9000 RELAY_ORIGINS=https://abolfazlrwm.github.io npm run relay
 *
 * Then open a city with `?relay=wss://your-host/` added to its link. The
 * relay only forwards text messages between the members of a session
 * (`?session=<id>`); it stores nothing and understands nothing: clients
 * validate every message. Put it behind TLS (wss://) in production.
 * No dependencies: a minimal WebSocket (RFC 6455) implementation.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import { createServer } from 'node:http';
import type { Duplex } from 'node:stream';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024;
/** Messages per second a connection may send before extra ones are dropped. */
const RATE = 30;
const PING_MS = 30_000;
/** Members of one session, and connections in all, before newcomers are turned away. */
const MAX_ROOM = 50;
const MAX_CLIENTS = 2000;

interface Client {
  readonly socket: Duplex;
  readonly session: string;
  buffer: Buffer;
  tokens: number;
  refilled: number;
  alive: boolean;
}

function frame(opcode: number, payload: Buffer): Buffer {
  const length = payload.length;
  let header: Buffer;
  if (length < 126) {
    header = Buffer.from([0x80 | opcode, length]);
  } else if (length < 65_536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  return Buffer.concat([header, payload]);
}

interface Parsed {
  readonly opcode: number;
  readonly payload: Buffer;
  readonly fin: boolean;
  readonly size: number;
}

/** One frame from the start of `buffer`, or null when it is incomplete. */
function parseFrame(buffer: Buffer): Parsed | null | 'invalid' {
  if (buffer.length < 2) return null;
  const first = buffer[0] ?? 0;
  const second = buffer[1] ?? 0;
  const masked = (second & 0x80) !== 0;
  if (!masked) return 'invalid'; // clients must mask
  let length = second & 0x7f;
  let offset = 2;
  if (length === 126) {
    if (buffer.length < 4) return null;
    length = buffer.readUInt16BE(2);
    offset = 4;
  } else if (length === 127) {
    if (buffer.length < 10) return null;
    const big = buffer.readBigUInt64BE(2);
    if (big > BigInt(MAX_MESSAGE)) return 'invalid';
    length = Number(big);
    offset = 10;
  }
  if (length > MAX_MESSAGE) return 'invalid';
  if (buffer.length < offset + 4 + length) return null;
  const mask = buffer.subarray(offset, offset + 4);
  const payload = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length));
  for (let i = 0; i < payload.length; i++) payload[i] = (payload[i] ?? 0) ^ (mask[i % 4] ?? 0);
  return { opcode: first & 0x0f, payload, fin: (first & 0x80) !== 0, size: offset + 4 + length };
}

export interface RelayOptions {
  readonly port?: number;
  readonly host?: string;
  /** Allowed page origins (empty: any). */
  readonly origins?: readonly string[];
  /** Most explorers in one session (default 50). */
  readonly maxRoom?: number;
  /** Most connections in all (default 2000). */
  readonly maxClients?: number;
}

export interface Relay {
  readonly server: Server;
  readonly port: number;
  readonly sessions: () => number;
  /** Explorers connected to one session. */
  readonly members: (session: string) => number;
  close(): Promise<void>;
}

/** Start a relay; resolves once it listens. */
export function startRelay(options: RelayOptions = {}): Promise<Relay> {
  const rooms = new Map<string, Set<Client>>();
  const origins = new Set(options.origins ?? []);
  const maxRoom = options.maxRoom ?? MAX_ROOM;
  const maxClients = options.maxClients ?? MAX_CLIENTS;
  let clients = 0;
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.end('Code City session relay\n');
  });

  const leave = (client: Client): void => {
    const room = rooms.get(client.session);
    if (room?.delete(client) === true) clients--;
    if (room?.size === 0) rooms.delete(client.session);
  };

  const close = (client: Client, code = 1000): void => {
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code, 0);
    if (!client.socket.destroyed) {
      client.socket.end(frame(0x8, payload));
    }
    leave(client);
  };

  server.on('upgrade', (request: IncomingMessage, socket: Duplex) => {
    const url = new URL(request.url ?? '/', 'http://relay');
    const session = url.searchParams.get('session') ?? '';
    const key = request.headers['sec-websocket-key'];
    const origin = request.headers.origin ?? '';
    if (
      request.headers.upgrade?.toLowerCase() !== 'websocket' ||
      typeof key !== 'string' ||
      !/^[a-z0-9]{6,64}$/.test(session) ||
      (origins.size > 0 && !origins.has(origin))
    ) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    if ((rooms.get(session)?.size ?? 0) >= maxRoom || clients >= maxClients) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      return;
    }
    const accept = createHash('sha1')
      .update(key + GUID)
      .digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    const client: Client = {
      socket,
      session,
      buffer: Buffer.alloc(0),
      tokens: RATE,
      refilled: Date.now(),
      alive: true,
    };
    const room = rooms.get(session) ?? new Set<Client>();
    room.add(client);
    rooms.set(session, room);
    clients++;

    socket.on('data', (chunk: Buffer) => {
      client.buffer = Buffer.concat([client.buffer, chunk]);
      for (;;) {
        const parsed = parseFrame(client.buffer);
        if (parsed === null) return;
        if (parsed === 'invalid' || !parsed.fin) {
          close(client, 1009);
          return;
        }
        client.buffer = client.buffer.subarray(parsed.size);
        switch (parsed.opcode) {
          case 0x1: {
            const now = Date.now();
            client.tokens = Math.min(RATE, client.tokens + ((now - client.refilled) / 1000) * RATE);
            client.refilled = now;
            if (client.tokens < 1) break;
            client.tokens--;
            const out = frame(0x1, parsed.payload);
            for (const other of rooms.get(session) ?? []) {
              if (other !== client && !other.socket.destroyed) other.socket.write(out);
            }
            break;
          }
          case 0x8:
            close(client);
            return;
          case 0x9:
            socket.write(frame(0xa, parsed.payload));
            break;
          case 0xa:
            client.alive = true;
            break;
          default:
            close(client, 1003);
            return;
        }
      }
    });
    socket.on('close', () => {
      leave(client);
    });
    socket.on('error', () => {
      leave(client);
    });
  });

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.alive) {
          client.socket.destroy();
          leave(client);
          continue;
        }
        client.alive = false;
        client.socket.write(frame(0x9, Buffer.alloc(0)));
      }
    }
  }, PING_MS);
  heartbeat.unref();

  return new Promise((resolve) => {
    server.listen(options.port ?? 8787, options.host ?? '0.0.0.0', () => {
      const address = server.address();
      resolve({
        server,
        port: typeof address === 'object' && address ? address.port : (options.port ?? 8787),
        sessions: () => rooms.size,
        members: (session) => rooms.get(session)?.size ?? 0,
        close: () =>
          new Promise((done) => {
            clearInterval(heartbeat);
            for (const room of rooms.values()) {
              for (const client of room) client.socket.destroy();
            }
            rooms.clear();
            server.close(() => {
              done();
            });
          }),
      });
    });
  });
}

// Started directly (npm run relay), not imported by a test.
if (process.argv[1]?.endsWith('relay.ts') === true) {
  const port = Number(process.env.PORT ?? 8787);
  const origins = (process.env.RELAY_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
  const relay = await startRelay({ port, origins });
  console.info(
    `Code City relay on port ${String(relay.port)}${origins.length > 0 ? ` for ${origins.join(', ')}` : ''}`,
  );
}
