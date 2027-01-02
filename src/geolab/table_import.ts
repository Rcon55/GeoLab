import { parseNumber } from './table_query.ts';
import type { Decimal } from './table_query.ts';
import { ambiguousUnits, dictionary, writtenUnits } from './units/dictionary.ts';

export type Delimiter = ',' | ';' | '\t';
export type Table = { headers: string[]; rows: string[][] };
export const encodings = ['utf-8', 'windows-1251', 'windows-1252', 'utf-16le', 'utf-16be'] as const;
export type Encoding = (typeof encodings)[number];
export const delimiters: readonly Delimiter[] = [',', ';', '\t'];

export type ProblemCode =
  | 'encoding' | 'empty' | 'headers' | 'width' | 'quote' | 'after-quote' | 'unclosed' | 'columns' | 'rows' | 'single';
export type Problem = { code: ProblemCode; record?: number; delimiter?: Delimiter };

const messages: Record<ProblemCode, (record?: number) => string> = {
  encoding: () => 'The file cannot be read in this encoding.',
  empty: () => 'Expected a header and at least one data row.',
  headers: () => 'Column names must be unique and nonempty.',
  width: (record) => 'Data record ' + record + ' has a different number of columns. Check the separator.',
  quote: (record) => 'Unexpected quote at record ' + record,
  'after-quote': (record) => 'Unexpected text after closing quote at record ' + record,
  unclosed: () => 'Unclosed quoted field.',
  columns: () => 'Table exceeds 200 columns or 1 million cells.',
  rows: () => 'Table exceeds 50,000 data rows.',
  single: () => 'Only one column was found.',
};

export class TableImportError extends Error {
  readonly problem: Problem;
  readonly columns: number;
  constructor(code: ProblemCode, record?: number, columns = 0) {
    super(messages[code](record));
    this.problem = record === undefined ? { code } : { code, record };
    this.columns = columns;
  }
}

/**
 * Strict delimited text. The first record names the columns and fixes their number.
 * Quote errors count every record; `width` counts data records, as shown to the user.
 */
export function parseDelimited(input: string, delimiter: Delimiter, minimumColumns = 1): Table {
  if (!delimiters.includes(delimiter)) throw new Error('Invalid separator.');
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let headers: string[] | undefined;
  let row: string[] = [], field = '', state: 'plain' | 'quoted' | 'closed' = 'plain';
  let cells = 0;
  const fail = (code: ProblemCode, record?: number): never => {
    throw new TableImportError(code, record, (headers ?? row).length);
  };
  const current = () => rows.length + (headers ? 2 : 1);
  const pushField = () => {
    row.push(field);
    field = '';
    state = 'plain';
    if (row.length > 200 || ++cells > 1000000) fail('columns');
  };
  const pushRecord = () => {
    pushField();
    const record = row;
    row = [];
    if (record.length === 1 && record[0] === '') return;
    if (!headers) {
      headers = record.map((name) => name.trim());
      if (headers.length < minimumColumns) fail('single');
      if (headers.some((name) => !name) || new Set(headers).size !== headers.length) fail('headers');
      return;
    }
    if (record.length !== headers.length) fail('width', rows.length + 1);
    if (rows.length === 50000) fail('rows');
    rows.push(record);
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (state === 'quoted') {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else state = 'closed';
      } else field += ch;
    } else if (ch === delimiter) pushField();
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      pushRecord();
    } else if (state === 'closed') fail('after-quote', current());
    else if (ch === '"') {
      if (field !== '') fail('quote', current());
      state = 'quoted';
    } else field += ch;
  }
  if (state === 'quoted') fail('unclosed', current());
  if (row.length || field !== '' || state === 'closed') pushRecord();
  if (!headers || !rows.length) return fail('empty');
  return { headers, rows };
}

const unreadable = /[\x00-\x08\x0e-\x1f\x7f-\x9f]/;

export function decodeText(bytes: Uint8Array, choice?: Encoding): { encoding: Encoding | null; text: string; assumed: boolean } {
  const decode = (encoding: Encoding) => new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (choice) {
    try {
      return { encoding: choice, text: decode(choice), assumed: false };
    } catch {
      throw new TableImportError('encoding');
    }
  }
  for (const [encoding, first, second] of [['utf-16le', 0xff, 0xfe], ['utf-16be', 0xfe, 0xff]] as const) {
    if (bytes[0] === first && bytes[1] === second) return decodeText(bytes, encoding);
  }
  try {
    const text = decode('utf-8');
    return { encoding: unreadable.test(text) ? null : 'utf-8', text, assumed: false };
  } catch {
    const text = decode('windows-1251');
    const plausible = /[А-яЁё]/.test(text) && !unreadable.test(text);
    return { encoding: plausible ? 'windows-1251' : null, text, assumed: true };
  }
}

