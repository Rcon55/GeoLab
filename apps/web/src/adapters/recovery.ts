import type {SessionContent, StoredCurve} from '../project/snapshot.ts';
import {copyFile, openLocalWriter, removeLocalDirectory} from './browserFiles';

const directoryName = 'geolab-recovery';
const lifetime = 14 * 24 * 60 * 60 * 1000;
const states = ['state-a.json', 'state-b.json'] as const;

type CurveIndex = Pick<StoredCurve, 'source' | 'position'> & {file: string; offset: number; length: number};
/** Data files are written once and never changed. This record names the ones that belong together. */
type State = Pick<SessionContent, 'workspace' | 'sources' | 'objects' | 'patches' | 'assignments'> & {
  version: 1; sequence: number; time: number; name: string; tables: {id: string; file: string}[]; curves: CurveIndex[];
};
export type RecoveryOffer = {id: string; name: string; time: number};
type Copy = {id: string; root: FileSystemDirectoryHandle; directory: FileSystemDirectoryHandle; release: () => void};

const root = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(directoryName, {create: true});
const namesIn = async (directory: FileSystemDirectoryHandle) => {
  const names: string[] = [];
  for await (const name of (directory as unknown as {keys(): AsyncIterable<string>}).keys()) names.push(name);
  return names;
};

/** The copy belongs to the tab that holds its lock. The browser frees the lock when the tab is gone. */
function own(id: string): Promise<(() => void) | undefined> {
  return new Promise((resolve, reject) => {
    navigator.locks.request(directoryName + '-' + id, {ifAvailable: true}, lock => {
      if (!lock) return resolve(undefined);
      return new Promise<void>(release => resolve(release));
    }).catch(reject);
  });
}

async function readState(directory: FileSystemDirectoryHandle): Promise<State | undefined> {
  const found = await Promise.all(states.map(async (name): Promise<State | undefined> => {
    // A record that was being written when the tab closed is not complete. The one before it is.
    try {return JSON.parse(await (await (await directory.getFileHandle(name)).getFile()).text());} catch {return undefined;}
  }));
  return found.filter(state => state?.version === 1).sort((a, b) => b!.sequence - a!.sequence)[0];
}

export const recoveryAvailable = () => typeof navigator.storage?.getDirectory === 'function' && !!navigator.locks;

/** Unsaved work of this tab in private browser storage. It never leaves the device. */
export class RecoveryStore {
  private copy: Copy | undefined;
  private readonly found = new Map<string, Copy>();
  private sequence = 0;
  private files = new WeakMap<object, string | Omit<CurveIndex, 'source' | 'position'>>();
  private previous: readonly string[] = [];
  /** Saves left until no record names a file that was dropped. */
  private stale = 0;
  /** Writing and deleting follow each other. */
  private queue: Promise<unknown> = Promise.resolve();

