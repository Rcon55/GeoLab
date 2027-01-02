import {baseQuantity} from '../../../../src/geolab/units/dictionary.ts';
import type {CrossplotQuery,Exclusion} from '../../../../src/geolab/crossplot_query';
import {emptyDiagnostics,validateCrossplot} from '../../../../src/geolab/crossplot_query';
import {axisHistogram,autoBounds} from '../visualization/scales';
import type {Scale} from '../visualization/scales';
import {diskSchema,diskStatement} from '../workspace/tableAdapter';
import type {PanelSettings,LocalProjectSource} from './contract';
import type {StudioProject} from './database';
import {pairsBySample} from './scalarPairs';
import {pairStatement,projectPoint,type PairRow,type ProjectPoint} from './queries';

export type MarginalOptions={bins:number;scale:Scale|'axis';density:boolean;size:number};
export type PlotWindow={
  query:CrossplotQuery;
  page:number;
  histX:boolean;histY:boolean;
  mx:MarginalOptions;my:MarginalOptions;
  group:number;
  color:number;
  logColor:boolean;
  series:string;method:string;
};
export type DiskSource={
  project:StudioProject;source:LocalProjectSource;settings:PanelSettings;
  id:string;active:boolean;exportable:boolean;sessionSettings?:(dirty:boolean)=>void;
  inspect:(point:ProjectPoint)=>void;
  origin:(targets:MeasurementTarget[])=>void;
  selected:ReadonlySet<string>;select:(refs:string[])=>void;
  update:(settings:PanelSettings)=>void;
};

export function projectInput(project:StudioProject,source:LocalProjectSource,settings:PanelSettings){
  const schema=diskSchema(project,source);
  // DuckDB stores analytical values; transformations here start in those units.
  for(const field of schema.fields)if(field.analysisUnit!=null)field.inputUnit=field.analysisUnit;
  const pairing:NonNullable<CrossplotQuery['pairing']>=!source.observations?{kind:'wide'}:pairsBySample(settings)?
    {kind:'scalar',xGroup:settings.xSeries,yGroup:settings.ySeries}:
    {kind:'observation',experiment:settings.experiment,xSeries:settings.xSeries,ySeries:settings.ySeries,
      xMethod:settings.xMethod,yMethod:settings.yMethod,replicates:settings.replicates};
  return {schema,records:[],pairing};
}

export type MeasurementTarget={ordinal:string;ref:string;field:number;measurement?:string};
type DiskIssue={
  status:Exclusion;label:string;targets:MeasurementTarget[];
  members?:(page:number)=>Promise<{more:boolean;targets:MeasurementTarget[]}>;
};

