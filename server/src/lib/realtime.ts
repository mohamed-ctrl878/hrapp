import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { config } from '../config.js';
import { loadUser } from '../middleware/auth.js';

let io: Server | null = null;
const room = (userId: string) => `user:${userId}`;

/** Each signed-in user joins a private room. Clients only listen; they cannot send anything. */
export const attachRealtime = (server: HttpServer) => {
  io = new Server(server, { cors: { origin: config.CORS_ORIGIN.split(','), credentials: true }, maxHttpBufferSize: 10_000 });
  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth.token;
    loadUser(typeof token === 'string' ? token : '')
      .then(async (user) => {
        await socket.join(room(user.id));
        next();
      })
      .catch(() => next(new Error('UNAUTHORIZED')));
  });
  return io;
};

export const emitTo = (userId: string, event: string, payload: unknown) => io?.to(room(userId)).emit(event, payload);
export const disconnectUser = (userId: string) => io?.in(room(userId)).disconnectSockets(true);
export const closeRealtime = () => void io?.close();
