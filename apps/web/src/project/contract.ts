import {
  readProjectIdentifier as identifier, readProjectInteger as integer,
  readProjectRecord as record, readProjectString as string,
} from '../../../../src/geolab/project_io/source.ts';
import {firstChart} from '../visualization/firstChart.ts';
import type {ProjectSource} from '../../../../src/geolab/project_io/source.ts';

export {canonicalMapping, observationFields, readSource} from '../../../../src/geolab/project_io/source.ts';
export type {
  Field, FieldMapping, LocalProjectSource, ObservationMapping, ProjectSource, PublicProjectSource,
} from '../../../../src/geolab/project_io/source.ts';

export const panelKinds = ['crossplot', 'histogram', 'table', 'curve'] as const;
export type PanelKind = typeof panelKinds[number];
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

/** Points crossplots at the first chart. Later mappings change only panels with an unplottable axis. */
export function withMappedAxes(workspace: ProjectWorkspace, source: ProjectSource, created = false): ProjectWorkspace {
  if (source.kind !== 'local' || source.observations) return workspace;
  const chart = firstChart(source.columns.map(column => column.mapping?.quantity));
  if (!chart) return workspace;
  return {...workspace, panels: workspace.panels.map(panel => {
    const {x, y} = panel.settings;
    if (panel.kind !== 'crossplot' || (!created && source.columns[x].mapping && source.columns[y].mapping)) return panel;
    return {...panel, settings: {...panel.settings, x: chart.x, y: chart.y}};
  })};
}
