import type { TableQuery, TableResult } from '../../../../src/geolab/table_query';
import type { Decimal } from '../../../../src/geolab/table_query';
import { csvCell, csvRow, csvStart } from './csvFormat.ts';
import type { CsvFormat } from './csvFormat.ts';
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
type Row = TableResult['rows'][number];
type Stream = (query: TableQuery, signal: AbortSignal) => AsyncIterable<Row>;
async function* pagesOf(q: TableQuery, fetchPage: (q: TableQuery) => Promise<TableResult>, signal: AbortSignal) {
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
/** One column for a field, as people exchange tables. Identities and statuses stay out. */
export async function exportPlainTable(
  name: string,
  q: TableQuery,
  headers: string[],
  fetchPage: (q: TableQuery) => Promise<TableResult>,
  value: (cell: Row['cells'][number]) => { text: string; decimal: Decimal },
  { delimiter, decimal }: CsvFormat,
  signal: AbortSignal,
  stream?: Stream,
) {
  await writeDownload(name, 'text/csv;charset=utf-8', signal, async write => {
    let buffer = csvStart + csvRow(headers, delimiter);
    for await (const row of stream ? stream(q, signal) : pagesOf(q, fetchPage, signal)) {
      buffer += csvRow(row.cells.map(cell => { const own = value(cell); return csvCell(own.text, own.decimal, decimal); }), delimiter);
      if (buffer.length >= 65536) {
        await write(buffer);
        buffer = '';
      }
    }
    if (buffer) await write(buffer);
  });
}
export async function exportTable(
  name: string,
  q: TableQuery,
  headers: string[],
  fetchPage: (q: TableQuery) => Promise<TableResult>,
  value: (cell: TableResult['rows'][number]['cells'][number]) => string[],
  signal: AbortSignal,
  stream?: Stream,
  onRow?: (row: TableResult['rows'][number]) => void,
) {
  await writeDownload(name, 'text/csv;charset=utf-8', signal, async write => {
    await write(delimited(['RowRef', ...headers], ';') + '\n');
    let buffer = '';
    for await (const row of stream ? stream(q, signal) : pagesOf(q, fetchPage, signal)) {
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
