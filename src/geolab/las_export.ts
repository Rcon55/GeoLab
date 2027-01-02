import type {LogCurve, LogSet} from './well_logs.ts';

/**
 * Writes depth curves of one well as an unwrapped LAS 2.0 file.
 * `las_export.py` is the reference; both run on `tests/fixtures/las_export.json`.
 * The writer never resamples. Names that LAS cannot hold are changed and can be listed beforehand.
 */
export type LasLogs = Pick<LogSet, 'well' | 'depthName' | 'depthKind' | 'depthsM'> & {
  curves: readonly Pick<LogCurve, 'name' | 'unit' | 'description' | 'values'>[];
};
export type DepthUnit = 'm' | 'ft';

const foot = 0.3048;
const depthNames = ['DEPT', 'DEPTH'];
const depthKinds = {unknown: 'Depth, kind not stated', measured: 'Measured depth', vertical: 'True vertical depth'};
// The first one that no sample equals marks a missing sample.
const nulls = [-999.25, -9999, -99999, -999999, -9999999];
const chunkLength = 1 << 18;

const round = (value: number, digits: number) => Number(value.toPrecision(digits));
const clean = (text: string) => text.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/^ +| +$/g, '');
const cleanUnit = (text: string) => text.replace(/[\s:]+/g, '');

/** Twelve digits hide the noise of the conversion from feet and are finer than a micrometre. */
export const depthIn = (depthM: number, unit: DepthUnit) => round(depthM / (unit === 'm' ? 1 : foot), 12);

/**
 * Names of the depth column and of the curves as the file will hold them.
 * LAS allows no spaces, dots or colons in a name, and many programs keep only one of equal names.
 */
export function lasNames(depthName: string, names: readonly string[]): string[] {
  const used = new Set<string>();
  const depth = depthNames.includes(depthName.toUpperCase()) ? depthName : 'DEPT';
  return [depth, ...names].map((name) => {
    const own = name.trim().replace(/[\s.:\x00-\x1f\x7f]+/g, '_').replace(/^[~#]/, '_') || 'CURVE';
    let unique = own;
    for (let number = 2; used.has(unique.toUpperCase()); number++) unique = own + '_' + number;
    used.add(unique.toUpperCase());
    return unique;
  });
}

/** Shortest step that gives every depth to the precision it is written with, or 0. */
function stepOf(depths: Float64Array) {
  if (depths.length < 2) return 0;
  const mean = (depths[depths.length - 1] - depths[0]) / (depths.length - 1);
  const decimals = depths.reduce((most, depth) => Math.max(most, String(depth).split('.')[1]?.length ?? 0), 0);
  // Depths rounded more coarsely than a hundredth of the step are not an even grid.
  const allowed = Math.min(Math.abs(mean) / 100, Math.max(0.5 * 10 ** -decimals, Math.abs(mean) * 1e-6)) * (1 + 1e-6);
  for (let digits = 1; digits <= 12; digits++) {
    const step = round(mean, digits);
    if (depths.every((depth, i) => Math.abs(depth - depths[0] - i * step) <= allowed)) return step;
  }
  return 0;
}

/** Parts of the file in order. Joined they are the whole text. `notes` go to the section for free text. */
export function* writeLas(logs: LasLogs, depthUnit: DepthUnit = 'm', notes: readonly string[] = []): Generator<string> {
  const columns = logs.curves.map(({values}) => values);
  if (!logs.depthsM.length || !columns.length) throw new Error('A LAS file needs a depth and at least one curve.');
  if (columns.some((column) => column.length !== logs.depthsM.length)) throw new Error('A LAS curve needs one value at every depth.');
  if (columns.some((column) => column.includes(Infinity) || column.includes(-Infinity))) throw new Error('A LAS file cannot hold an infinite value.');
  const depths = logs.depthsM.map((depth) => depthIn(depth, depthUnit));
  const missing = nulls.find((value) => !depths.includes(value) && !columns.some((column) => column.includes(value)));
  if (missing === undefined) throw new Error('Every usual NULL value occurs among the samples.');
  const unit = depthUnit === 'm' ? 'M' : 'FT';
  const names = lasNames(logs.depthName, logs.curves.map(({name}) => name));
  const told = notes.map((note) => ' ' + clean(note).replace(/^[~# ]+/, ''));
  let text = [
    '~Version information',
    ' VERS. 2.0 : CWLS log ASCII standard, version 2.0',
    ' WRAP. NO : One line per depth step',
    '~Well information',
    ` STRT.${unit} ${depths[0]} : First depth`,
    ` STOP.${unit} ${depths[depths.length - 1]} : Last depth`,
    ` STEP.${unit} ${stepOf(depths)} : Step, 0 when it varies`,
    ` NULL. ${missing} : Missing value`,
    ' COMP. : Company',
    ` WELL. ${clean(logs.well)} : Well`,
    ' FLD. : Field',
    ' LOC. : Location',
    ' PROV. : Province',
    ' SRVC. : Service company',
    ' DATE. : Log date',
    ' UWI. : Unique well identifier',
    '~Curve information',
    ` ${names[0]}.${unit} : ${depthKinds[logs.depthKind]}`,
    ...logs.curves.map((curve, i) => ` ${names[i + 1]}.${cleanUnit(curve.unit)} : ${clean(curve.description)}`.replace(/ +$/, '')),
    ...(told.length ? ['~Other information', ...told] : []),
    '~A ' + names.join(' '),
    '',
  ].join('\r\n');
  const gap = String(missing);
  for (let row = 0; row < depths.length; row++) {
    text += depths[row];
    for (const column of columns) text += ' ' + (Number.isNaN(column[row]) ? gap : column[row]);
    text += '\r\n';
    if (text.length >= chunkLength) {
      yield text;
      text = '';
    }
  }
  if (text) yield text;
}
