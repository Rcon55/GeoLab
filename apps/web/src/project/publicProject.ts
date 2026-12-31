import {request} from '../publicApi';
import {displayUnit, unitFactor} from '../explorerData';
import {loadPublicDataset} from '../publicData';
import type {PublicSource} from '../publicData';
import type {PublishedDataset} from '../publishedCatalog';
import type {Field, LocalProjectSource, ProjectWorkspace, PublicProjectSource} from './contract';
import {convertRelease} from './convert';
import {StudioProject} from './database';
import {ScalarPairs} from './scalarPairs';
import type {ProjectProgress} from '../adapters/project/storage';
import {measurementIdentity} from '../scientificIdentity';

const catalogFields = ['dataset_id', 'version', 'title', 'publisher', 'source_url', 'license_id', 'license_url', 'attribution', 'published_at'] as const;

/** Finds exactly the named version in the published catalog. */
export async function readPinnedRelease(ref: Pick<PublicProjectSource, 'datasetId' | 'version'>) {
  const params = new URLSearchParams({
    dataset_id: 'eq.' + ref.datasetId, version: 'eq.' + ref.version,
    select: catalogFields.join(','), limit: '2',
  });
  const rows: unknown = await (await request('/rest/v1/geolab_published_catalog?' + params)).json();
  if (!Array.isArray(rows) || rows.length !== 1 ||
      !rows[0] || catalogFields.some(field => typeof rows[0][field] !== 'string') ||
      rows[0].dataset_id !== ref.datasetId || rows[0].version !== ref.version) {
    throw new Error('The pinned public release is unavailable.');
  }
  return rows[0] as PublishedDataset;
}
export const resolveProjectRelease = async (ref: PublicProjectSource) => loadPublicDataset(await readPinnedRelease(ref));

/** Measurements of a release as the fields and rows that a version 1 project refers to. */
async function releaseRows(release: PublicSource) {
  const fields: Field[] = [{name: 'Original value', reportedUnit: null, mapping: null},
    {name: 'Original unit', reportedUnit: null, mapping: null}];
  const fieldIds = new Map<string, number>();
  const rows: string[][] = [];
  const observations: string[][] = [];
  const fieldOf: number[] = [];
  const identities=new Map<string,string>();
  for (const observation of release.data.results) {
    const property = String(observation.property_code ?? '');
    const inputUnit = String(observation.unit_code ?? '');
    const quantity = property === 'porosity' ? 'porosity_fraction' :
      property === 'saturation' && observation.phase === 'water' ? 'water_saturation_fraction' :
      // The column keeps its source property. The quantity supplies only units and the sign check.
      property === 'absolute_permeability' || property === 'apparent_permeability' ? 'absolute_permeability_m2' :
      property === 'capillary_pressure' ? 'capillary_pressure_pa' : '';
    const key = JSON.stringify([property, observation.phase ?? null, inputUnit]);
    let field = fieldIds.get(key);
    if (field === undefined) {
      if (fields.length === 200) throw new Error('The public release has too many distinct measurement fields.');
      field = fields.length;
      fieldIds.set(key, field);
      fields.push({name: [property, observation.phase].filter(Boolean).join(' '), reportedUnit: inputUnit || null,
        mapping: unitFactor(quantity, inputUnit) === undefined ? null :
          {quantity, inputUnit, analysisUnit: displayUnit(quantity, 'si')}});
    }
    fieldOf.push(field);
    const row = Array<string>(field + 1).fill('');
    row[0] = String(observation.original_value ?? '');
    row[1] = String(observation.original_unit ?? '');
    row[field] = String(observation.value ?? '');
    rows.push(row);
    const identity=measurementIdentity(observation);
    if(!identity)throw new Error('Invalid or duplicate measurement identity.');
    identities.set(String(rows.length),identity);
    const step = observation.step_index;
    if (typeof step === 'number' && Number.isSafeInteger(step)) {
      observations.push([String(rows.length), ...[
        'experiment_id', 'series_id', 'method_code', 'branch', 'step_index', 'effective_condition_set_id', 'replicate_index',
      ].map(key => String(observation[key] ?? ''))]);
    }
  }
  const source: LocalProjectSource = {kind:'local', id:release.id, name:release.name, decimal:'.', columns:fields, observations:true};
  return {source, rows, observations, identities, pairs: await ScalarPairs.create(release.data, fieldOf, fields)};
}

export async function projectReleaseView(release: PublicSource, options?: {signal?:AbortSignal;progress?:ProjectProgress}) {
  const {source, rows, observations, identities, pairs} = await releaseRows(release);
  // This database is a disposable working copy. Only the release reference is exported.
  return StudioProject.createFromRows(source, rows, observations, options,undefined,identities,pairs);
}

/** Opens a version 1 reference on screens, or says why it cannot. */
export async function releaseSession(release: PublicSource, workspace: ProjectWorkspace) {
  const {source, pairs} = await releaseRows(release);
  return convertRelease(release, workspace, pairs, source.columns);
}