/** Uses only cells that are numbers under exactly one decimal sign. */
export function recognizeDecimal(table: Table): { decimal: Decimal | null; dot: string | null; comma: string | null } {
  let dot: string | null = null, comma: string | null = null, decisive = false;
  for (const row of table.rows) for (const raw of row) {
    if (!raw.includes('.') && !raw.includes(',')) continue;
    const withDot = parseNumber(raw, '.') !== null, withComma = parseNumber(raw, ',') !== null;
    if (withDot === withComma) continue;
    if (withDot) dot ??= raw.trim();
    else {
      comma ??= raw.trim();
      decisive ||= !/^[+-]?[1-9][0-9]{0,2},[0-9]{3}$/.test(raw.trim());
    }
  }
  const decimal = comma === null ? '.' : dot === null && decisive ? ',' : null;
  return { decimal, dot, comma };
}

export type FormatChoice = { encoding?: Encoding; delimiter?: Delimiter; decimal?: Decimal };
export type Reading = { delimiter: Delimiter; table: Table };
export type Recognition = {
  encoding: Encoding | null;
  assumed: boolean;
  /** What the user must choose before the table can be confirmed. */
  needs: 'encoding' | 'delimiter' | 'decimal' | null;
  readings: Reading[];
  problem: Problem | null;
  delimiter: Delimiter | null;
  table: Table | null;
  decimal: Decimal | null;
  dot: string | null;
  comma: string | null;
};

export function recognizeTable(bytes: Uint8Array, choice: FormatChoice = {}): Recognition {
  const result: Recognition = {
    encoding: null, assumed: false, needs: null, readings: [], problem: null,
    delimiter: null, table: null, decimal: null, dot: null, comma: null,
  };
  let text: string;
  try {
    const decoded = decodeText(bytes, choice.encoding);
    Object.assign(result, { encoding: decoded.encoding, assumed: decoded.assumed });
    if (!decoded.encoding) return { ...result, needs: 'encoding' };
    text = decoded.text;
  } catch (error) {
    if (!(error instanceof TableImportError)) throw error;
    return { ...result, encoding: choice.encoding ?? null, problem: error.problem };
  }

  const failures: { columns: number; problem: Problem }[] = [];
  for (const delimiter of choice.delimiter ? [choice.delimiter] : delimiters) {
    try {
      result.readings.push({ delimiter, table: parseDelimited(text, delimiter, choice.delimiter ? 1 : 2) });
    } catch (error) {
      if (!(error instanceof TableImportError)) throw error;
      failures.push({ columns: error.columns, problem: { ...error.problem, delimiter } });
    }
  }
  if (!result.readings.length) {
    // The most useful failure is the reading that found the most columns.
    const best = failures.reduce((a, b) => (b.columns > a.columns ? b : a));
    if (choice.delimiter || best.columns !== 1) return { ...result, problem: best.problem };
    return { ...result, needs: 'delimiter', problem: { code: 'single' } };
  }
  if (result.readings.length > 1) return { ...result, needs: 'delimiter' };
  const [{ delimiter, table }] = result.readings;
  const found = recognizeDecimal(table);
  const decimal = choice.decimal ?? found.decimal;
  return { ...result, ...found, delimiter, table, decimal, needs: decimal ? null : 'decimal' };
}

const spellings = new Set([...Object.keys(dictionary).flatMap((quantity) => writtenUnits(quantity).flatMap(([, list]) => list)), ...ambiguousUnits]);
const suffixes = [...spellings].sort((a, b) => b.length - a.length);

/** Names of columns are compared without case, punctuation and the difference between е and ё. */
export const normalizeName = (name: string) =>
  name.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The name and the recognized spelling of a unit. A spelling alone does not say which quantity it fits. */
export function splitHeader(header: string, /** Spellings of own units. */ known: (spelling: string) => boolean = () => false): [name: string, unit: string | null] {
  const text = header.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const written = /^(.+?) ?[([] ?([^()[\]]+?) ?[)\]]$/.exec(text) ?? /^(.+), ?([^,]+)$/.exec(text);
  if (written) return spellings.has(written[2]) || known(written[2]) ? [written[1], written[2]] : [text, null];
  for (const unit of suffixes) {
    const name = text.slice(0, -unit.length);
    if (text.endsWith(unit) && /[^ _-].*[ _-]$/.test(name)) return [name, unit];
  }
  return [text, null];
}

/**
 * Exact dictionary match. A short symbol counts only together with a compatible unit.
 * The unit stays empty unless the header states one that fits the quantity.
 */
export function suggestQuantity(header: string): { quantity: string; unit: string } | null {
  const [written, spelling] = splitHeader(header);
  const name = normalizeName(written);
  for (const [quantity, entry] of Object.entries(dictionary)) {
    const unit = spelling === null ? undefined
      : writtenUnits(quantity).find(([, list]) => list.includes(spelling))?.[0];
    if (entry.headers?.includes(name) || (unit && entry.symbols?.includes(name)))
      return { quantity, unit: unit ?? '' };
  }
  return null;
}