  private next<T>(action: () => Promise<T>): Promise<T> {
    const result = this.queue.then(action);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Copies left by tabs that are gone. The tab that offers them keeps them from other tabs. */
  find(now = Date.now()): Promise<RecoveryOffer[]> {
    return this.next(async () => {
      const parent = await root(), offers: RecoveryOffer[] = [];
      for (const id of await namesIn(parent)) {
        if (id === this.copy?.id || this.found.has(id)) continue;
        const release = await own(id);
        if (!release) continue;
        try {
          const directory = await parent.getDirectoryHandle(id), state = await readState(directory);
          if (state && now - state.time < lifetime) {
            this.found.set(id, {id, root: parent, directory, release});
            offers.push({id, name: state.name, time: state.time});
            continue;
          }
          await removeLocalDirectory(parent, id);
        } catch {/* Another tab can remove the copy first. */}
        release();
      }
      return offers.sort((a, b) => b.time - a.time);
    });
  }

  async read(id: string): Promise<{content: SessionContent; name: string}> {
    const {directory} = this.found.get(id)!, state = await readState(directory);
    if (!state) throw new Error('The copy of unsaved work is damaged.');
    try {
      const file = async (name: string) => (await directory.getFileHandle(name)).getFile();
      const {tables, curves, name, workspace, sources, objects, patches, assignments} = state;
      return {name, content: {workspace, sources, objects, patches, assignments,
        tables: new Map(await Promise.all(tables.map(async ({id, file: name}) => [id, JSON.parse(await (await file(name)).text())] as const))),
        curves: await Promise.all(curves.map(async ({source, position, file: name, offset, length}) => {
          const bytes = await (await file(name)).slice(offset, offset + length * 8).arrayBuffer();
          return {source, position, values: new Float64Array(bytes, 0, length)};
        }))}};
    } catch (error) {throw new Error('The copy of unsaved work is damaged.', {cause: error});}
  }

  /** The restored work goes on in the same copy, so it is never without one. */
  adopt(id: string) {
    return this.next(async () => {
      await this.dispose();
      const copy = this.found.get(id)!;
      this.found.delete(id);
      this.copy = copy;
      this.files = new WeakMap();
      this.sequence = (await readState(copy.directory))?.sequence ?? 0;
      this.previous = [];
      this.stale = 2;
    });
  }

  remove(id: string) {
    return this.next(async () => {
      const copy = this.found.get(id);
      if (!copy) return;
      await removeLocalDirectory(copy.root, id);
      this.found.delete(id);
      copy.release();
    });
  }

  /** Data are written once. Later changes write only the description of the session. */
  save(read: () => {content: SessionContent; name: string} | undefined) {
    return this.next(async () => {
      const next = read();
      if (!next) return;
      const {content, name} = next, copy = this.copy ??= await this.create();
      const write = async (file: string, blob: Blob) => copyFile(blob, await openLocalWriter([directoryName, copy.id, file]));
      const tables: State['tables'] = [];
      for (const [id, table] of content.tables) {
        let file = this.files.get(table.rows) as string | undefined;
        if (!file) {
          file = 'rows-' + crypto.randomUUID() + '.json';
          await write(file, new Blob([JSON.stringify(table)]));
          this.files.set(table.rows, file);
        }
        tables.push({id, file});
      }
      const added = [...new Set(content.curves.map(curve => curve.values).filter(values => !this.files.has(values)))];
      if (added.length) {
        const file = 'curves-' + crypto.randomUUID() + '.bin';
        await write(file, new Blob(added as BlobPart[]));
        let offset = 0;
        for (const values of added) {
          this.files.set(values, {file, offset, length: values.length});
          offset += values.byteLength;
        }
      }
      const curves = content.curves.map(({source, position, values}): CurveIndex => ({source, position, ...this.files.get(values) as Omit<CurveIndex, 'source' | 'position'>}));
      const {workspace, sources, objects, patches, assignments} = content;
      const state: State = {version: 1, sequence: ++this.sequence, time: Date.now(), name, workspace, sources, objects, patches, assignments, tables, curves};
      await write(states[state.sequence % 2], new Blob([JSON.stringify(state)]));
      // The record before this one can still be needed, so its data stay for one more turn.
      const used = [...new Set([...tables, ...curves].map(({file}) => file))], kept = new Set<string>([...states, ...used]);
      if (this.previous.some(file => !used.includes(file))) this.stale = 2;
      if (this.stale && !--this.stale) {
        for (const file of await namesIn(copy.directory)) if (!kept.has(file)) await copy.directory.removeEntry(file).catch(() => {});
      }
      this.previous = used;
    });
  }

  /** The work is saved, or the person let it go. */
  clear() {return this.next(() => this.dispose());}

  private async create(): Promise<Copy> {
    const id = crypto.randomUUID(), parent = await root(), release = await own(id);
    return {id, root: parent, directory: await parent.getDirectoryHandle(id, {create: true}), release: release!};
  }

  private async dispose() {
    const copy = this.copy;
    if (!copy) return;
    this.copy = undefined;
    this.files = new WeakMap();
    this.sequence = 0;
    this.previous = [];
    await removeLocalDirectory(copy.root, copy.id);
    copy.release();
  }
}
