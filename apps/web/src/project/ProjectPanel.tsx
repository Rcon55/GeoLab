import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {EChartsOption} from 'echarts';
import {Button, Callout, Spinner} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {ChartSurface,ScatterChart} from '../visualization/charts';
import {autoBounds,inBounds} from '../visualization/scales';
import ScalePanel from '../visualization/ScalePanel';
import type {Bounds,Scale} from '../visualization/scales';
import type {LocalProjectSource, PanelSettings, ProjectPanel as Definition} from './contract';
import type {StudioProject} from './database';
import {numericRange, projectHistogram, projectPage, projectPoints} from './queries';
import type {ProjectPoint} from './queries';
import TableView from '../workspace/TableView';
import {diskSchema,diskQuery,streamDiskTable} from '../workspace/tableAdapter';
import type {TableQuery} from '../../../../src/geolab/table_query';
import OriginDialog from '../workspace/OriginDialog';
import type {OriginRecord} from '../workspace/OriginDialog';

export type PanelResult =
  | {kind: 'table'; data: Awaited<ReturnType<typeof projectPage>>}
  | {kind: 'histogram'; data: Awaited<ReturnType<typeof projectHistogram>>}
  | {kind: 'chart'; data: Awaited<ReturnType<typeof projectPoints>>};

export async function queryPanel(project: StudioProject, source: LocalProjectSource, panel: Definition): Promise<PanelResult> {
  switch (panel.kind) {
    case 'table': return {kind: 'table', data: await projectPage(project, panel.settings)};
    case 'histogram': return {kind: 'histogram', data: await projectHistogram(project, panel.settings)};
    default: return {kind: 'chart', data: await projectPoints(project, source, panel.settings, panel.kind === 'curve')};
  }
}

function label(source: LocalProjectSource, field: number) {
  const column = source.columns[field];
  const unit = column.mapping?.analysisUnit;
  return unit ? column.name.replace(/ \[.*\]$/, '') + ' [' + unit + ']' : column.name;
}