type SQL={sql:string;args:(string|number|null)[]};
function compile(source:DiskSource,view:PlotWindow):SQL&{candidates?:SQL}{
  const {project,settings}=source;
  const query=view.query;
  const schema=projectInput(project,source.source,settings).schema;
  // Apply the same S03 scope to candidate measurements, before strict pairing.
  const table=query.table;
  const scoped=table.filters.length||table.rowRefs||table.sort.length?diskStatement(project,schema,table):undefined;
  const candidate=pairStatement(source.source,settings,false,true,!!scoped);
  if(!candidate)throw new Error(project.scalarPairs&&![settings.experiment,settings.xSeries,settings.ySeries,settings.xMethod,settings.yMethod].some(Boolean)
    ?'These fields have no single value per sample to pair. Choose other measurements.':'Specify both analytical series and methods.');
  if(!source.source.columns[settings.x]?.mapping||!source.source.columns[settings.y]?.mapping)
    throw new Error('Map both fields before plotting.');
  const {x,y}=validateCrossplot(schema,query,projectInput(project,source.source,settings).pairing.kind);
  if(x.index!==settings.x||y.index!==settings.y||JSON.stringify(query.pairing)!==JSON.stringify(projectInput(project,source.source,settings).pairing))
    throw new Error('Crossplot revision changed.');
  const prefix=scoped?`WITH selected_rows AS MATERIALIZED (${scoped.ordinals}),
    scoped_values AS (SELECT v.* FROM studio_values v JOIN selected_rows USING(ordinal))`:'';
  if(query.x.domain!=='normalized'||query.y.domain!=='normalized')
    throw new Error('Use analytical values for file axes.');
  const statement=scoped?{
    sql:`${prefix} SELECT pairs.*,s.position AS source_position FROM (${candidate.sql}) pairs
      LEFT JOIN selected_rows s ON s.ordinal=CAST(pairs.x_id AS BIGINT)`,
    args:[...scoped.params,...candidate.args],
  }:candidate;
  if(!Number.isSafeInteger(view.page)||view.page<0)throw new Error('Invalid diagnostic window.');
  // Projects of version 1 have no unit with an offset, so a factor is enough below.
  const checks:string[]=[];
  const bounds:number[]=[];
  for(const [axis,meta,role] of [[query.x,x,'x'],[query.y,y,'y']] as const){
    if(axis.scale==='log')checks.push("WHEN "+role+"<=0 THEN 'nonpositive'");
    if(['porosity_fraction','water_saturation_fraction'].includes(baseQuantity(meta.quantity)??'')){
      const max=schema.fields[meta.index].analysisUnit==='%'?100:1;
      checks.push("WHEN "+role+"<0 OR "+role+">"+max+" THEN 'physical'");
    }
    if(['absolute_permeability_m2','relative_permeability_fraction','resistivity_ohm_m'].includes(baseQuantity(meta.quantity)??''))
      checks.push("WHEN "+role+"<0 THEN 'physical'");
  }
  for(const [axis,meta,role] of [[query.x,x,'x'],[query.y,y,'y']] as const){
    if(axis.bounds){
      checks.push("WHEN "+role+" NOT BETWEEN ? AND ? THEN 'outside'");
      bounds.push(axis.bounds.min/meta.rule.factor,axis.bounds.max/meta.rule.factor);
    }
  }
  // Stored analytical coordinates have already been normalized by the v1 adapter.
  const sql=`SELECT pairs.*, CASE WHEN reason<>'eligible' THEN reason
    WHEN x IS NULL OR y IS NULL THEN 'missing'
    WHEN NOT isfinite(x) OR NOT isfinite(y) THEN 'invalid'
    ${checks.join(' ')} ELSE 'eligible' END AS eligibility
    FROM (${statement.sql}) pairs`;
  const candidates=candidate.candidates?{sql:prefix+' SELECT * FROM ('+candidate.candidates+') scoped',args:statement.args}:undefined;
  return {sql,args:[...bounds,...statement.args],candidates};
}

