import v1 from './well-logs-v1.json' with { type: 'json' };
import { decodeText } from './table_import.ts';
import type { Encoding } from './table_import.ts';

/**
 * Well logs: one file of depth curves for one well, read from LAS 1.2 or 2.0.
 * `well_logs.py` is the reference; both run on `tests/fixtures/well_logs.json`.
 * Names, units and descriptions stay as written. The reader never sorts, resamples or guesses.
 */
export const maxBytes = v1.limits.bytes;
export const maxSamples = v1.limits.samples;

const messages = {
  size: 'The file is larger than the supported limit.',
  encoding: 'The file cannot be read in this encoding.',
  version: 'Only LAS 1.2 and 2.0 are supported.',
  wrap: 'The header does not say whether lines are wrapped.',
  null: 'The header has no valid NULL value.',
  curves: 'The header needs a depth column and at least one curve.',
  data: 'The file has no data section.',
  section: 'Another section follows the data.',
  header: 'The header line cannot be read.',
  'depth-unit': 'The depth unit is not metres or feet.',
  number: 'A data value is not a number.',
  width: 'The number of values differs from the number of curves.',
  incomplete: 'The data end inside a record.',
  empty: 'The data section is empty.',
  'depth-missing': 'A depth is missing.',
  'depth-repeats': 'A depth is repeated.',
  'depth-turns': 'Depth changes direction inside the file.',
};
export type LasProblem = keyof typeof messages;

/** The file cannot be read without guessing. `line` counts file lines from one. */
export class LasError extends Error {
  readonly code: LasProblem;
  readonly line?: number;
  constructor(code: LasProblem, line?: number) {
    super(messages[code]);
    this.code = code;
    this.line = line;
  }
}

/** Samples follow `LogSet.depthsM`. A missing sample is NaN; the reader accepts no other NaN. */
export type LogCurve = {
  position: number;
  name: string;
  unit: string;
  description: string;
  values: Float64Array;
  /** Values per depth. Spectra and borehole images will use more than one. */
  shape: number[];
  /** LAS does not mark which curves are interpreted. */
  origin: 'unknown' | 'measured' | 'derived';
};
export type LogSet = {
  version: string;
  well: string;
  depthName: string;
  depthUnit: string;
  /** LAS rarely states whether depth is measured or vertical. */
  depthKind: 'unknown' | 'measured' | 'vertical';
  depthsM: Float64Array;
  direction: 'down' | 'up';
  curves: LogCurve[];
};

const numberPattern = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
const trim = (text: string) => text.replace(/^[ \t]+|[ \t]+$/g, '');
const parse = (text: string) => {
  const value = numberPattern.test(text) ? Number(text) : NaN;
  return Number.isFinite(value) ? value : null;
};

/** Splits `NAME.UNIT  value : description`. API codes hold no colon, other values may. */
function entry(line: string, section: string) {
  const dot = line.indexOf('.');
  if (dot < 0 || !trim(line.slice(0, dot))) return null;
  const unit = /^[^ \t:]*/.exec(line.slice(dot + 1))![0];
  const rest = line.slice(dot + 1 + unit.length);
  const colon = section === 'C' ? rest.indexOf(':') : rest.lastIndexOf(':');
  return {
    name: trim(line.slice(0, dot)),
    unit,
    value: trim(colon < 0 ? rest : rest.slice(0, colon)),
    description: colon < 0 ? '' : trim(rest.slice(colon + 1)),
  };
}

