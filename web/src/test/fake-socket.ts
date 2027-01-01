type Listener = (payload?: unknown) => void;
const listeners = new Map<string, Listener>();

/** Replaces `socket.io-client` in tests, through the alias in vite.config.ts. */
export const io = () => ({
  active: false,
  on: (event: string, fn: Listener) => void listeners.set(event, fn),
  connect: () => undefined,
  close: () => listeners.clear(),
});

export const isListening = (event: string) => listeners.has(event);

/** Pushes an event to the page as the server would. */
export const receive = (event: string, payload?: unknown) => {
  const fn = listeners.get(event);
  if (!fn) throw new Error(`No listener for ${event}`);
  fn(payload);
};
