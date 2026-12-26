import type {LocalProjectSource, PanelSettings} from './contract';
import type {StudioProject} from './database';
import {numberCell} from '../data';
import {pairsBySample} from './scalarPairs';


export const projectPageSize = 50;
export const projectPointLimit = 5000;


export function numericRange(settings: PanelSettings) {
  const lower = settings.min.trim() ? numberCell(settings.min, '.') : null;
  const upper = settings.max.trim() ? numberCell(settings.max, '.') : null;
  if ((settings.min.trim() && lower === null) || (settings.max.trim() && upper === null) ||
      (lower !== null && upper !== null && lower > upper)) throw new Error('Enter a valid numerical range.');
  return [lower, upper] as const;
}

export async function projectPage(project: StudioProject, settings: PanelSettings) {
  const [lower, upper] = numericRange(settings);
  const filtered = lower !== null || upper !== null;
  const result = await project.query(`
    SELECT CAST(r.ordinal AS VARCHAR) AS id, r.cells
    FROM studio_rows r
    ${filtered ? `JOIN studio_values v ON v.ordinal = r.ordinal
      WHERE v.field = ? AND v.status = 'valid' AND v.value BETWEEN coalesce(?, '-Infinity'::DOUBLE) AND coalesce(?, 'Infinity'::DOUBLE)` : ''}
    ORDER BY r.ordinal LIMIT ? OFFSET ?`,
  [...(filtered ? [settings.field, lower, upper] : []), projectPageSize + 1, settings.page * projectPageSize]);
  const rows = result.toArray().map(row => ({id: row.id as string, ref:project.rowReference(row.id),cells: Array.from(row.cells ?? [], String)}));
  return {rows: rows.slice(0, projectPageSize), more: rows.length > projectPageSize};
}

export async function projectHistogram(project: StudioProject, settings: PanelSettings) {
  const [lower, upper] = numericRange(settings);
  const result = await project.query(`
    WITH values AS (
      SELECT value FROM studio_values
      WHERE field = ? AND status = 'valid' AND value BETWEEN coalesce(?, '-Infinity'::DOUBLE) AND coalesce(?, 'Infinity'::DOUBLE)
    ), bounds AS (SELECT min(value) AS lo, max(value) AS hi FROM values),
    binned AS (
      SELECT CASE WHEN lo = hi THEN 0
        ELSE least(? - 1, floor((value / 2 - lo / 2) / (hi / 2 - lo / 2) * ?)::INTEGER) END AS bin
      FROM values CROSS JOIN bounds
    ), counts AS (SELECT bin, count(*) AS count FROM binned GROUP BY bin)
    SELECT r.bin::INTEGER AS bin, coalesce(c.count, 0)::DOUBLE AS count, lo, hi
    FROM range(?::BIGINT) r(bin) CROSS JOIN bounds LEFT JOIN counts c ON c.bin = r.bin
    WHERE lo IS NOT NULL AND (lo <> hi OR r.bin = 0) ORDER BY r.bin`,
  [settings.field, lower, upper, settings.bins, settings.bins, settings.bins]);
  return result.toArray().map(row => {
    const fraction = row.bin / settings.bins;
    const lo = row.lo * (1 - fraction) + row.hi * fraction;
    return {lo, count: Number(row.count)};
  });
}

export type ProjectPoint = {
  xId: string; yId: string; x: number; y: number; branch: string; step: string; replicate: string;
  xRef:string;yRef:string;xMeasurementRef:string;yMeasurementRef:string;
};

export function pairStatement(source: LocalProjectSource, settings: PanelSettings, curve: boolean,diagnose=false,scoped=false) {
  const values=scoped?'scoped_values':'studio_values';
  const wide = `
    SELECT CAST(x.ordinal AS VARCHAR) AS x_id, CAST(x.ordinal AS VARCHAR) AS y_id,
      x.value AS x, y.value AS y, '' AS branch, '' AS step, '' AS replicate,
      CASE WHEN x.status='valid' AND y.status='valid' THEN 'eligible'
           WHEN y.status IS NULL OR x.status IN ('missing','empty') OR y.status IN ('missing','empty') THEN 'missing'
           ELSE 'invalid' END AS reason
    FROM ${values} x ${diagnose?'LEFT ':''}JOIN ${values} y ON x.ordinal=y.ordinal AND y.field=?
    WHERE x.field=? ${diagnose?'':"AND x.status = 'valid' AND y.status = 'valid'"}
    ${diagnose?'':'ORDER BY x.ordinal'}`;
  if (source.observations && !curve && pairsBySample(settings)) return samplePairs(settings, values);
  if (source.observations && (!settings.xSeries || !settings.ySeries || !settings.xMethod ||
      !settings.yMethod || (curve && !settings.experiment))) return null;
  const replicateKey = settings.replicates === 'same-label' ? 'replicate' : "''";
  const candidates = `
      SELECT o.ordinal, o.experiment, o.branch, o.step, o.conditions, o.replicate, v.value, v.status,
        CASE WHEN v.field = ? AND o.series = ? AND o.method = ? THEN 'x' ELSE 'y' END AS axis
      FROM studio_observations o JOIN ${values} v USING (ordinal)
      WHERE (v.field = ? AND o.series = ? AND o.method = ? OR v.field = ? AND o.series = ? AND o.method = ?)
        AND (? = '' OR o.experiment = ?)
        ${diagnose?'':"AND o.experiment <> '' AND o.branch <> '' AND o.conditions <> ''"}
        ${!diagnose&&settings.replicates === 'same-label' ? "AND o.replicate <> ''" : ''}
    `;
  const observations = `WITH candidates AS (${candidates}), pairs AS (
      SELECT experiment, branch, step, conditions, ${replicateKey} AS replicate_key,
        count(*) FILTER (axis='x') AS nx, count(*) FILTER (axis='y') AS ny,
        count(*) FILTER (status IN ('missing','empty')) AS absent,
        count(*) FILTER (status<>'valid') AS bad,
        min(ordinal) FILTER (axis = 'x') AS x_id, min(ordinal) FILTER (axis = 'y') AS y_id,
        min(value) FILTER (axis = 'x') AS x, min(value) FILTER (axis = 'y') AS y
      FROM candidates GROUP BY experiment, branch, step, conditions, replicate_key
      ${diagnose?'':"HAVING count(*) FILTER (axis = 'x') = 1 AND count(*) FILTER (axis = 'y') = 1"}
    )
    SELECT CAST(x_id AS VARCHAR) AS x_id, CAST(y_id AS VARCHAR) AS y_id, x, y, branch,
      CAST(step AS VARCHAR) AS step, replicate_key AS replicate, experiment, conditions,
      CASE WHEN experiment='' OR branch='' OR conditions='' ${settings.replicates==='same-label'?"OR replicate_key=''":''}
           THEN 'incompatible'
           WHEN nx>1 OR ny>1 THEN 'ambiguous'
           WHEN nx=0 OR ny=0 OR absent>0 THEN 'missing'
           WHEN bad>0 OR NOT isfinite(x) OR NOT isfinite(y) THEN 'invalid'
           WHEN x_id=y_id THEN 'incompatible' ELSE 'eligible' END AS reason
    FROM pairs ${diagnose?'':'WHERE isfinite(x) AND isfinite(y) AND x_id <> y_id'}
    ${diagnose?'':'ORDER BY experiment, branch, step::BIGINT, replicate_key, conditions, x_id, y_id'}`;
  const args = source.observations ? [settings.x, settings.xSeries, settings.xMethod,
    settings.x, settings.xSeries, settings.xMethod, settings.y, settings.ySeries, settings.yMethod,
    settings.experiment, settings.experiment] :
    [settings.y, settings.x];

  return {sql:source.observations?observations:wide,args,candidates:source.observations?candidates:undefined};
}

