import type { TableQuery, TableResult } from '../../../../src/geolab/table_query';
import { chooseSaveTarget, downloadBlob, fileChunkBytes } from '../adapters/browserFiles.ts';
export const delimited = (values: readonly string[], separator: string) =>
  values
    .map((v) =>
      v.includes(separator) || /[\r\n"]/.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v,
    )
    .join(separator);
export function downloadText(name: string, value: string, type = 'text/plain') {
  downloadBlob(name, new Blob([value], { type }));
}
export async function exportTable(
  name: string,
  q: TableQuery,
  headers: string[],
  fetchPage: (q: TableQuery) => Promise<TableResult>,
  value: (cell: TableResult['rows'][number]['cells'][number]) => string[],
  signal: AbortSignal,
  stream?: (query: TableQuery, signal: AbortSignal) => AsyncIterable<TableResult['rows'][number]>,
  onRow?: (row: TableResult['rows'][number]) => void,
) {
  await writeDownload(name, 'text/csv;charset=utf-8', signal, async write => {
    await write(delimited(['RowRef', ...headers], ';') + '\n');
    async function* pages() {
      let offset = 0,
        more = true;
      while (more) {
        signal.throwIfAborted();
        const page = await fetchPage({ ...q, offset, limit: 100 });
        yield* page.rows;
        offset += page.rows.length;
        more = page.more && page.rows.length > 0;
      }
    }
    let buffer = '';
    for await (const row of stream ? stream(q, signal) : pages()) {
      onRow?.(row);
      buffer += delimited([row.ref, ...row.cells.flatMap(value)], ';') + '\n';
      if (buffer.length >= 65536) {
        await write(buffer);
        buffer = '';
      }
    }
    if (buffer) await write(buffer);
  });
}

export async function writeDownload(
  name:string,type:string,signal:AbortSignal,
  produce:(write:(text:string)=>Promise<void>)=>Promise<void>,
){
  const target = await chooseSaveTarget(name, type);
  const writer = await target.open();
  const write = async (text: string) => {
    signal.throwIfAborted();
    const data = new TextEncoder().encode(text);
    for (let i = 0; i < data.length; i += fileChunkBytes)
      await writer.write(data.slice(i, i + fileChunkBytes));
  };
  try {
    await produce(write);
    signal.throwIfAborted();
    await writer.close();
  } catch (e) {
    await writer.abort().catch(() => {});
    throw e;
  }
}
