import type {WriterReply, WriterRequest} from './opfsWriter.worker';

export const fileChunkBytes = 8 * 1024 * 1024;
const downloadDirectory = 'geolab-downloads';
// The browser gives no completion event for a download, so its local copy stays for an hour.
const downloadLifetime = 60 * 60 * 1000;
// WebKit drops a download that has not started when the next link is clicked.
const downloadInterval = 1000;
const memoryDownloadBytes = 16 * 1024 * 1024;

export type FileWriter = {
  write(data: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};
export type SaveTarget = {kind: 'file' | 'download'; open(): Promise<FileWriter>; /** The chosen file, where the browser can write to it again. */ handle?: FileSystemFileHandle};
type FileType = {description: string; accept: Record<string, string[]>};
type SavePicker = (options: {suggestedName: string; types?: FileType[]}) => Promise<FileSystemFileHandle>;

let nextDownloadAt = 0;

export function downloadBlob(name: string, blob: Blob, lifetime = 60_000) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  const now = performance.now();
  const delay = Math.max(0, nextDownloadAt - now);
  nextDownloadAt = now + delay + downloadInterval;
  if (delay) setTimeout(() => link.click(), delay);
  else link.click();
  // Safari can ask for permission before it reads the URL.
  setTimeout(() => URL.revokeObjectURL(url), lifetime);
}

async function openStream(handle: FileSystemFileHandle): Promise<FileWriter> {
  const stream = await handle.createWritable();
  return {
    write: data => stream.write(data),
    close: () => stream.close(),
    abort: () => stream.abort(),
  };
}

async function openWorker(path: readonly string[]): Promise<FileWriter> {
  const worker = new Worker(new URL('./opfsWriter.worker.ts', import.meta.url), {type: 'module'});
  const send = (request: WriterRequest, transfer: Transferable[] = []) => new Promise<void>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<WriterReply>) => {
      const {error} = event.data;
      if (error) reject(new DOMException(error.message, error.name));
      else resolve();
    };
    worker.onerror = () => reject(new Error('Could not write to browser project storage.'));
    worker.postMessage(request, transfer);
  });
  const finish = async () => {
    try {await send({close: true});} finally {worker.terminate();}
  };
  try {await send({open: path});}
  catch (error) {worker.terminate(); throw error;}
  return {
    write: data => {
      const copy = data.slice().buffer;
      return send({data: copy}, [copy]);
    },
    close: finish,
    abort: finish,
  };
}

/** Writes a file in origin-private storage. The path starts at the storage root. */
export async function openLocalWriter(path: readonly string[]): Promise<FileWriter> {
  let directory = await navigator.storage.getDirectory();
  for (const name of path.slice(0, -1)) directory = await directory.getDirectoryHandle(name, {create: true});
  const handle = await directory.getFileHandle(path[path.length - 1], {create: true});
  return typeof handle.createWritable === 'function' ? openStream(handle) : openWorker(path);
}

export async function removeLocalDirectory(parent: FileSystemDirectoryHandle, name: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await parent.removeEntry(name, {recursive: true});
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return;
      if (!(error instanceof DOMException) || error.name !== 'NoModificationAllowedError' || attempt === 19) throw error;
      // Browsers can release worker-owned file locks after worker termination returns.
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }
}

export async function copyFile(source: Blob, writer: FileWriter, signal?: AbortSignal) {
  try {
    for (let offset = 0; offset < source.size; offset += fileChunkBytes) {
      signal?.throwIfAborted();
      await writer.write(new Uint8Array(await source.slice(offset, offset + fileChunkBytes).arrayBuffer()));
    }
    signal?.throwIfAborted();
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

/** Removes local copies left by downloads from earlier sessions. */
export async function removeExpiredDownloads(now = Date.now()) {
  const origin = await navigator.storage.getDirectory();
  let root: FileSystemDirectoryHandle;
  try {root = await origin.getDirectoryHandle(downloadDirectory);} catch {return;}
  const names: string[] = [];
  for await (const name of (root as unknown as {keys(): AsyncIterable<string>}).keys()) names.push(name);
  for (const name of names) {
    if (now - Number(name.split('-', 1)[0]) > downloadLifetime) await removeLocalDirectory(root, name).catch(() => {});
  }
}

async function openDownload(name: string, type: string): Promise<FileWriter> {
  await removeExpiredDownloads();
  const origin = await navigator.storage.getDirectory();
  const root = await origin.getDirectoryHandle(downloadDirectory, {create: true});
  const id = Date.now() + '-' + crypto.randomUUID();
  const directory = await root.getDirectoryHandle(id, {create: true});
  let writer: FileWriter;
  try {writer = await openLocalWriter([downloadDirectory, id, name]);}
  catch (error) {await removeLocalDirectory(root, id).catch(() => {}); throw error;}
  return {
    write: writer.write,
    async close() {
      await writer.close();
      const file = await (await directory.getFileHandle(name)).getFile();
      // A slice keeps the data on disk and sets the media type.
      downloadBlob(name, file.slice(0, file.size, type), downloadLifetime);
      setTimeout(() => void removeLocalDirectory(root, id).catch(() => {}), downloadLifetime);
    },
    async abort() {
      try {await writer.abort();} catch {/* The incomplete copy is removed below. */}
      await removeLocalDirectory(root, id);
    },
  };
}

function openMemoryDownload(name: string, type: string): FileWriter {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  return {
    async write(data) {
      bytes += data.length;
      if (bytes > memoryDownloadBytes) throw new Error('Large export requires browser file storage.');
      parts.push(data.slice());
    },
    async close() {downloadBlob(name, new Blob(parts, {type}));},
    async abort() {parts.length = 0;},
  };
}

export function fileTarget(handle: FileSystemFileHandle): SaveTarget {
  return {kind: 'file', handle, open: () => openStream(handle)};
}

/** Asks where to save, or prepares a regular download in browsers without a save dialog. */
export async function chooseSaveTarget(name: string, type: string, types?: FileType[]): Promise<SaveTarget> {
  const picker = (window as Window & {showSaveFilePicker?: SavePicker}).showSaveFilePicker;
  if (picker) {
    const handle = await picker.call(window, {suggestedName: name, ...(types && {types})});
    return fileTarget(handle);
  }
  return {kind: 'download', open: async () => {
    // Private windows can expose the storage API and then refuse every request to it.
    const stored = await navigator.storage?.getDirectory?.().then(() => true, () => false);
    return stored ? openDownload(name, type) : openMemoryDownload(name, type);
  }};
}
