import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

const CMD = { CONNECT: 1000, EXIT: 1001, TIME: 201, SIZES: 50, PREPARE: 1500, DATA: 1501, FREE: 1502, REQUEST: 1503, READY: 1504, OK: 2000, NOTHING: 4989, AUTH: 1102, USER_PHOTO: 10010, NO_PHOTO: 4985, UNAUTHORIZED: 2005 };
const SESSION = 0x1234;

export interface Punch { user: string; time: string }

const encodeTime = (s: string) => {
  const [y, mo, d, h, mi, se] = s.split(/[-T:]/).map(Number) as [number, number, number, number, number, number];
  return ((((y - 2000) * 12 + (mo - 1)) * 31 + (d - 1)) * 24 + h) * 3600 + mi * 60 + se;
};
const record = (p: Punch, i: number) => {
  const b = Buffer.alloc(40);
  b.writeUInt16LE(i % 65535, 0);
  b.write(p.user, 2, 9, 'ascii');
  b.writeUInt32LE(encodeTime(p.time), 27);
  return b;
};
const frame = (command: number, data: Buffer = Buffer.alloc(0)) => {
  const b = Buffer.alloc(16 + data.length);
  Buffer.from([0x50, 0x50, 0x82, 0x7d]).copy(b);
  b.writeUInt32LE(8 + data.length, 4);
  b.writeUInt16LE(command, 8);
  b.writeUInt16LE(SESSION, 12);
  data.copy(b, 16);
  return b;
};

/** Speaks the ZKTeco TCP protocol, so the real client library can be tested without a device. */
export class FakeDevice {
  /** Accepts connections but never answers a request for records. */
  silent = false;
  /** What the device's own clock shows. A device without one answers with no time. */
  clock?: string;
  /** Whether it tells how many records it holds. */
  countsRecords = true;
  reads = 0;
  /** User photos by number. */
  photos = new Map<string, Buffer>();
  /** Asks for a Comm Key, and accepts only the answer to this one. */
  keyAnswer?: string;
  private server: Server;
  private sockets = new Set<Socket>();

  constructor(public punches: Punch[]) {
    this.server = createServer((socket) => {
      this.sockets.add(socket);
      socket.on('close', () => this.sockets.delete(socket)).on('error', () => undefined);
      let pending = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        pending = Buffer.concat([pending, chunk]);
        while (pending.length >= 8 && pending.length >= 8 + pending.readUInt32LE(4)) {
          const size = 8 + pending.readUInt32LE(4);
          const message = pending.subarray(8, size);
          pending = pending.subarray(size);
          this.answer(socket, message.readUInt16LE(0), message.subarray(8));
        }
      });
    });
  }

  private answer(socket: Socket, command: number, data: Buffer) {
    const body = Buffer.concat(this.punches.map(record));
    const size = Buffer.alloc(4);
    size.writeUInt32LE(body.length);
    const all = Buffer.concat([size, body]);
    if (command === CMD.CONNECT && this.keyAnswer) return void socket.write(frame(CMD.UNAUTHORIZED));
    if (command === CMD.AUTH) return void socket.write(frame(data.toString('hex') === this.keyAnswer ? CMD.OK : CMD.UNAUTHORIZED));
    if (command === CMD.USER_PHOTO) {
      const photo = this.photos.get(data.toString('latin1').replace(/\.jpg\0$/, ''));
      if (!photo) return void socket.write(frame(CMD.NO_PHOTO));
      const length = Buffer.alloc(8);
      length.writeUInt32LE(photo.length);
      const half = Math.ceil(photo.length / 2);
      return void socket.write(Buffer.concat([frame(CMD.PREPARE, length), frame(CMD.DATA, photo.subarray(0, half)), frame(CMD.DATA, photo.subarray(half)), frame(CMD.OK)]));
    }
    if (command === CMD.TIME && this.clock) {
      const time = Buffer.alloc(4);
      time.writeUInt32LE(encodeTime(this.clock));
      return void socket.write(frame(CMD.OK, time));
    }
    if (command === CMD.SIZES) {
      if (!this.countsRecords) return void socket.write(frame(CMD.OK));
      const sizes = Buffer.alloc(92);
      sizes.writeUInt32LE(this.punches.length, 32);
      sizes.writeUInt32LE(50_000, 64);
      return void socket.write(frame(CMD.OK, sizes));
    }
    if (command === CMD.REQUEST) {
      if (this.silent) return;
      if (!this.punches.length) return void socket.write(frame(CMD.NOTHING));
      this.reads += 1;
      if (all.length < 1000) return void socket.write(frame(CMD.DATA, all));
      const info = Buffer.alloc(9);
      info.writeUInt32LE(all.length, 1);
      return void socket.write(frame(CMD.OK, info));
    }
    if (command === CMD.READY) {
      const start = data.readUInt32LE(0);
      const length = data.readUInt32LE(4);
      // Two messages in one write, the way a network may join them.
      const messages = [frame(CMD.PREPARE, Buffer.alloc(8)), frame(CMD.DATA, all.subarray(start, start + length))];
      // A real device confirms the end of a transfer, and the library takes that for the answer to its next command.
      if (start + length >= all.length) messages.push(frame(CMD.OK));
      return void socket.write(Buffer.concat(messages));
    }
    socket.write(frame(CMD.OK));
  }

  async start() {
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    return (this.server.address() as AddressInfo).port;
  }
  stop() {
    for (const s of this.sockets) s.destroy();
    return new Promise<void>((r) => this.server.close(() => r()));
  }
}