function decorate(source:DiskSource,view:PlotWindow,base:SQL){
  const {group,color,series,method}=view;
  const structured=source.source.observations;
  const fields=[group,color].filter(field=>field>=0);
  if(!fields.length)return {...base,sql:"SELECT p.*, NULL AS category, NULL AS shade, 'missing' AS shade_status FROM ("+base.sql+") p"};
  if(fields.some(i=>!Number.isSafeInteger(i)||!source.source.columns[i]))throw new Error('Unknown table field.');
  const parameters:(string|number)[]=[];
  const expressions:string[]=[],joins:string[]=[];
  if(!structured){
    if(group>=0){
      expressions.push('r.cells[?::BIGINT] AS category');
      parameters.push(group+1);
      joins.push('JOIN studio_rows r ON r.ordinal=CAST(p.x_id AS BIGINT)');
    }else expressions.push('NULL AS category');
    if(color>=0){
      expressions.push("v.value AS shade, CASE WHEN v.status='valid' THEN 'valid' WHEN v.status='invalid' THEN 'invalid' ELSE 'missing' END AS shade_status");
      joins.push('LEFT JOIN studio_values v ON v.ordinal=CAST(p.x_id AS BIGINT) AND v.field=?');
    }else expressions.push("NULL AS shade,'missing' AS shade_status");
    return {sql:`SELECT p.*, ${expressions.join(',')} FROM (${base.sql}) p ${joins.join(' ')}`,
      args:[...parameters,...base.args,...(color>=0?[color]:[])]};
  }
  // Strict context, including the explicit replicate when requested. Never join by display label.
  if(pairsBySample(source.settings)){
    const field=color>=0?color:group;
    return {sql:`WITH colors AS (
        SELECT m.sample,count(*) AS n,min(v.value) AS amount,min(v.status) AS quality,min(r.cells[?::BIGINT]) AS label
        FROM release_scalars m JOIN studio_values v ON v.ordinal=m.ordinal AND v.field=? JOIN studio_rows r ON r.ordinal=m.ordinal
        WHERE m.series=? GROUP BY m.sample)
      SELECT p.*,CASE WHEN c.n=1 THEN c.label END AS category,CASE WHEN c.n=1 THEN c.amount END AS shade,
        CASE WHEN c.n>1 THEN 'ambiguous' WHEN c.quality='valid' THEN 'valid'
          WHEN c.quality='invalid' THEN 'invalid' ELSE 'missing' END AS shade_status
      FROM (${base.sql}) p LEFT JOIN colors c ON p.experiment=c.sample`,
      args:[field+1,field,source.project.scalarPairs?.largest(field)?.id??'',...base.args]};
  }
  const match=source.settings.replicates==='same-label';
  const extra=match?',o.replicate':'';
  const connect=match?' AND p.replicate=c.replicate':'';
  const sql=`WITH colors AS (
      SELECT o.experiment,o.branch,o.step,o.conditions${extra},
        count(*) AS n,min(v.value) AS amount,min(v.status) AS quality,min(r.cells[?::BIGINT]) AS label
      FROM studio_observations o JOIN studio_values v USING(ordinal) JOIN studio_rows r USING(ordinal)
      WHERE v.field=? AND o.series=? AND o.method=?
      GROUP BY o.experiment,o.branch,o.step,o.conditions${extra})
    SELECT p.*,CASE WHEN c.n=1 THEN c.label END AS category,
      CASE WHEN c.n=1 THEN c.amount END AS shade,
      CASE WHEN c.n>1 THEN 'ambiguous' WHEN c.quality='valid' THEN 'valid'
        WHEN c.quality='invalid' THEN 'invalid' ELSE 'missing' END AS shade_status
    FROM (${base.sql}) p LEFT JOIN colors c ON p.experiment=c.experiment AND p.branch=c.branch
      AND p.step::BIGINT=c.step AND p.conditions=c.conditions${connect}`;
  const field=color>=0?color:group;
  return {sql,args:[field+1,field,series,method,...base.args]};
}

