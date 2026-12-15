import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';

const EMPTY_STATE = () => ({
  version: 1,
  clients: {},
  codes: {},
  sessions: {},
  workspaces: {},
  requests: [],
});

/** Durable, single-instance storage. Credentials are represented only by hashes. */
export class JsonStore {
  #path;
  #state = EMPTY_STATE();
  #queue = Promise.resolve();

  constructor(path) {
    this.#path = path;
  }

  async open() {
    await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 });
    try {
      const state = JSON.parse(await readFile(this.#path, 'utf8'));
      if (state?.version !== 1 || typeof state.clients !== 'object' || typeof state.sessions !== 'object') {
        throw new Error('Unsupported or invalid MCP store format');
      }
      this.#state = { ...EMPTY_STATE(), ...state };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      await this.#persist(this.#state);
    }
    return this;
  }

  async read(select) {
    await this.#queue;
    return select(structuredClone(this.#state));
  }

  async update(mutator) {
    const operation = this.#queue.then(async () => {
      const next = structuredClone(this.#state);
      const result = await mutator(next);
      await this.#persist(next);
      this.#state = next;
      return result;
    });
    this.#queue = operation.catch(() => {});
    return operation;
  }

  async #persist(state) {
    const temp = `${this.#path}.${process.pid}.${Date.now()}.tmp`;
    let handle;
    try {
      handle = await open(temp, 'wx', 0o600);
      await handle.writeFile(`${JSON.stringify(state)}\n`, 'utf8');
      await handle.sync();
      await handle.close();
      handle = undefined;
      await rename(temp, this.#path);
    } finally {
      await handle?.close().catch(() => {});
      await rm(temp, { force: true }).catch(() => {});
    }
  }
}
