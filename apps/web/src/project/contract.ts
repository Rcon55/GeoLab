import type {Decimal} from '../data.ts';
import {unitFactor, displayUnit} from '../explorerData.ts';

export const projectFormat = 'geolab-studio-project';
export const projectVersion = 1;
export const panelKinds = ['crossplot', 'histogram', 'table', 'curve'] as const;
export type PanelKind = typeof panelKinds[number];
export type FieldMapping = {quantity: string; inputUnit: string; analysisUnit: string; conversion?: 'geolab-units-v1'};
export type Field = {name: string; reportedUnit: string | null; mapping: FieldMapping | null};
export const observationFields = ['experiment', 'series', 'method', 'branch', 'step', 'conditions', 'replicate'] as const;
export type ObservationMapping = Record<typeof observationFields[number], number>;
export type LocalProjectSource = {
  kind: 'local'; id: string; name: string; decimal: Decimal; columns: Field[]; observations: boolean;
  observationMapping?: ObservationMapping;
};
export type PublicProjectSource = {kind: 'public'; datasetId: string; version: string};
export type ProjectSource = LocalProjectSource | PublicProjectSource;
export type PanelSettings = {
  x: number; y: number; field: number; min: string; max: string; bins: number;
  experiment: string; xSeries: string; ySeries: string; xMethod: string; yMethod: string;
  replicates: 'unique' | 'same-label'; page: number;
};
export type ProjectPanel = {id: string; kind: PanelKind; settings: PanelSettings};
export type ProjectWorkspace = {panels: ProjectPanel[]; active: string | null; height: number | null};

export const defaultPanelSettings: PanelSettings = {
  x: 0, y: 1, field: 0, min: '', max: '', bins: 20,
  experiment: '', xSeries: '', ySeries: '', xMethod: '', yMethod: '', replicates: 'unique', page: 0,
};

export function newPanel(kind: PanelKind): ProjectPanel {
  return {id: 'project-' + crypto.randomUUID(), kind, settings: {...defaultPanelSettings}};
}

export function defaultWorkspace(): ProjectWorkspace {
  const panel = newPanel('crossplot');
  return {panels: [panel], active: panel.id, height: null};
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Studio project metadata.');
  return value as Record<string, unknown>;
}

function string(value: unknown, max = 1024): string {
  if (typeof value !== 'string' || value.length > max) throw new Error('Invalid Studio project metadata.');
  return value;
}

function identifier(value: unknown): string {
  const id = string(value, 256);
  if (!id.trim()) throw new Error('Invalid Studio project reference.');
  return id;
}

function integer(value: unknown, lower: number, upper: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < lower || value > upper) {
    throw new Error('Invalid Studio project settings.');
  }
  return value;
}

export function readMapping(value: unknown): FieldMapping | null {
  if (value === null) return null;
  const item = record(value);
  const quantity = identifier(item.quantity);
  const inputUnit = string(item.inputUnit, 80);
  const analysisUnit = string(item.analysisUnit, 80);
  if (item.conversion !== undefined && item.conversion !== 'geolab-units-v1') {
    throw new Error('Unsupported analytical conversion.');
  }
  if (quantity === 'unitless') {
    if (inputUnit || analysisUnit) throw new Error('Invalid unitless field mapping.');
  } else if (unitFactor(quantity, inputUnit) === undefined || unitFactor(quantity, analysisUnit) === undefined) {
    throw new Error('Unknown analytical field unit.');
  }
  return {quantity, inputUnit, analysisUnit, conversion: 'geolab-units-v1'};
}

export function canonicalMapping(quantity: string, inputUnit: string) {
  return readMapping({quantity, inputUnit, analysisUnit: displayUnit(quantity, 'si')});
}

export function readSource(value: unknown): ProjectSource {
  const item = record(value);
  if (item.kind === 'public') return {kind: 'public', datasetId: identifier(item.datasetId), version: identifier(item.version)};
  if (item.kind !== 'local' || (item.decimal !== '.' && item.decimal !== ',') ||
      !Array.isArray(item.columns) || !item.columns.length || item.columns.length > 200 ||
      typeof item.observations !== 'boolean') throw new Error('Invalid Studio project source.');
  const columns = item.columns.map(value => {
    const field = record(value);
    return {name: string(field.name), reportedUnit: field.reportedUnit === null ? null : string(field.reportedUnit, 80),
      mapping: readMapping(field.mapping)};
  });
  const mapping = item.observationMapping === undefined ? undefined : record(item.observationMapping);
  const observationMapping = mapping && Object.fromEntries(observationFields.map(field =>
    [field, integer(mapping[field], 0, columns.length - 1)])) as ObservationMapping | undefined;
  return {kind: 'local', id: identifier(item.id), name: string(item.name), decimal: item.decimal, columns,
    observations: item.observations, observationMapping};
}

export function readWorkspace(value: unknown, source: ProjectSource): ProjectWorkspace {
  const item = record(value);
  if (!Array.isArray(item.panels) || item.panels.length > 12) throw new Error('Invalid project panel list.');
  const seen = new Set<string>();
  const panels = item.panels.map((value): ProjectPanel => {
    const panel = record(value);
    const id = identifier(panel.id);
    if (!/^project-[a-zA-Z0-9-]+$/.test(id) || seen.has(id)) throw new Error('Invalid project panel ID.');
    seen.add(id);
    const kind = panelKinds.find(kind => kind === panel.kind);
    if (!kind || (kind === 'curve' && source.kind === 'local' && !source.observations)) {
      throw new Error('Unsupported project panel.');
    }
    const settings = record(panel.settings);
    if (settings.replicates !== 'unique' && settings.replicates !== 'same-label') throw new Error('Invalid replicate policy.');
    const max = source.kind === 'local' ? source.columns.length - 1 : 199;
    return {id, kind, settings: {
      x: integer(settings.x, 0, max), y: integer(settings.y, 0, max), field: integer(settings.field, 0, max),
      bins: integer(settings.bins, 1, 100), page: integer(settings.page, 0, 100_000_000),
      min: string(settings.min, 80), max: string(settings.max, 80),
      experiment: string(settings.experiment, 256), xSeries: string(settings.xSeries, 256), ySeries: string(settings.ySeries, 256),
      xMethod: string(settings.xMethod, 256), yMethod: string(settings.yMethod, 256),
      replicates: settings.replicates,
    }};
  });
  const active = item.active === null ? null : identifier(item.active);
  if (panels.length ? !active || !seen.has(active) : active !== null) throw new Error('Invalid project active tab.');
  return {panels, active, height: item.height === null ? null : integer(item.height, 380, 2200)};
}