const amount=(n:unknown)=>Number(n??0);
export async function readDiskWindow(input:DiskSource,view:PlotWindow,signal:AbortSignal){
  const {source,project,settings}=input;
  const {query}=view;
  const schema=projectInput(project,source,settings).schema;
  const base=compile(input,view);
  const {x,y}=validateCrossplot(schema,query,projectInput(project,source,settings).pairing.kind);
  const full=decorate(input,view,{sql:"SELECT * FROM ("+base.sql+") q WHERE eligibility='eligible'",args:base.args});
  const counts=emptyDiagnostics();
  const guards=Object.keys(counts).map(key=>"count(*) FILTER (eligibility='"+key+"') AS "+key);
  const fetch=async(sql:string,args:SQL['args'])=>{
    signal.throwIfAborted();
    const rows=(await project.query(sql,args)).toArray();
    signal.throwIfAborted();
    return rows;
  };
  const order=query.table.sort.length?'source_position,x_id::BIGINT,y_id::BIGINT':source.observations?'experiment,branch,step::BIGINT,replicate,conditions,x_id::BIGINT,y_id::BIGINT':'x_id::BIGINT';
  const summarySQL=`SELECT ${guards.join(',')},
     min(x) FILTER (eligibility='eligible') AS min_x,max(x) FILTER (eligibility='eligible') AS max_x,
     min(y) FILTER (eligibility='eligible') AS min_y,max(y) FILTER (eligibility='eligible') AS max_y`;
  // Structured pairing scans and groups observations. Reuse that result for both bounded pages.
  const shared=source.observations&&view.group<0&&view.color<0;
  const batch=shared?await fetch(`WITH scoped AS MATERIALIZED (${base.sql})
    SELECT 'summary' AS section, stats.* FROM (${summarySQL} FROM scoped) stats
    UNION ALL BY NAME
    (SELECT 'sample' AS section,* FROM scoped WHERE eligibility='eligible' ORDER BY ${order} LIMIT ?)
    UNION ALL BY NAME
    (SELECT 'issues' AS section,* FROM scoped WHERE eligibility<>'eligible' ORDER BY ${order} LIMIT 50 OFFSET ?)`,
    [...base.args,query.displayLimit,50*view.page]):undefined;
  const summary=batch?.find(row=>row.section==='summary')??
    (await fetch(summarySQL+' FROM ('+base.sql+') scoped',base.args))[0];
  for(const key of Object.keys(counts) as (keyof typeof counts)[])counts[key]=amount(summary[key]);
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const sample=batch?.filter(row=>row.section==='sample')??await fetch(`SELECT * FROM (${full.sql}) data ORDER BY ${order} LIMIT ?`,[...full.args,query.displayLimit]);
  const records=sample.map(item=>projectPoint(project,settings,item as unknown as PairRow));
  const points=records.map((point,rowId)=>({x:point.x*x.rule.factor,y:point.y*y.rule.factor,rowId}));
  const display=(values:unknown[],multiplier:number,scale:Scale)=>autoBounds(values.filter(value=>value!=null).map(value=>Number(value)*multiplier),scale);
  const automaticX=display([summary.min_x,summary.max_x],x.rule.factor,query.x.scale);
  const automaticY=display([summary.min_y,summary.max_y],y.rule.factor,query.y.scale);
  const bx=query.x.bounds??automaticX,by=query.y.bounds??automaticY;
  const split=(scale:Scale,options:MarginalOptions)=>options.scale==='axis'?scale:options.scale;
  const histX=axisHistogram([],bx,bx.min<=0?'linear':split(query.x.scale,view.mx),view.mx.bins);
  const histY=axisHistogram([],by,by.min<=0?'linear':split(query.y.scale,view.my),view.my.bins);
  if((view.histX||view.histY)&&counts.eligible){
    const params:number[]=[];
    function index(axis:'x'|'y',bins:typeof histX,multiplier:number){
      const edges=bins.slice(1).map(bin=>bin.lower/multiplier);
      params.push(...edges);
      return 'list_count(list_filter(['+edges.map(()=>'?::DOUBLE').join(',')+']::DOUBLE[],lambda edge: edge<='+axis+'))';
    }
    const sql=`SELECT ix,iy,count(*) AS amount FROM (
      SELECT ${index('x',histX,x.rule.factor)} AS ix,${index('y',histY,y.rule.factor)} AS iy
      FROM (${base.sql}) eligible WHERE eligibility='eligible'
    ) indexed GROUP BY GROUPING SETS ((ix),(iy))`;
    for(const row of await fetch(sql,[...params,...base.args])){
      if(row.ix!=null)histX[Number(row.ix)].count=amount(row.amount);
      if(row.iy!=null)histY[Number(row.iy)].count=amount(row.amount);
    }
  }
  const target=(ordinal:string,field:number)=>({ordinal,ref:project.rowReference(ordinal),field,
    measurement:project.measurementReference(ordinal,field)});
  const diagnostics:DiskIssue[]=[];
  if(total>counts.eligible){
    const rows=batch?.filter(row=>row.section==='issues')??await fetch(`SELECT * FROM (${base.sql}) scoped
      WHERE eligibility<>'eligible' ORDER BY ${order} LIMIT 50 OFFSET ?`,[...base.args,50*view.page]);
    for(const row of rows){
      const status=row.eligibility as Exclusion;
      if(base.candidates&&(status==='ambiguous'||status==='incompatible')){
        // Expand the group only on demand. Coordinates from min() are never presented as a pair.
        const candidates=base.candidates;
        const same=settings.replicates==='same-label';
        const context=[row.experiment,row.branch,row.step,row.conditions,...(same?[row.replicate]:[])].map(String);
        const members=async(page:number)=>{
          const result=await project.query(`SELECT ordinal::VARCHAR AS id,axis FROM (${candidates.sql}) matches
            WHERE experiment=? AND branch=? AND step=?::BIGINT AND conditions=? ${same?'AND replicate=?':''}
            ORDER BY ordinal,axis LIMIT 51 OFFSET ?`,[...candidates.args,...context,page*50]);
          const data=result.toArray();
          return {more:data.length>50,targets:data.slice(0,50).map(item=>target(String(item.id),item.axis==='x'?settings.x:settings.y))};
        };
        diagnostics.push({status,label:pairsBySample(settings)?String(row.experiment):context.join(' · '),targets:[],members});
      }else{
        const targets=[row.x_id,row.y_id].flatMap((id,i)=>id==null?[]:[target(String(id),i?settings.y:settings.x)]);
        diagnostics.push({status,label:targets.map(item=>item.ordinal).join(' → '),targets});
      }
    }
  }
  let colorSummary;
  if(view.color>=0){
    const good="shade_status='valid' AND isfinite(shade)"+(view.logColor?' AND shade>0':'');
    const [stats]=await fetch(`SELECT min(shade) FILTER (${good}) AS lo,max(shade) FILTER (${good}) AS hi,
      count(*) FILTER (${good}) AS usable,count(*) FILTER (shade_status='missing') AS absent,
      count(*) FILTER (shade_status='ambiguous') AS repeats FROM (${full.sql}) colors`,full.args);
    colorSummary={min:stats.lo==null?null:Number(stats.lo),max:stats.hi==null?null:Number(stats.hi),
      valid:amount(stats.usable),missing:amount(stats.absent),ambiguous:amount(stats.repeats),
      invalid:counts.eligible-amount(stats.usable)-amount(stats.absent)-amount(stats.repeats)};
  }
  return {version:1 as const,source:schema.source,revision:schema.revision,query,counts,total,matched:total,
    limited:counts.eligible>records.length,points,records,diagnostics,automaticX,automaticY,
    marginals:{x:histX,y:histY,count:counts.eligible},colorSummary,
    colors:sample.map(row=>row.shade==null?null:Number(row.shade)),
    categories:sample.map(row=>String(row.category??''))};
}
export type DiskWindow=Awaited<ReturnType<typeof readDiskWindow>>;