export function ProjectPanel({project, source, panel, update, selected, toggle, select, suspended, inactive, initialResult,onSessionSettings}: {
  project: StudioProject; source: LocalProjectSource; panel: Definition; update: (settings: PanelSettings) => void;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select?:(ids:string[])=>void; suspended: boolean; inactive?:boolean; onSessionSettings?:(dirty:boolean)=>void; initialResult?: PanelResult;
}) {
  const t = useTranslation();
  const [draft, setDraft] = useState(panel.settings);
  const [result, setResult] = useState(initialResult);
  const [error, setError] = useState('');
  const completed = useRef(initialResult ? {project, source, panel} : undefined);
  useEffect(() => {
    if (panel.kind==='table'||suspended || (completed.current?.project === project &&
        completed.current.source === source && completed.current.panel === panel)) return;
    let current = true;
    completed.current = undefined;
    setResult(undefined);
    setError('');
    void queryPanel(project, source, panel).then(
      result => {
        if (!current) return;
        completed.current = {project, source, panel};
        setResult(result);
      },
      error => { if (current) setError(String(error.message ?? error)); },
    );
    return () => { current = false; };
  }, [project, source, panel, suspended]);

  const set = <K extends keyof PanelSettings,>(key: K, value: PanelSettings[K]) =>
    setDraft(current => ({...current, [key]: value}));
  const fields = (name: string, key: 'field' | 'x' | 'y') => <label>{t(name)}
    <select aria-label={t(name)} value={draft[key]} onChange={event => set(key, Number(event.target.value))}>
      {source.columns.map((column, index) => <option key={index} value={index}
        disabled={!column.mapping && draft[key] !== index}>{label(source, index)}</option>)}
    </select>
  </label>;
  const science = (name: string, key: 'experiment' | 'xSeries' | 'ySeries' | 'xMethod' | 'yMethod') =>
    <label>{t(name)}<input value={draft[key]} maxLength={256} onChange={event => set(key, event.target.value)}/></label>;
  const schema=useMemo(()=>diskSchema(project,source),[project,source]);
  const table=useMemo(()=>({headers:source.columns.map(c=>c.name),rows:[] as string[][]}),[source]);
  const legacy=useMemo<TableQuery['filters']>(()=>{const [min,max]=numericRange(panel.settings);const field=schema.fields[panel.settings.field].ref;const base={field,upper:'',categories:[],lowerClosed:true,upperClosed:true,domain:'normalized' as const};return [...(min===null?[]:[{...base,operator:'gte' as const,value:String(min)}]),...(max===null?[]:[{...base,operator:'lte' as const,value:String(max)}])];},[schema,panel.settings.field,panel.settings.min,panel.settings.max]);
  const read=useCallback((q:TableQuery)=>diskQuery(project,schema,q),[project,schema]);
  const [origins,setOrigins]=useState<OriginRecord[]>();
  const pointChart = panel.kind === 'curve' || panel.kind === 'crossplot';
  const current = panel.settings;
  const inspect = async (targets:{ordinal:string;ref:string;field:number;measurement?:string}[]) => {
    const ordinals=[...new Set(targets.map(target=>target.ordinal))];
    try {
      const result=await project.query(
        'SELECT CAST(ordinal AS VARCHAR) AS ordinal,cells FROM studio_rows WHERE ordinal IN ('+
        ordinals.map(()=>'?::BIGINT').join(',')+')',ordinals,
      );
      const rows=new Map(result.toArray().map(row=>[String(row.ordinal),Array.from(row.cells??[],String)]));
      setOrigins(targets.flatMap(({ordinal,ref,field,measurement})=>{
        const cells=rows.get(ordinal);
        const column=source.columns[field];
        if(!cells||!column||project.rowReference(ordinal)!==ref)return [];
        const id=project.measurementReference(ordinal,field);
        if(measurement!==undefined&&id!==measurement)return [];
        return [{id,source:source.name,locator:ordinal,
          field:column.name,value:cells[field],unit:column.reportedUnit??column.mapping?.inputUnit}];
      }));
    } catch {
      setOrigins([]);
    }
  };


  return <section className="project-analysis" data-testid={inactive?undefined:'project-panel-' + panel.kind}>
    <form className="explorer-controls" onSubmit={event => {
      event.preventDefault();
      try {
        numericRange(draft);
        update({...draft, page: 0});
        setError('');
      } catch (error) { setError((error as Error).message); }
    }}>
      {pointChart ? <>{fields('X field', 'x')}{fields('Y field', 'y')}</> : <>
        {fields('Analysis field', 'field')}
        <label>{t('Minimum')}<input value={draft.min} onChange={event => set('min', event.target.value)}/></label>
        <label>{t('Maximum')}<input value={draft.max} onChange={event => set('max', event.target.value)}/></label>
        {panel.kind === 'histogram' && <label>{t('Bins')}<input type="number" min="1" max="100" required
          value={draft.bins} onChange={event => set('bins', Number(event.target.value))}/></label>}
      </>}
      {pointChart && source.observations && <>
        {science('Experiment ID', 'experiment')}{science('X series ID', 'xSeries')}{science('Y series ID', 'ySeries')}
        {science('X method', 'xMethod')}{science('Y method', 'yMethod')}
        <label>{t('Replicate pairing')}<select aria-label={t('Replicate pairing')} value={draft.replicates}
          onChange={event => set('replicates', event.target.value === 'same-label' ? 'same-label' : 'unique')}>
          <option value="unique">{t('Unique pair only')}</option>
          <option value="same-label">{t('Match explicit replicate IDs')}</option>
        </select></label>
      </>}
      <Button type="submit" intent="primary" disabled={suspended}>{t('Apply settings')}</Button>
    </form>
    {error && <Callout role="alert" intent="danger">{t(error)}</Callout>}
    {panel.kind!=='table'&&!result && !error && <Spinner size={24}/>}
    {panel.kind==='table'&&<TableView disk schema={schema} table={table} read={read} stream={(q,signal)=>streamDiskTable(project,schema,q,signal)} legacy={legacy} initialPage={current.page} onPage={page=>update({...current,page})} suspended={suspended} onSessionSettings={onSessionSettings} selected={selected} toggle={toggle} select={select} exportable={!source.id.startsWith('public:')} inspect={(ref,fields,ordinal)=>void inspect(fields.map(field=>({ref,field,ordinal}))) }/>}
    {origins&&<OriginDialog records={origins} onClose={()=>setOrigins(undefined)}/>}
    {result?.kind === 'histogram' && <Histogram result={result.data} title={label(source, current.field)}/>}
    {result?.kind === 'chart' && <Points result={result.data.points} more={result.data.more} curve={panel.kind === 'curve'}
      x={label(source, current.x)} y={label(source, current.y)} selected={selected} toggle={toggle} select={select} inspect={point=>void inspect([
        {ordinal:point.xId,ref:point.xRef,field:current.x,measurement:point.xMeasurementRef},
        {ordinal:point.yId,ref:point.yRef,field:current.y,measurement:point.yMeasurementRef},
      ])}/>}
  </section>;
}

function Histogram({result, title}: {result: Awaited<ReturnType<typeof projectHistogram>>; title: string}) {
  const t = useTranslation();
  const option = useMemo<EChartsOption>(() => ({
    animation: false, tooltip: {trigger: 'axis', renderMode: 'richText'},
    xAxis: {type: 'category', name: title, data: result.map(bin => String(bin.lo))},
    yAxis: {type: 'value', name: t('Count')},
    series: [{type: 'bar', data: result.map(bin => bin.count)}],
  }), [result, title, t]);
  return result.length ? <>
    <ChartSurface option={option} label={t('Histogram') + ' · ' + title}/>
    <output data-testid="project-histogram-count">{result.reduce((sum, bin) => sum + bin.count, 0)}</output>
  </> : <p>{t('No analytical values match the current settings.')}</p>;
}

