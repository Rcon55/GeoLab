import type { LogCurve, LogSet } from './well_logs.ts';

/**
 * NMR relaxation spectra assembled from ordinary columns of one log file.
 * `log_spectra.py` is the reference; both run on `tests/fixtures/log_spectra.json`.
 * A spectrum points to its columns and keeps no copy of the samples. Nothing here decides for a
 * person whether columns are cumulative or which relaxation times they cover.
 */
export type SpectrumKind = 'cumulative' | 'separate';
export type LogSpectrum = {
  name: string;
  /** Positions of the curves, from the shortest relaxation time to the longest. */
  positions: number[];
  kind: SpectrumKind;
  /** Unit of the amplitudes, as written in the file. */
  unit: string;
  /** One more boundary than there are bins, ms. Only the first may be null. Null when they are not known. */
  edgesMs: (number | null)[] | null;
  /** Position of the porosity curve the columns were compared with. */
  porosity: number | null;
};

const messages = {
  columns: 'A spectrum needs at least two different columns of the file.',
  units: 'The columns have different units.',
  decreasing: 'Cumulative columns decrease at a depth.',
  'edge-count': 'The number of boundaries does not match the number of columns.',
  'edge-value': 'Boundaries are positive numbers.',
  'edge-order': 'Boundaries increase from the shortest time to the longest.',
};
export type SpectrumProblem = keyof typeof messages;

export class SpectrumError extends Error {
  readonly code: SpectrumProblem;
  readonly depthM?: number;
  constructor(code: SpectrumProblem, depthM?: number) {
    super(messages[code]);
    this.code = code;
    this.depthM = depthM;
  }
}

function columnsOf(logs: LogSet, positions: readonly number[]): LogCurve[] {
  const curves = positions.map((position) => logs.curves.find((curve) => curve.position === position));
  if (positions.length < 2 || new Set(positions).size !== positions.length || curves.includes(undefined)) {
    throw new SpectrumError('columns');
  }
  return curves as LogCurve[];
}

/** Columns whose names differ only by consecutive final numbers and whose units agree. */
export function suggestSpectra(logs: LogSet): { name: string; positions: number[] }[] {
  const groups = new Map<string, { number: number; curve: LogCurve }[]>();
  for (const curve of logs.curves) {
    const found = /^(.*[^0-9])([0-9]{1,4})$/.exec(curve.name);
    if (!found) continue;
    const group = groups.get(found[1]) ?? [];
    group.push({ number: Number(found[2]), curve });
    groups.set(found[1], group);
  }
  return [...groups].flatMap(([name, group]) => {
    group.sort((a, b) => a.number - b.number);
    const suits = group.length > 2 && group.every(({ number, curve }, i) =>
      number === group[0].number + i && curve.unit === group[0].curve.unit);
    return suits ? [{ name, positions: group.map(({ curve }) => curve.position) }] : [];
  });
}

/** The first depth in the file where a column is less than the one before it. Null when there is none. */
export function firstDecrease(logs: LogSet, positions: readonly number[]): number | null {
  const columns = columnsOf(logs, positions);
  for (let row = 0; row < logs.depthsM.length; row++) {
    for (let i = 1; i < columns.length; i++) {
      if (columns[i].values[row] < columns[i - 1].values[row]) return logs.depthsM[row];
    }
  }
  return null;
}

export type Difference = { median: number; max: number };
/** Absolute differences from a porosity curve, over depths where every column and the curve have values. */
export function comparePorosity(logs: LogSet, positions: readonly number[], porosity: number):
  { depths: number; last: Difference | null; sum: Difference | null } {
  const columns = columnsOf(logs, positions), curve = logs.curves.find((item) => item.position === porosity);
  if (!curve) throw new SpectrumError('columns');
  if ([...columns, curve].some(({ unit }) => unit.toLowerCase() !== curve.unit.toLowerCase())) throw new SpectrumError('units');
  const last: number[] = [], sum: number[] = [];
  for (let row = 0; row < logs.depthsM.length; row++) {
    const total = columns.reduce((result, { values }) => result + values[row], 0), expected = curve.values[row];
    if (Number.isNaN(total + expected)) continue;
    last.push(Math.abs(columns[columns.length - 1].values[row] - expected));
    sum.push(Math.abs(total - expected));
  }
  const summary = (values: number[]): Difference | null => {
    if (!values.length) return null;
    const sorted = Float64Array.from(values).sort(), middle = sorted.length >> 1;
    return { median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2, max: sorted[sorted.length - 1] };
  };
  return { depths: last.length, last: summary(last), sum: summary(sum) };
}

export function checkEdges(edges: readonly (number | null)[], bins: number): void {
  if (edges.length !== bins + 1) throw new SpectrumError('edge-count');
  edges.forEach((edge, i) => {
    if (edge === null ? i > 0 : !(Number.isFinite(edge) && edge > 0)) throw new SpectrumError('edge-value');
  });
  for (let i = 1; i < edges.length; i++) {
    if (edges[i - 1] !== null && edges[i]! <= edges[i - 1]!) throw new SpectrumError('edge-order');
  }
}

/** Checks what a person has chosen. The kind and the boundaries are never filled in. */
export function buildSpectrum(logs: LogSet, { name, positions, kind, edgesMs, porosity }: Omit<LogSpectrum, 'unit'>): LogSpectrum {
  const columns = columnsOf(logs, positions), unit = columns[0].unit;
  if (columns.some((column) => column.unit !== unit)) throw new SpectrumError('units');
  if (porosity !== null && !logs.curves.some((curve) => curve.position === porosity)) throw new SpectrumError('columns');
  if (edgesMs) checkEdges(edgesMs, positions.length);
  if (kind === 'cumulative') {
    const depth = firstDecrease(logs, positions);
    if (depth !== null) throw new SpectrumError('decreasing', depth);
  }
  return { name, positions: [...positions], kind, unit, edgesMs: edgesMs && [...edgesMs], porosity };
}

/**
 * Reads amplitudes of one depth at a time into `target`. The function it returns answers false when
 * a column has no value there, because the other bins would then look complete.
 */
export function spectrumReader(logs: LogSet, spectrum: LogSpectrum) {
  const columns = columnsOf(logs, spectrum.positions).map(({ values }) => values);
  const cumulative = spectrum.kind === 'cumulative', count = columns.length;
  return (row: number, target: Float64Array): boolean => {
    let previous = 0;
    for (let i = 0; i < count; i++) {
      const value = columns[i][row];
      if (value !== value) return false;
      target[i] = cumulative ? value - previous : value;
      previous = value;
    }
    return true;
  };
}

/** Widths of the bins in decades. NaN for an open bin and when boundaries are not known. */
export const binDecades = ({ edgesMs, positions }: LogSpectrum): number[] => positions.map((_, i) =>
  edgesMs && edgesMs[i] !== null ? Math.log10(edgesMs[i + 1]! / edgesMs[i]!) : NaN);
