import manifest from './v2.json' with {type: 'json'};
import {readProjectIdentifier, readProjectInteger, readProjectRecord, readProjectString, v1UnitFactor} from './source.ts';
import {logUnitRule, readOwnUnit, unitRule} from '../units/dictionary.ts';
import type {PublicProjectSource} from './source.ts';

/** Version 2 holds a whole session: several sources with their corrections, and the objects of Studio. */
export const projectV2 = manifest;
/** Version 3 has the same tables. It names quantities and units that readers of version 2 do not know. */
export const projectV3 = manifest.extendedVersion;

export type SessionField = {name: string; quantity: string | null; unit: string | null};
export type SessionOperation = {id: string; parent: string; author: string; reason: string; time: string; reset: boolean};
export type SessionTable = {
  kind: 'local'; id: string; name: string; decimal: '.' | ','; columns: SessionField[];
  checksum: string | null; parsing: Record<string, string | number>;
  /** Absent when the table was never corrected. */
  history: {current: string; redo: string[]; operations: SessionOperation[]} | null;
};
export type SessionRelease = PublicProjectSource & {id: string; name: string};
export type SessionCurve = {
  position: number; name: string; unit: string; description: string; shape: number[];
  origin: 'unknown' | 'measured' | 'derived'; quantity: string | null;
};
export type SessionLog = {
  kind: 'log'; id: string; name: string; fileName: string; checksum: string; version: string; well: string;
  depthName: string; depthUnit: string; depthKind: 'unknown' | 'measured' | 'vertical'; direction: 'down' | 'up';
  curves: SessionCurve[];
  /** Built by the person from curves of this log. Checked by the reader of spectra. */
  spectra: Record<string, unknown>[];
};
export type SessionSource = SessionTable | SessionRelease | SessionLog;

const invalid = (): never => {throw new Error('Invalid GeoLab project source.');};
const list = (value: unknown, max: number): unknown[] => Array.isArray(value) && value.length <= max ? value : invalid();
const nullable = (value: unknown, max: number) => value === null ? null : readProjectString(value, max);
const oneOf = <T extends string>(value: unknown, options: readonly T[]): T => options.find(option => option === value) ?? invalid();

function readHistory(value: unknown): SessionTable['history'] {
  if (value === null) return null;
  const item = readProjectRecord(value), known = new Set(['original']);
  const operations = list(item.operations, manifest.maxObjects).map((value): SessionOperation => {
    const operation = readProjectRecord(value), id = readProjectIdentifier(operation.id), parent = readProjectIdentifier(operation.parent);
    // An operation follows the one it changes, so a chain always ends at the original values.
    if (known.has(id) || !known.has(parent)) invalid();
    known.add(id);
    if (typeof operation.reset !== 'boolean') invalid();
    return {id, parent, author: readProjectString(operation.author), reason: readProjectString(operation.reason, 65536),
      time: readProjectString(operation.time, 64), reset: operation.reset as boolean};
  });
  const current = readProjectIdentifier(item.current), redo = list(item.redo, manifest.maxObjects).map(readProjectIdentifier);
  if (!known.has(current) || redo.some(id => !known.has(id) || id === 'original')) invalid();
  return {current, redo, operations};
}

export function readSessionSource(value: unknown): SessionSource {
  const item = readProjectRecord(value), id = readProjectString(item.id, 1024), name = readProjectString(item.name);
  if (!id.trim()) invalid();
  if (item.kind === 'public') {
    return {kind: 'public', id, name, datasetId: readProjectIdentifier(item.datasetId), version: readProjectIdentifier(item.version)};
  }
  if (item.kind === 'local') {
    const columns = list(item.columns, manifest.maxColumns).map((value): SessionField => {
      const field = readProjectRecord(value), quantity = nullable(field.quantity, 256), unit = nullable(field.unit, 80);
      if ((quantity === null) !== (unit === null)) invalid();
      if (quantity !== null && unitRule(quantity, unit!) === undefined) throw new Error('Unknown analytical field unit.');
      return {name: readProjectString(field.name), quantity, unit};
    });
    const parsing = Object.fromEntries(Object.entries(readProjectRecord(item.parsing)).map(([key, value]) =>
      [readProjectString(key, 80), typeof value === 'number' ? value : readProjectString(value)]));
    if (!columns.length) invalid();
    return {kind: 'local', id, name, decimal: oneOf(item.decimal, ['.', ',']), columns, checksum: nullable(item.checksum, 256), parsing,
      history: readHistory(item.history)};
  }
  if (item.kind !== 'log') invalid();
  const positions = new Set<number>();
  const curves = list(item.curves, manifest.maxObjects).map((value): SessionCurve => {
    const curve = readProjectRecord(value), position = readProjectInteger(curve.position, 0, 1_000_000);
    if (positions.has(position)) invalid();
    positions.add(position);
    const unit = readProjectString(curve.unit), quantity = nullable(curve.quantity, 256);
    if (quantity !== null && logUnitRule(quantity, unit) === undefined) throw new Error('Unknown unit of a curve.');
    return {position, name: readProjectString(curve.name), unit, description: readProjectString(curve.description, 65536),
      shape: list(curve.shape, 8).map(size => readProjectInteger(size, 1, 1_000_000)),
      origin: oneOf(curve.origin, ['unknown', 'measured', 'derived']), quantity};
  });
  return {kind: 'log', id, name, fileName: readProjectString(item.fileName), checksum: readProjectString(item.checksum), version: readProjectString(item.version),
    well: readProjectString(item.well), depthName: readProjectString(item.depthName), depthUnit: readProjectString(item.depthUnit),
    depthKind: oneOf(item.depthKind, ['unknown', 'measured', 'vertical']), direction: oneOf(item.direction, ['down', 'up']), curves,
    spectra: list(item.spectra, manifest.maxObjects).map(readProjectRecord)};
}

/** Own units of charts and tables, and an own display system of the workspace. Readers of version 2 would show other values. */
const ownUnits = (value: unknown): boolean => typeof value === 'string' ? readOwnUnit(value) !== undefined
  : typeof value === 'object' && value !== null && Object.values(value).some(ownUnits);
/** The earliest version whose readers understand every declared quantity and unit. */
export function sessionVersion(sources: readonly SessionSource[], workspace = '{}', objects: readonly {kind?: string; body: string}[] = []): number {
  const { units } = JSON.parse(workspace) as { units?: unknown };
  if (typeof units === 'object' || objects.some(({ body }) => body.includes(' = ') && ownUnits(JSON.parse(body)))) return projectV3;
  // A reader of version 2 would show a nested horizon beside its parent.
  if (objects.some(({ kind, body }) => kind === 'horizons' && (JSON.parse(body) as { items: { parent?: unknown }[] }).items.some(({ parent }) => parent !== undefined))) return projectV3;
  const curveUnits: Record<string, string[]> = manifest.curveUnits;
  const former = sources.every(source => source.kind === 'public' ||
    (source.kind === 'local' ? source.columns.every(({quantity, unit}) => quantity === null || v1UnitFactor(quantity, unit!) !== undefined)
      : source.curves.every(({quantity, unit}) => quantity === null || curveUnits[quantity]?.includes(unit.toLowerCase().replace(/[µμ]/g, 'u')))));
  return former ? manifest.version : projectV3;
}