function Points({result, more, curve, x, y, selected, toggle, select, inspect}: {
  result: ProjectPoint[]; more: boolean; curve: boolean; x: string; y: string;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select?:(ids:string[])=>void; inspect:(point:ProjectPoint)=>void;
}) {
  const t = useTranslation();
  const groups = useMemo(() => {
    const grouped = new Map<string, ProjectPoint[]>();
    for (const point of result) {
      const key = curve ? [point.branch, point.replicate].filter(Boolean).join(' · ') : '';
      const group = grouped.get(key);
      if (group) group.push(point);
      else grouped.set(key, [point]);
    }
    return [...grouped];
  }, [result, curve]);
  const option = useMemo<EChartsOption>(() => ({
    animation: false, tooltip: {trigger: 'item', renderMode: 'richText'},
    grid: {left: 75, right: 30, bottom: 65}, legend: {show: curve},
    xAxis: {type: 'value', name: x, nameLocation: 'middle', nameGap: 42, scale: true},
    yAxis: {type: 'value', name: y, nameLocation: 'middle', nameGap: 55, scale: true},
    series: groups.map(([name, points]) => ({
      name, type: curve ? 'line' as const : 'scatter' as const, symbolSize: 7,
      data: points.map(point => ({value: [point.x, point.y], itemStyle:
        selected.has(point.xRef) || selected.has(point.yRef) ? {color: '#b74512'} : undefined})),
    })),
  }), [groups, selected, curve, x, y]);
  if (!result.length) return <p>{t('No analytical values match the current settings.')}</p>;
  return <>
    {more && <Callout intent="warning">{t('Point limit reached. Refine the query to see more detail.')}</Callout>}
    {curve?<ChartSurface option={option} label={t('Curve plot')} onPoint={event => {
      const point = groups[event.seriesIndex ?? -1]?.[1][event.dataIndex ?? -1];
      if (point) toggle([...new Set([point.xRef, point.yRef])]);
    }}/>:<FileScatter result={result} x={x} y={y} selected={selected} toggle={toggle} select={select}/>}
    <details><summary>{t('Measurement pairs')} ({result.length})</summary>
      <ol className="project-point-ids">
        {result.map(point => <li key={point.xId + ':' + point.yId} data-pair={point.xId + ':' + point.yId}>
          <button type="button" className="secondary" onKeyDown={event=>{if(event.key==='Enter'||event.key===' ')event.stopPropagation();}} onClick={()=>inspect(point)}>{point.xId} → {point.yId}</button>{point.branch && ' · ' + point.branch + ' · ' + point.step} · {point.x}, {point.y}
        </li>)}
      </ol>
    </details>
  </>;
}


const emptySeriesStyles = new Map();
function FileScatter({result,x,y,selected,toggle,select}:{result:ProjectPoint[];x:string;y:string;selected:ReadonlySet<string>;toggle:(ids:string[])=>void;select?:(ids:string[])=>void}){
  const t=useTranslation();
  const [xScale,setXScale]=useState<Scale>('linear'),[yScale,setYScale]=useState<Scale>('linear');
  const [xBounds,setXBounds]=useState<Bounds|null>(null),[yBounds,setYBounds]=useState<Bounds|null>(null);
  const [histX,setHistX]=useState(false),[histY,setHistY]=useState(false);
  const automaticX=useMemo(()=>autoBounds(result.map(point=>point.x),xScale),[result,xScale]);
  const automaticY=useMemo(()=>autoBounds(result.map(point=>point.y),yScale),[result,yScale]);
  const bx=xBounds??automaticX,by=yBounds??automaticY;
  const series=useMemo(()=>[{id:'project-pairs',name:'Samples',points:result.flatMap((point,rowId)=>inBounds(point.x,bx)&&inBounds(point.y,by)?[{x:point.x,y:point.y,rowId}]:[])}],[result,bx,by]);
  const selection=useMemo(()=>result.flatMap((point,index)=>selected.has(point.xRef)||selected.has(point.yRef)?[index]:[]),[result,selected]);
  const refs=(indices:number[])=>[...new Set(indices.flatMap(index=>{const point=result[index];return point?[point.xRef,point.yRef]:[];}))];
  return <>
    <div className="dock-controls">
      <label><input type="checkbox" checked={xScale==='log'} onChange={event=>{setXScale(event.target.checked?'log':'linear');setXBounds(null);}}/>{t('Log X')}</label>
      <label><input type="checkbox" checked={yScale==='log'} onChange={event=>{setYScale(event.target.checked?'log':'linear');setYBounds(null);}}/>{t('Log Y')}</label>
    </div>
    <ScalePanel x={{name:'X',label:x,scale:xScale,automatic:automaticX,manual:xBounds,onChange:setXBounds}} y={{name:'Y',label:y,scale:yScale,automatic:automaticY,manual:yBounds,onChange:setYBounds}} histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>
    <ScatterChart label={t('Crossplot')} series={series} seriesStyles={emptySeriesStyles} config={{x:{label:x,scale:xScale,...bx},y:{label:y,scale:yScale,...by},markerSize:7,opacity:.8,histX,histY}} selected={selection} onSelection={indices=>select?.(refs(indices??[]))} onTogglePoint={index=>toggle(refs([index]))}/>
  </>;
}
