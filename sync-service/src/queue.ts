import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const exists = (e: unknown) => (e as NodeJS.ErrnoException)?.code !== 'ENOENT';

/** Written beside the target and renamed, so a crash never leaves half a file. */
export const writeAtomic = async (path: string, value: unknown) => {
  await writeFile(`${path}.tmp`, JSON.stringify(value));
  await rename(`${path}.tmp`, path);
};
export const readJson = async <T>(path: string, fallback: T): Promise<T> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch (e) {
    if (exists(e)) throw e;
    return fallback;
  }
};

/** First-in, first-out batches on disk. They survive restarts and API outages. */
export class DiskQueue<T> {
  private counter = 0;
  constructor(private readonly dir: string) {}

  private path = (name: string) => join(this.dir, 'queue', name);

  async init() {
    await mkdir(join(this.dir, 'queue'), { recursive: true });
    await mkdir(join(this.dir, 'failed'), { recursive: true });
  }

  async push(item: T) {
    const name = `${String(Date.now()).padStart(15, '0')}-${String(this.counter++).padStart(6, '0')}.json`;
    await writeAtomic(this.path(name), item);
  }

  async names() {
    return (await readdir(join(this.dir, 'queue'))).filter((f) => f.endsWith('.json')).sort();
  }

  read = async (name: string) => JSON.parse(await readFile(this.path(name), 'utf8')) as T;
  remove = (name: string) => rm(this.path(name), { force: true });
  /** Sets aside a batch the API will never accept, so it cannot block the others. */
  quarantine = (name: string) => rename(this.path(name), join(this.dir, 'failed', name));
}