export async function* exportDiskWindow(disk:DiskSource,view:PlotWindow,signal:AbortSignal){
  const {project,settings}=disk;
  const {sql,args}=compile(disk,view);
  const schema=projectInput(project,disk.source,settings).schema;
  const {x,y}=validateCrossplot(schema,view.query,projectInput(project,disk.source,settings).pairing.kind);
  const connection=await project.storage.connection.bindings.connect();
  const cancel=()=>{void connection.cancelSent().catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try{
    signal.throwIfAborted();
    const statement=await connection.prepare(`SELECT p.*,rx.cells[?::BIGINT] AS raw_x,ry.cells[?::BIGINT] AS raw_y
      FROM (${sql}) p JOIN studio_rows rx ON rx.ordinal=p.x_id::BIGINT JOIN studio_rows ry ON ry.ordinal=p.y_id::BIGINT
      WHERE eligibility='eligible'`);
    try{
      const reader=await statement.send(settings.x+1,settings.y+1,...args);
      for await(const batch of reader){
        for(const row of batch){
          signal.throwIfAborted();
          const point=projectPoint(project,settings,row as unknown as PairRow);
          yield {...point,x:point.x*x.rule.factor,y:point.y*y.rule.factor,rawX:String(row.raw_x??''),rawY:String(row.raw_y??''),
            analyticalX:point.x,analyticalY:point.y};
        }
      }
    }finally{await statement.close().catch(()=>{});}
  }finally{
    signal.removeEventListener('abort',cancel);
    await connection.close().catch(()=>{});
  }
}
