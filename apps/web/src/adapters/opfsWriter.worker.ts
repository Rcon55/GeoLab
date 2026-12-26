// Safari before version 26 has no createWritable. Its synchronous file handles are
// available only in a worker, so this worker writes one local file on request.
type SyncHandle = {
  write(data: Uint8Array, options: {at: number}): number;
  truncate(size: number): void | Promise<void>;
  flush(): void | Promise<void>;
  close(): void | Promise<void>;
};
export type WriterRequest = {open: readonly string[]} | {data: ArrayBuffer} | {close: true};
export type WriterReply = {error?: {name: string; message: string}};

let handle: SyncHandle | undefined;
let position = 0;

async function run(request: WriterRequest) {
  if ('open' in request) {
    let directory = await navigator.storage.getDirectory();
    for (const name of request.open.slice(0, -1)) directory = await directory.getDirectoryHandle(name);
    const file = await directory.getFileHandle(request.open[request.open.length - 1]);
    handle = await (file as unknown as {createSyncAccessHandle(): Promise<SyncHandle>}).createSyncAccessHandle();
    await handle.truncate(0);
    return;
  }
  if (!handle) throw new Error('The local file is not open.');
  if ('data' in request) {
    const data = new Uint8Array(request.data);
    for (let offset = 0; offset < data.length;) {
      const written = handle.write(data.subarray(offset), {at: position});
      if (!written) throw new DOMException('The local file could not be written completely.', 'QuotaExceededError');
      offset += written;
      position += written;
    }
    return;
  }
  const closing = handle;
  handle = undefined;
  try {await closing.flush();} finally {await closing.close();}
}

self.onmessage = async (event: MessageEvent<WriterRequest>) => {
  const reply: WriterReply = {};
  try {await run(event.data);}
  catch (error) {
    const {name, message} = error as Error;
    reply.error = {name, message};
  }
  self.postMessage(reply);
};
