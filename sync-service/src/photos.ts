import { connect, type Socket } from 'node:net';
import type { DeviceConfig } from './config.js';

const CMD = { CONNECT: 1000, EXIT: 1001, AUTH: 1102, USER_PHOTO: 10010 };
const REPLY = { OK: 2000, UNAUTHORIZED: 2005, PREPARE: 1500, DATA: 1501 };
const MAGIC = Buffer.from([0x50, 0x50, 0x82, 0x7d]);
/** Far above any real one, which is about 10 KB. */
const MAX_PHOTO = 500_000;

interface Message { command: number; session: number; data: Buffer }

const checksum = (b: Buffer) => {
  let sum = 0;
  for (let i = 0; i < b.length; i += 2) sum += i + 1 < b.length ? b.readUInt16LE(i) : b[i]!;
  while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
  return ~sum & 0xffff;
};

/** The answer to a device that asks for its Comm Key, when that key is the default, 0. */
export const defaultKeyAnswer = (session: number) => {
  const k = Buffer.alloc(4);
  k.writeUInt32LE(session);
  [0x5a, 0x4b, 0x53, 0x4f].forEach((c, i) => (k[i] = k[i]! ^ c));
  const ticks = 50;
  return Buffer.from([k[2]! ^ ticks, k[3]! ^ ticks, ticks, k[1]! ^ ticks]);
};

/** A small client for the one thing node-zklib cannot do: read a reply that arrives in several messages. */
class Session {
  private buffer = Buffer.alloc(0);
  private waiting: Message[] = [];
  private wake: (() => void) | null = null;
  private failure: Error | null = null;
  private session = 0;
  private reply = 0;

  constructor(private readonly socket: Socket, private readonly timeout: number) {
    const fail = (e: Error) => { this.failure ??= e; this.wake?.(); };
    socket.on('error', fail).on('close', () => fail(new Error('The device closed the connection')));
    socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      while (this.buffer.length >= 16) {
        const size = this.buffer.readUInt32LE(4);
        if (!this.buffer.subarray(0, 4).equals(MAGIC) || size < 8 || size > MAX_PHOTO + 1024) return void socket.destroy(new Error('Unexpected reply'));
        if (this.buffer.length < 8 + size) break;
        const m = this.buffer.subarray(8, 8 + size);
        this.waiting.push({ command: m.readUInt16LE(0), session: m.readUInt16LE(4), data: Buffer.from(m.subarray(8)) });
        this.buffer = this.buffer.subarray(8 + size);
      }
      this.wake?.();
    });
  }

  async next(): Promise<Message> {
    const deadline = Date.now() + this.timeout;
    while (!this.waiting.length) {
      if (this.failure) throw this.failure;
      const left = deadline - Date.now();
      if (left <= 0) throw new Error('The device did not answer');
      await new Promise<void>((done) => {
        const timer = setTimeout(done, left);
        this.wake = () => { clearTimeout(timer); done(); };
      });
      this.wake = null;
    }
    return this.waiting.shift()!;
  }

  send(command: number, data: Buffer = Buffer.alloc(0)) {
    const b = Buffer.alloc(16 + data.length);
    MAGIC.copy(b);
    b.writeUInt32LE(8 + data.length, 4);
    b.writeUInt16LE(command, 8);
    b.writeUInt16LE(this.session, 12);
    b.writeUInt16LE(this.reply, 14);
    data.copy(b, 16);
    b.writeUInt16LE(checksum(b.subarray(8)), 10);
    this.reply = (this.reply + 1) & 0xffff;
    this.socket.write(b);
  }

  async open() {
    this.send(CMD.CONNECT);
    let answer = await this.next();
    this.session = answer.session;
    if (answer.command === REPLY.UNAUTHORIZED) {
      this.send(CMD.AUTH, defaultKeyAnswer(this.session));
      answer = await this.next();
    }
    if (answer.command !== REPLY.OK) throw new Error('The device refused the connection. Is a Comm Key set on it?');
  }

  /** Null when the device has no photo of this user, or does not offer photos. */
  async photo(user: string): Promise<Buffer | null> {
    this.send(CMD.USER_PHOTO, Buffer.from(`${user}.jpg\0`, 'latin1'));
    const first = await this.next();
    if (first.command !== REPLY.PREPARE) return null;
    const size = first.data.length >= 4 ? first.data.readUInt32LE(0) : 0;
    if (!size || size > MAX_PHOTO) throw new Error(`Unexpected photo size ${size}`);
    const parts: Buffer[] = [];
    for (;;) {
      const m = await this.next();
      if (m.command === REPLY.DATA) parts.push(m.data);
      // The device confirms the end of the transfer.
      else if (m.command === REPLY.OK) break;
      else throw new Error(`The device stopped sending (${m.command})`);
    }
    const photo = Buffer.concat(parts);
    if (photo.length !== size) throw new Error('The photo arrived incomplete');
    return photo;
  }
}

/** Reads user photos one by one and hands each over, null for a user without one. Never writes to the device. */
export const readUserPhotos = async (device: DeviceConfig, users: string[], timeout: number, onPhoto: (user: string, photo: Buffer | null) => Promise<void>) => {
  const socket = connect({ host: device.ip, port: device.port });
  const session = new Session(socket, timeout);
  try {
    await session.open();
    for (const user of users) await onPhoto(user, await session.photo(user));
    session.send(CMD.EXIT);
  } finally {
    socket.end();
    setTimeout(() => socket.destroy(), 1000).unref();
  }
};