/** Grows by doubling, so a file does not have to declare its number of rows. */
class Column {
  private data = new Float64Array(1024);
  private length = 0;
  push(value: number) {
    if (this.length === this.data.length) {
      const next = new Float64Array(this.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = value;
  }
  finish() {
    return this.data.slice(0, this.length);
  }
}

export function parseLas(text: string): LogSet {
  const lines = (text.endsWith('\x1a') ? text.slice(0, -1) : text).split(/\r\n|\r|\n/);
  const names: { name: string; unit: string; description: string }[] = [];
  let section = '', version = '', well = '';
  let wrapped: boolean | null = null, nullValue: number | null = null, start: number | null = null;
  for (let index = 0; index < lines.length; index++) {
    const line = trim(lines[index]);
    if (line.startsWith('~')) {
      section = line.slice(1, 2).toUpperCase();
      if (section === 'A') {
        start = index + 1;
        break;
      }
      continue;
    }
    if (!['V', 'W', 'C'].includes(section) || !line || line.startsWith('#')) continue;
    const found = entry(line, section);
    if (!found) throw new LasError('header', index + 1);
    const key = found.name.toUpperCase();
    if (section === 'C') names.push(found);
    else if (section === 'V' && key === 'VERS') {
      const parsed = parse(found.value);
      version = parsed === 1.2 ? '1.2' : parsed === 2 ? '2.0' : '';
      if (!version) throw new LasError('version', index + 1);
    } else if (section === 'V' && key === 'WRAP') {
      const mode = found.value.toUpperCase();
      wrapped = mode === 'YES' ? true : mode === 'NO' ? false : null;
    } else if (section === 'W' && key === 'NULL') nullValue = parse(found.value);
    // LAS 1.2 writes the label first and the text after the colon.
    else if (section === 'W' && key === 'WELL') well = version === '1.2' ? found.description : found.value;
  }
  if (!version) throw new LasError('version');
  if (start === null) throw new LasError('data');
  if (wrapped === null) throw new LasError('wrap');
  if (nullValue === null) throw new LasError('null');
  if (names.length < 2) throw new LasError('curves');
  const factor = (v1.depthUnits as Record<string, number>)[names[0].unit.toLowerCase()];
  if (factor === undefined) throw new LasError('depth-unit');

  const width = names.length;
  const columns = names.map(() => new Column());
  let record: number[] = [], previous: number | null = null, sign = 0, samples = 0;
  for (let index = start; index < lines.length; index++) {
    const line = trim(lines[index]);
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('~')) throw new LasError('section', index + 1);
    for (const item of line.split(/[ \t]+/)) {
      const value = parse(item);
      if (value === null) throw new LasError('number', index + 1);
      record.push(value);
    }
    if (record.length > width || (!wrapped && record.length < width)) throw new LasError('width', index + 1);
    if (record.length < width) continue;
    samples += width;
    if (samples > maxSamples) throw new LasError('size');
    const depth = record[0];
    if (depth === nullValue) throw new LasError('depth-missing', index + 1);
    if (previous !== null) {
      const step = Math.sign(depth - previous);
      if (!step) throw new LasError('depth-repeats', index + 1);
      if (sign && step !== sign) throw new LasError('depth-turns', index + 1);
      sign = step;
    }
    previous = depth;
    columns[0].push(depth * factor);
    for (let i = 1; i < width; i++) columns[i].push(record[i] === nullValue ? NaN : record[i]);
    record = [];
  }
  if (record.length) throw new LasError('incomplete');
  if (previous === null) throw new LasError('empty');
  return {
    version, well, depthName: names[0].name, depthUnit: names[0].unit, depthKind: 'unknown',
    depthsM: columns[0].finish(), direction: sign < 0 ? 'up' : 'down',
    curves: names.slice(1).map((name, i) => ({
      position: i + 1, name: name.name, unit: name.unit, description: name.description,
      values: columns[i + 1].finish(), shape: [1], origin: 'unknown',
    })),
  };
}

/** Reads file bytes. Pass an encoding when the labels cannot be recognized. */
export function readLas(bytes: Uint8Array, encoding?: Encoding): LogSet {
  if (bytes.length > maxBytes) throw new LasError('size');
  let decoded;
  try {
    decoded = decodeText(bytes[bytes.length - 1] === 0x1a ? bytes.subarray(0, -1) : bytes, encoding);
  } catch {
    throw new LasError('encoding');
  }
  if (!decoded.encoding) throw new LasError('encoding');
  return parseLas(decoded.text);
}

type Quantity = {
  /** Interface text and the units a person can choose for display, with factors to the canonical unit. */
  label: string; display: Record<string, number>;
  names: string[]; units: Record<string, number>;
};
export const logQuantities = v1.quantities as unknown as Readonly<Record<string, Quantity>>;
const unitKey = (unit: string) => unit.toLowerCase().replace(/[µμ]/g, 'u');

/** Factor to the canonical unit named by the quantity, or undefined for an unknown unit. */
export const logUnitFactor = (quantity: string, unit: string): number | undefined =>
  logQuantities[quantity].units[unitKey(unit)];

/** Suggests a quantity only when both the exact name and the unit agree. A person confirms. */
export const suggestLogQuantity = (name: string, unit: string): string | null =>
  Object.keys(logQuantities).find((key) =>
    logQuantities[key].names.includes(name.toLowerCase()) && unitKey(unit) in logQuantities[key].units) ?? null;
