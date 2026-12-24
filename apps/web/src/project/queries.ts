import type {LocalProjectSource, PanelSettings} from './contract';
import type {StudioProject} from './database';
import {numberCell} from '../data';
import {axisHistogram,type Scale} from '../visualization/scales';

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

function pairStatement(source: LocalProjectSource, settings: PanelSettings, curve: boolean) {
  const wide = `
    SELECT CAST(x.ordinal AS VARCHAR) AS x_id, CAST(y.ordinal AS VARCHAR) AS y_id,
      x.value AS x, y.value AS y, '' AS branch, '' AS step, '' AS replicate
    FROM studio_values x JOIN studio_values y USING (ordinal)
    WHERE x.field = ? AND y.field = ? AND x.status = 'valid' AND y.status = 'valid'
    ORDER BY x.ordinal`;
  if (source.observations && (!settings.xSeries || !settings.ySeries || !settings.xMethod ||
      !settings.yMethod || (curve && !settings.experiment))) return null;
  const replicateKey = settings.replicates === 'same-label' ? 'replicate' : "''";
  const observations = `
    WITH candidates AS (
      SELECT o.ordinal, o.experiment, o.branch, o.step, o.conditions, o.replicate, v.value,
        CASE WHEN v.field = ? AND o.series = ? AND o.method = ? THEN 'x' ELSE 'y' END AS axis
      FROM studio_observations o JOIN studio_values v USING (ordinal)
      WHERE (v.field = ? AND o.series = ? AND o.method = ? OR v.field = ? AND o.series = ? AND o.method = ?)
        AND (? = '' OR o.experiment = ?)
        AND o.experiment <> '' AND o.branch <> '' AND o.conditions <> ''
        ${settings.replicates === 'same-label' ? "AND o.replicate <> ''" : ''}
    ), pairs AS (
      SELECT experiment, branch, step, conditions, ${replicateKey} AS replicate_key,
        min(ordinal) FILTER (axis = 'x') AS x_id, min(ordinal) FILTER (axis = 'y') AS y_id,
        min(value) FILTER (axis = 'x') AS x, min(value) FILTER (axis = 'y') AS y
      FROM candidates GROUP BY experiment, branch, step, conditions, replicate_key
      HAVING count(*) FILTER (axis = 'x') = 1 AND count(*) FILTER (axis = 'y') = 1
    )
    SELECT CAST(x_id AS VARCHAR) AS x_id, CAST(y_id AS VARCHAR) AS y_id, x, y, branch,
      CAST(step AS VARCHAR) AS step, replicate_key AS replicate
    FROM pairs WHERE isfinite(x) AND isfinite(y) AND x_id <> y_id
    ORDER BY experiment, branch, step::BIGINT, replicate_key, conditions, x_id, y_id`;
  const args = source.observations ? [settings.x, settings.xSeries, settings.xMethod,
    settings.x, settings.xSeries, settings.xMethod, settings.y, settings.ySeries, settings.yMethod,
    settings.experiment, settings.experiment] :
    [settings.x, settings.y];

  return {sql:source.observations?observations:wide,args};
}

type PairRow = {x_id:string;y_id:string;x:number;y:number;branch:string;step:string;replicate:string};
function projectPoint(project:StudioProject,settings:PanelSettings,row:PairRow):ProjectPoint {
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

export type PairWindow={x:{min:number;max:number};y:{min:number;max:number}};

export async function* streamProjectPairs(
  project:StudioProject,source:LocalProjectSource,settings:PanelSettings,window:PairWindow|null,signal:AbortSignal,
){
  const query=pairStatement(source,settings,false);
  if(!query)return;
  const connection=await project.storage.connection.bindings.connect();
  const cancel=()=>{void connection.cancelSent().catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try {
    signal.throwIfAborted();
    const statement=await connection.prepare(`
      SELECT pairs.*, rx.cells[?::BIGINT] AS raw_x, ry.cells[?::BIGINT] AS raw_y
      FROM (${query.sql}) pairs
      JOIN studio_rows rx ON rx.ordinal=CAST(x_id AS BIGINT)
      JOIN studio_rows ry ON ry.ordinal=CAST(y_id AS BIGINT)
      ${window?'WHERE x BETWEEN ? AND ? AND y BETWEEN ? AND ?':''}`);
    try {
      const reader=await statement.send(settings.x+1,settings.y+1,...query.args,
        ...(window?[window.x.min,window.x.max,window.y.min,window.y.max]:[]));
      for await(const batch of reader){
        signal.throwIfAborted();
        for(const row of batch){
          signal.throwIfAborted();
          yield {...projectPoint(project,settings,row as unknown as PairRow),rawX:String(row.raw_x??''),rawY:String(row.raw_y??'')};
        }
      }
    } finally {
      await statement.close().catch(()=>{});
    }
  } finally {
    signal.removeEventListener('abort',cancel);
    await connection.close().catch(()=>{});
  }
}

export async function projectMarginals(
  project:StudioProject,source:LocalProjectSource,settings:PanelSettings,window:PairWindow,xScale:Scale,yScale:Scale,bins:number,
){
  const query=pairStatement(source,settings,false);
  const x=axisHistogram([],window.x,xScale,bins),y=axisHistogram([],window.y,yScale,bins);
  if(!query)return {x,y,count:0};
  const xEdges=x.slice(1).map(bin=>bin.lower),yEdges=y.slice(1).map(bin=>bin.lower);
  const edgeList=(edges:number[])=>'['+edges.map(()=>'?::DOUBLE').join(',')+']::DOUBLE[]';
  const indexed=`
    SELECT list_count(list_filter(${edgeList(xEdges)},lambda edge: edge<=x)) AS ix,
           list_count(list_filter(${edgeList(yEdges)},lambda edge: edge<=y)) AS iy
    FROM (${query.sql}) pairs WHERE x BETWEEN ? AND ? AND y BETWEEN ? AND ?
  `;
  const parameters=[...xEdges,...yEdges,...query.args,window.x.min,window.x.max,window.y.min,window.y.max];
  const rows=(await project.query(`SELECT ix,iy,count(*)::DOUBLE AS amount
    FROM (${indexed}) bins GROUP BY GROUPING SETS ((ix),(iy))`,parameters)).toArray();
  let count=0;
  for(const row of rows){
    if(row.ix!==null){x[Number(row.ix)].count=Number(row.amount);count+=Number(row.amount);}
    if(row.iy!==null)y[Number(row.iy)].count=Number(row.amount);
  }
  return {x,y,count};
}
