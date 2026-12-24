import type { TableQuery, TableResult } from '../../../../src/geolab/table_query';
export const delimited = (values: readonly string[], separator: string) =>
  values
    .map((v) =>
      v.includes(separator) || /[\r\n"]/.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v,
    )
    .join(separator);
export function downloadText(name: string, value: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const picker = (
    window as Window & {
      showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;
  const handle = picker ? await picker.call(window,{ suggestedName: name }) : undefined,
    writer = handle ? await handle.createWritable() : undefined;
  let bytes = 0;
  const parts: string[] = [];
  const write = async (text: string) => {
    signal.throwIfAborted();
    const data = new TextEncoder().encode(text);
    bytes += data.length;
    if (writer) {
      for (let i = 0; i < data.length; i += 8 * 1024 * 1024)
        await writer.write(data.slice(i, i + 8 * 1024 * 1024));
    } else {
      if (bytes > 16 * 1024 * 1024)
        throw new Error('Large export requires a supported file picker.');
      parts.push(text);
    }
  };
  try {
    await produce(write);
    if (writer) {
      signal.throwIfAborted();
      await writer.close();
    } else downloadText(name, parts.join(''), type);
  } catch (e) {
    await writer?.abort().catch(() => {});
    throw e;
  }
}
