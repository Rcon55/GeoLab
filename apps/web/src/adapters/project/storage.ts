import {AsyncDuckDB, DuckDBAccessMode, VoidLogger} from '@duckdb/duckdb-wasm';
import type {AsyncDuckDBConnection} from '@duckdb/duckdb-wasm';
import workerUrl from '@duckdb/duckdb-wasm/dist/duckdb-browser-base.worker.js?url';
import moduleUrl from '@duckdb/duckdb-wasm/dist/duckdb-base.wasm?url';

const directoryName = 'geolab-local-projects';
const databaseName = 'project.duckdb';
export const projectChunkBytes = 8 * 1024 * 1024;
let runtime: Promise<{worker: string; module: string}> | undefined;
let emptyProject: Promise<File> | undefined;

export type ProjectStage = 'Starting local project engine…' | 'Preparing local storage…' | 'Reading project data…' | 'Validating project…' | 'Writing project data…' | 'Restoring workspace…';
export type ProjectProgress = (stage: ProjectStage) => void;

async function measure<T>(stage: string, action: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {return await action();}
  finally {performance.measure('geolab.project.' + stage, {start, end: performance.now()});}
}

export function prepareProjectRuntime() {
  runtime ??= measure('resources', async () => {
    const signal = AbortSignal.timeout(30000);
    const responses = await Promise.all([fetch(workerUrl, {signal}), fetch(moduleUrl, {signal})]);
    if (responses.some(response => !response.ok || response.headers.get('content-type')?.includes('text/html'))) {
      throw new Error('Could not load the local project engine.');
    }
    const [worker, module] = await Promise.all(responses.map(response => response.blob()));
    return {
      worker: URL.createObjectURL(new Blob([worker], {type: 'text/javascript'})),
      module: URL.createObjectURL(new Blob([module], {type: 'application/wasm'})),
    };
  }).catch(() => {runtime = undefined; throw new Error('Could not load the local project engine.');});
  return runtime;
}

async function makeDatabaseWorker(progress?: ProjectProgress) {
  progress?.('Starting local project engine…');
  const bundle = await prepareProjectRuntime();
  let worker: Worker;
  try {worker = new Worker(bundle.worker);}
  catch {throw new Error('Could not start the local project engine.');}
  const db = new AsyncDuckDB(new VoidLogger(), worker);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await measure('worker', () => Promise.race([db.instantiate(bundle.module), new Promise<never>((_, reject) => {
      worker.addEventListener('error', () => reject(new Error('Could not start the local project engine.')), {once: true});
      timer = setTimeout(() => reject(new Error('Could not start the local project engine.')), 30000);
    })]));
    return db;
  } catch (error) {
    await db.terminate();
    throw new Error('Could not start the local project engine.');
  } finally {
    clearTimeout(timer);
  }
}

function newProjectFile(progress?: ProjectProgress) {
  emptyProject ??= (async () => {
    const db = await makeDatabaseWorker(progress);
    try {
      // A newly allocated OPFS file has no DuckDB header. Create a valid empty
      // database in a worker buffer before moving it to persistent storage.
      await db.open({opfs: {disabled: true}});
      const connection = await db.connect();
      const path = 'js_buffer://geolab-project-seed.duckdb';
      await connection.query("ATTACH '" + path + "' AS seed (STORAGE_VERSION 'v1.4.0')");
      await connection.query('CHECKPOINT seed');
      const bytes = new Uint8Array(await db.copyFileToBuffer(path));
      await connection.close();
      return new File([bytes], databaseName);
    } finally {
      await db.terminate();
    }
  })().catch(error => {emptyProject = undefined; throw error;});
  return emptyProject;
}

export async function transferProject(file: File, destination: FileSystemFileHandle, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const writer = await destination.createWritable();
  try {
    for (let offset = 0; offset < file.size; offset += projectChunkBytes) {
      signal?.throwIfAborted();
      await writer.write(await file.slice(offset, offset + projectChunkBytes).arrayBuffer());
    }
    signal?.throwIfAborted();
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

type RunningDatabase = {db: AsyncDuckDB; connection: AsyncDuckDBConnection};

export class ProjectStorage {
  private running: RunningDatabase | undefined;
  private constructor(
    private readonly root: FileSystemDirectoryHandle,
    private readonly id: string,
    private readonly directory: FileSystemDirectoryHandle,
  ) {}

  static async stage(file?: File, signal?: AbortSignal, progress?: ProjectProgress) {
    progress?.('Preparing local storage…');
    signal?.throwIfAborted();
    if (!navigator.storage?.getDirectory) throw new Error('Browser project storage is unavailable.');
    const origin = await navigator.storage.getDirectory();
    const root = await origin.getDirectoryHandle(directoryName, {create: true});
    const id = crypto.randomUUID();
    const directory = await root.getDirectoryHandle(id, {create: true});
    const storage = new ProjectStorage(root, id, directory);
    try {
      const handle = await directory.getFileHandle(databaseName, {create: true});
      const source = file ?? await newProjectFile(progress);
      progress?.(file ? 'Reading project data…' : 'Writing project data…');
      await measure('stage', () => transferProject(source, handle, signal));
      return storage;
    } catch (error) {
      await storage.dispose();
      throw error;
    }
  }

  get connection() {
    if (!this.running) throw new Error('The project database is closed.');
    return this.running.connection;
  }

  get key() {return this.id;}

  async open(readOnly: boolean, progress?: ProjectProgress) {
    await this.close();
    const db = await makeDatabaseWorker(progress);
    try {
      const path = 'opfs://' + directoryName + '/' + this.id;
      await db.open({
        path: path + '/' + databaseName,
        accessMode: readOnly ? DuckDBAccessMode.READ_ONLY : DuckDBAccessMode.READ_WRITE,
        maximumThreads: 1,
        temporaryDirectory: path + '/scratch',
      });
      const connection = await db.connect();
      await connection.query("SET autoinstall_known_extensions = false");
      await connection.query("SET autoload_known_extensions = false");
      await connection.query("SET memory_limit = '512 MiB'");
      await connection.query("SET preserve_insertion_order = false");
      await connection.query("SET enable_external_access = false");
      this.running = {db, connection};
    } catch (error) {
      await db.terminate();
      throw error;
    }
  }

  async export(destination: FileSystemFileHandle, signal?: AbortSignal, progress?: ProjectProgress) {
    progress?.('Writing project data…');
    await this.connection.query('CHECKPOINT');
    await this.running?.db.flushFiles();
    await this.close();
    try {
      const handle = await this.directory.getFileHandle(databaseName);
      const source = await handle.getFile();
      await measure('export', () => transferProject(source, destination, signal));
    } finally {
      await this.open(false, progress);
    }
  }

  async close() {
    const running = this.running;
    this.running = undefined;
    if (!running) return;
    try {
      await running.connection.close();
    } finally {
      await running.db.terminate();
    }
  }

  async dispose() {
    try {
      await this.close();
    } finally {
      for (let attempt = 0; ; attempt++) {
        try {
          await this.root.removeEntry(this.id, {recursive: true});
          break;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'NotFoundError') break;
          if (!(error instanceof DOMException) || error.name !== 'NoModificationAllowedError' || attempt === 19) throw error;
          // Chromium can release worker-owned file locks after worker termination returns.
          await new Promise(resolve => setTimeout(resolve, 25));
        }
      }
    }
  }
}