/** Pairs one measurement of each group on the same sample. The sample takes the place of the experiment. */
function samplePairs(settings: PanelSettings, values: string) {
  const candidates = `
      SELECT m.ordinal, m.sample AS experiment, '' AS branch, 0 AS step, '' AS conditions, '' AS replicate,
        v.value, v.status, CASE WHEN m.series = ? THEN 'x' ELSE 'y' END AS axis
      FROM release_scalars m JOIN ${values} v ON v.ordinal = m.ordinal
        AND v.field = CASE WHEN m.series = ? THEN ?::INTEGER ELSE ?::INTEGER END
      WHERE m.series IN (?, ?)`;
  const sql = `WITH candidates AS (${candidates}), pairs AS (
      SELECT experiment, count(*) FILTER (axis='x') AS nx, count(*) FILTER (axis='y') AS ny,
        count(*) FILTER (status IN ('missing','empty')) AS absent, count(*) FILTER (status<>'valid') AS bad,
        min(ordinal) FILTER (axis='x') AS x_id, min(ordinal) FILTER (axis='y') AS y_id,
        min(value) FILTER (axis='x') AS x, min(value) FILTER (axis='y') AS y
      FROM candidates GROUP BY experiment
    )
    SELECT CAST(x_id AS VARCHAR) AS x_id, CAST(y_id AS VARCHAR) AS y_id, x, y, '' AS branch, '0' AS step,
      '' AS replicate, experiment, '' AS conditions,
      CASE WHEN nx>1 OR ny>1 THEN 'ambiguous'
           WHEN nx=0 OR ny=0 OR absent>0 THEN 'missing'
           WHEN bad>0 OR NOT isfinite(x) OR NOT isfinite(y) THEN 'invalid' ELSE 'eligible' END AS reason
    FROM pairs`;
  return {sql, candidates, args: [settings.xSeries, settings.xSeries, settings.x, settings.y, settings.xSeries, settings.ySeries]};
}

export type PairRow = {x_id:string;y_id:string;x:number;y:number;branch:string;step:string;replicate:string};
export function projectPoint(project:StudioProject,settings:PanelSettings,row:PairRow):ProjectPoint {
  return {xId:row.x_id,yId:row.y_id,x:row.x,y:row.y,branch:row.branch,step:row.step,replicate:row.replicate,
    xRef:project.rowReference(row.x_id),yRef:project.rowReference(row.y_id),
    xMeasurementRef:project.measurementReference(row.x_id,settings.x),yMeasurementRef:project.measurementReference(row.y_id,settings.y)};
}

export async function projectPoints(project:StudioProject,source:LocalProjectSource,settings:PanelSettings,curve:boolean){
  const statement=pairStatement(source,settings,curve);
  if(!statement)return {points:[],more:false,total:0,extent:undefined};
  const {sql,args}=statement;
  const rows=(await project.query(
    curve?sql+' LIMIT ?':`SELECT pairs.*, count(*) OVER () AS total,
      min(x) OVER () AS min_x,max(x) OVER () AS max_x,min(y) OVER () AS min_y,max(y) OVER () AS max_y
      FROM (${sql}) pairs LIMIT ?`,
    [...args,projectPointLimit+1],
  )).toArray();
  return {
    points:rows.slice(0,projectPointLimit).map(row=>projectPoint(project,settings,row as unknown as PairRow)),
    more:rows.length>projectPointLimit,
    total:curve?rows.length:Number(rows[0]?.total??0),
    extent:!curve&&rows.length?{x:[Number(rows[0].min_x),Number(rows[0].max_x)],
      y:[Number(rows[0].min_y),Number(rows[0].max_y)]}:undefined,
  };
}
