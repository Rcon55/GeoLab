import manifest from './v1.json' with {type:'json'};
import units from '../units/units-v1.json' with {type:'json'};

export const projectV1 = manifest;
export type FieldMapping = {quantity: string; inputUnit: string; analysisUnit: string; conversion?: 'geolab-units-v1'};
export type Field = {name: string; reportedUnit: string | null; mapping: FieldMapping | null};
export type ObservationMapping = Record<'experiment' | 'series' | 'method' | 'branch' | 'step' | 'conditions' | 'replicate', number>;
export const observationFields = manifest.observationFields as (keyof ObservationMapping)[];
export type LocalProjectSource = {
  kind: 'local'; id: string; name: string; decimal: '.' | ','; columns: Field[]; observations: boolean;
  observationMapping?: ObservationMapping;
};
export type PublicProjectSource = {kind: 'public'; datasetId: string; version: string};
export type ProjectSource = LocalProjectSource | PublicProjectSource;

/** The units of version 1 projects. They stay as they were; `units/dictionary.ts` holds the current ones. */
export function v1UnitEntries(quantity: string): [string, number][] {
  const catalog = units.quantities as Record<string, Record<string, number>>;
  return Object.hasOwn(catalog, quantity) ? Object.entries(catalog[quantity]) : [];
}

export function v1UnitFactor(quantity: string, unit: string) {
  const aliases = units.aliases as Record<string, string>;
  const key = Object.hasOwn(aliases, unit) ? aliases[unit] : unit;
  return v1UnitEntries(quantity).find(([name]) => name === key)?.[1];
}

export function readProjectRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Studio project metadata.');
  return value as Record<string, unknown>;
}

export function readProjectString(value: unknown, max = 1024): string {
  if (typeof value !== 'string' || value.length > max) throw new Error('Invalid Studio project metadata.');
  return value;
}

export function readProjectIdentifier(value: unknown): string {
  const id = readProjectString(value, 256);
  if (!id.trim()) throw new Error('Invalid Studio project reference.');
  return id;
}

export function readProjectInteger(value: unknown, lower: number, upper: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < lower || value > upper) {
    throw new Error('Invalid Studio project settings.');
  }
  return value;
}

export function readMapping(value: unknown): FieldMapping | null {
  if (value === null) return null;
  const item = readProjectRecord(value);
  const quantity = readProjectIdentifier(item.quantity);
  const inputUnit = readProjectString(item.inputUnit, 80);
  const analysisUnit = readProjectString(item.analysisUnit, 80);
  if (item.conversion !== undefined && item.conversion !== units.conversion) {
    throw new Error('Unsupported analytical conversion.');
  }
  if (v1UnitFactor(quantity, inputUnit) === undefined || v1UnitFactor(quantity, analysisUnit) === undefined) {
    throw new Error('Unknown analytical field unit.');
  }
  return {quantity, inputUnit, analysisUnit, conversion: 'geolab-units-v1'};
}

export function canonicalMapping(quantity: string, inputUnit: string) {
  return readMapping({quantity, inputUnit, analysisUnit: v1UnitEntries(quantity)[0]?.[0] ?? ''});
}

export function readSource(value: unknown): ProjectSource {
  const item = readProjectRecord(value);
  if (item.kind === 'public') {
    return {kind: 'public', datasetId: readProjectIdentifier(item.datasetId), version: readProjectIdentifier(item.version)};
  }
  if (item.kind !== 'local' || (item.decimal !== '.' && item.decimal !== ',') ||
      !Array.isArray(item.columns) || !item.columns.length || item.columns.length > manifest.maxColumns ||
      typeof item.observations !== 'boolean') throw new Error('Invalid Studio project source.');
  const columns = item.columns.map(value => {
    const field = readProjectRecord(value);
    return {name: readProjectString(field.name),
      reportedUnit: field.reportedUnit === null ? null : readProjectString(field.reportedUnit, 80),
      mapping: readMapping(field.mapping)};
  });
  const mapping = item.observationMapping === undefined ? undefined : readProjectRecord(item.observationMapping);
  const observationMapping = mapping && Object.fromEntries(observationFields.map(field =>
    [field, readProjectInteger(mapping[field], 0, columns.length - 1)])) as ObservationMapping | undefined;
  return {kind: 'local', id: readProjectIdentifier(item.id), name: readProjectString(item.name), decimal: item.decimal,
    columns, observations: item.observations, observationMapping};
}
