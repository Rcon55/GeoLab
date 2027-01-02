import {createPortal} from 'react-dom';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {EChartsOption} from 'echarts';
import {Button, Callout, Spinner} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {ChartSurface} from '../visualization/charts';
import type {LocalProjectSource, PanelSettings, ProjectPanel as Definition} from './contract';
import type {StudioProject} from './database';
import {numericRange, projectHistogram, projectPage, projectPoints} from './queries';
import type {ProjectPoint} from './queries';
import {projectInput} from './pairWindow';
import {pairsBySample} from './scalarPairs';
import {isPorosityPermeability} from '../visualization/firstChart';
import CrossplotView from '../visualization/Crossplot';
import AxisField from '../visualization/AxisField';
import TableView from '../workspace/TableView';
import {diskSchema,diskQuery,streamDiskTable} from '../workspace/tableAdapter';
import type {TableQuery} from '../../../../src/geolab/table_query';
import OriginDialog from '../workspace/OriginDialog';
import type {OriginRecord} from '../workspace/OriginDialog';

export type PanelResult =
  | {kind: 'crossplot'}
  | {kind: 'table'; data: Awaited<ReturnType<typeof projectPage>>}
  | {kind: 'histogram'; data: Awaited<ReturnType<typeof projectHistogram>>}
  | {kind: 'chart'; data: Awaited<ReturnType<typeof projectPoints>>};

export async function queryPanel(project: StudioProject, source: LocalProjectSource, panel: Definition): Promise<PanelResult> {
  switch (panel.kind) {
    case 'table': return {kind: 'table', data: await projectPage(project, panel.settings)};
    case 'histogram': return {kind: 'histogram', data: await projectHistogram(project, panel.settings)};
    // The common editor owns the asynchronous window and keeps the last confirmed result.
    case 'crossplot': return {kind:'crossplot'};
    default: return {kind: 'chart', data: await projectPoints(project, source, panel.settings,true)};
  }
}

function label(source: LocalProjectSource, field: number) {
  const column = source.columns[field];
  const unit = column.mapping?.analysisUnit;
  return unit ? column.name.replace(/ \[.*\]$/, '') + ' [' + unit + ']' : column.name;
}

export function ProjectPanel({project, source, panel, update, selected, toggle, select, suspended, inactive, initialResult,onSessionSettings,settingsTarget}: {
  project: StudioProject; source: LocalProjectSource; panel: Definition; update: (settings: PanelSettings) => void;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select?:(ids:string[])=>void; suspended: boolean; inactive?:boolean; onSessionSettings?:(dirty:boolean)=>void; initialResult?: PanelResult; settingsTarget?:HTMLElement;
}) {
  const t = useTranslation();
  const scalar = panel.kind === 'crossplot' ? project.scalarPairs : undefined;
  const current = useMemo(() => scalar?.resolve(panel.settings) ?? panel.settings, [scalar, panel.settings]);
  const [draft, setDraft] = useState(current);
  const [bySample, setBySample] = useState(false);
  useEffect(() => {
    setDraft(current);
    setBySample(!!scalar && (pairsBySample(current) || !(current.xSeries || current.ySeries || current.experiment)));
  }, [current, scalar]);
  const [result, setResult] = useState(initialResult);
  const [error, setError] = useState('');
  const [loading,setLoading]=useState(panel.kind!=='crossplot'&&!initialResult);
  const [retry,setRetry]=useState(0);
  const completed = useRef(initialResult ? {project, source, panel} : undefined);
  useEffect(() => {
    if (panel.kind==='table'||panel.kind==='crossplot'||suspended || (completed.current?.project === project &&
        completed.current.source === source && completed.current.panel === panel)) return;
    let current = true;
    setLoading(true);
    setError('');
    void queryPanel(project, source, panel).then(
      result => {
        if (!current) return;
        completed.current = {project, source, panel};
        setResult(result);
        setLoading(false);
      },
      error => { if (current){setError(String(error.message ?? error));setLoading(false);} },

    );
    return () => { current = false; };
  }, [project, source, panel, suspended,retry]);

  const set = <K extends keyof PanelSettings,>(key: K, value: PanelSettings[K]) =>
    setDraft(current => ({...current, [key]: value}));
  const fields = (name: string, key: 'field' | 'x' | 'y') => <label>{t(name)}
    <select aria-label={t(name)} value={draft[key]} onChange={event => set(key, Number(event.target.value))}>
      {source.columns.map((column, index) => <option key={index} value={index}
        disabled={!column.mapping && draft[key] !== index}>{label(source, index)}</option>)}
    </select>
  </label>;

  const axisField=(name:string,key:'x'|'y')=><AxisField scope={panel.id} label={t(name)} value={draft[key]}
    onChange={field=>set(key,field)} allows={field=>!!source.columns[field]?.mapping}>
    {source.columns.map((column,index)=><option key={index} value={index} disabled={!column.mapping&&draft[key]!==index}>{label(source,index)}</option>)}
  </AxisField>;

  const science = (name: string, key: 'experiment' | 'xSeries' | 'ySeries' | 'xMethod' | 'yMethod') =>
    <label>{t(name)}<input value={draft[key]} maxLength={256} onChange={event => set(key, event.target.value)}/></label>;
  const measurement = (name: string, field: 'x' | 'y', series: 'xSeries' | 'ySeries') => <label>{t(name)}
    <select aria-label={t(name)} value={draft[series]} onChange={event => {
      const group = scalar?.group(event.target.value);
      if (group) setDraft(value => ({...value, [field]: group.field, [series]: group.id}));
    }}>
      {!draft[series] && <option value="">{t('Choose a measurement')}</option>}
      {scalar?.groups.map(group => <option key={group.id} value={group.id}
        disabled={group.id === draft[series === 'xSeries' ? 'ySeries' : 'xSeries']}>{group.label} ({group.samples})</option>)}
    </select>
  </label>;
  const schema=useMemo(()=>diskSchema(project,source),[project,source]);
  const table=useMemo(()=>({headers:source.columns.map(c=>c.name),rows:[] as string[][]}),[source]);
  const legacy=useMemo<TableQuery['filters']>(()=>{const [min,max]=numericRange(panel.settings);const field=schema.fields[panel.settings.field].ref;const base={field,upper:'',categories:[],lowerClosed:true,upperClosed:true,domain:'normalized' as const};return [...(min===null?[]:[{...base,operator:'gte' as const,value:String(min)}]),...(max===null?[]:[{...base,operator:'lte' as const,value:String(max)}])];},[schema,panel.settings.field,panel.settings.min,panel.settings.max]);
  const read=useCallback((q:TableQuery)=>diskQuery(project,schema,q),[project,schema]);
  const [origins,setOrigins]=useState<OriginRecord[]>();
  const pointChart = panel.kind === 'curve' || panel.kind === 'crossplot';
  const confirmed=panel.kind==='crossplot'?current:completed.current?.project===project&&completed.current.source===source?completed.current.panel.settings:undefined;
  const chartSettings=confirmed??current;
  const plottable=panel.kind==='crossplot'&&[chartSettings.x,chartSettings.y].every(field=>source.columns[field]?.mapping);
  const originGeneration=useRef(0);
  useEffect(()=>()=>{originGeneration.current++;},[project,source]);
  const inspect = async (targets:{ordinal:string;ref:string;field:number;measurement?:string}[]) => {
    const generation=++originGeneration.current;
    if(!targets.length){setOrigins([]);return;}
    const ordinals=[...new Set(targets.map(target=>target.ordinal))];
    try {
      const result=await project.query(
        'SELECT CAST(ordinal AS VARCHAR) AS ordinal,cells FROM studio_rows WHERE ordinal IN ('+
        ordinals.map(()=>'?::BIGINT').join(',')+')',ordinals,
      );
      if(generation!==originGeneration.current)return;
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
      if(generation===originGeneration.current)setOrigins([]);
    }
  };


  const input=useMemo(()=>panel.kind==='crossplot'?projectInput(project,source,chartSettings):undefined,[panel.kind,project,source,chartSettings]);
  const axisFields=useMemo(()=>source.columns.map(column=>({quantity:column.mapping?.quantity,unit:column.mapping?.analysisUnit})),[source]);
  const inspectPoint=(point:ProjectPoint)=>void inspect([
    {ordinal:point.xId,ref:point.xRef,field:chartSettings.x,measurement:point.xMeasurementRef},
    {ordinal:point.yId,ref:point.yRef,field:chartSettings.y,measurement:point.yMeasurementRef},
  ]);

  const controls=<form className="explorer-controls" onSubmit={event => {
      event.preventDefault();
      try {
        numericRange(draft);
        if (scalar && !bySample && ![draft.xSeries, draft.ySeries, draft.xMethod, draft.yMethod].every(value => value.trim()))
          throw new Error('Specify both analytical series and methods.');
        update({...draft, page: 0});
        setError('');
      } catch (error) { setError((error as Error).message); }
    }}>
      {scalar && <label>{t('Pair measurements')}
        <select aria-label={t('Pair measurements')} value={bySample ? 'sample' : 'experiment'} onChange={event => {
          const next = {...draft, experiment: '', xSeries: '', ySeries: '', xMethod: '', yMethod: ''};
          setBySample(event.target.value === 'sample');
          setDraft(event.target.value === 'sample' ? scalar.resolve(next) : next);
        }}>
          <option value="sample">{t('By sample')}</option>
          <option value="experiment">{t('Within one experiment step')}</option>
        </select></label>}
      {bySample ? <>{measurement('X measurement', 'x', 'xSeries')}{measurement('Y measurement', 'y', 'ySeries')}</> :
        pointChart ? <>{axisField('X field','x')}{axisField('Y field','y')}
        </> : <>
        {fields('Analysis field', 'field')}
        <label>{t('Minimum')}<input value={draft.min} onChange={event => set('min', event.target.value)}/></label>
        <label>{t('Maximum')}<input value={draft.max} onChange={event => set('max', event.target.value)}/></label>
        {panel.kind === 'histogram' && <label>{t('Bins')}<input type="number" min="1" max="100" required
          value={draft.bins} onChange={event => set('bins', Number(event.target.value))}/></label>}
      </>}
      {pointChart && source.observations && !bySample && <>
        {science('Experiment ID', 'experiment')}{science('X series ID', 'xSeries')}{science('Y series ID', 'ySeries')}
        {science('X method', 'xMethod')}{science('Y method', 'yMethod')}
        <label>{t('Replicate pairing')}<select aria-label={t('Replicate pairing')} value={draft.replicates}
          onChange={event => set('replicates', event.target.value === 'same-label' ? 'same-label' : 'unique')}>
          <option value="unique">{t('Unique pair only')}</option>
          <option value="same-label">{t('Match explicit replicate IDs')}</option>
        </select></label>
      </>}
      <Button type="submit" intent="primary" disabled={suspended}>{t('Apply settings')}</Button>
      {bySample && <p className="note">{t('Each point is one sample with exactly one measurement of each kind. The number of samples is in brackets.')}</p>}
    </form>;
  return <section className="project-analysis" data-testid={inactive?undefined:'project-panel-' + panel.kind}>
    {controls}
    {settingsTarget&&(panel.kind==='curve'||panel.kind==='histogram')&&
      createPortal(<div className="dock-chart-settings">{controls}</div>,settingsTarget)}
    {error && <Callout role="alert" intent="danger">{t(error)}
      {panel.kind!=='table'&&<Button small onClick={()=>setRetry(value=>value+1)}>{t('Retry')}</Button>}
    </Callout>}
    {panel.kind!=='table'&&loading && <Spinner size={24}/>}
    {panel.kind==='table'&&<TableView disk schema={schema} table={table} read={read} stream={(q,signal)=>streamDiskTable(project,schema,q,signal)} legacy={legacy} initialPage={current.page} onPage={page=>update({...current,page})} suspended={suspended} onSessionSettings={onSessionSettings} selected={selected} toggle={toggle} select={select} name={source.name} exportable={!source.id.startsWith('public:')} inspect={(ref,fields,ordinal)=>void inspect(fields.map(field=>({ref,field,ordinal}))) }/>}
    {origins&&<OriginDialog records={origins} onClose={()=>setOrigins(undefined)}/>}
    {confirmed&&result?.kind === 'histogram' && <Histogram result={result.data} title={label(source, chartSettings.field)}/>}
    {confirmed&&result?.kind==='chart'&&panel.kind==='curve'&&<Points result={result.data.points} more={result.data.more}
      x={label(source,chartSettings.x)} y={label(source,chartSettings.y)}
      selected={selected} toggle={toggle} inspect={inspectPoint}/>}
    {panel.kind==='crossplot'&&!plottable&&<Callout intent="primary">{t('Choose two fields with quantities and units for the axes. The source values are saved and shown in tables.')}</Callout>}
    {confirmed&&plottable&&<CrossplotView settingsTarget={settingsTarget} table={table} decimal="."
      input={input} axisSource={{id:panel.id,label:t('Crossplot'),fields:axisFields}}
      initialLogY={scalar?pairsBySample(chartSettings)&&!!scalar.group(chartSettings.ySeries)?.property.includes('permeability')
        :isPorosityPermeability(source.columns[chartSettings.x].mapping?.quantity,source.columns[chartSettings.y].mapping?.quantity)}
      initialX={chartSettings.x} initialY={chartSettings.y} selected={null} setSelected={()=>{}}
      disk={{project,source,settings:chartSettings,active:!inactive&&!suspended,id:panel.id,sessionSettings:onSessionSettings,
        exportable:!suspended&&!source.id.startsWith('public:'),
        origin:targets=>void inspect(targets),inspect:inspectPoint,selected,select:ids=>select?.(ids),update}}
    />}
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

function Points({result, more, x, y, selected, toggle, inspect}: {

  result: ProjectPoint[]; more: boolean; x: string; y: string;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select?:(ids:string[])=>void; inspect:(point:ProjectPoint)=>void;
}) {
  const t = useTranslation();
  const groups = useMemo(() => {
    const grouped = new Map<string, ProjectPoint[]>();
    for (const point of result) {
      const key = [point.branch, point.replicate].filter(Boolean).join(' · ');
      const group = grouped.get(key);
      if (group) group.push(point);
      else grouped.set(key, [point]);
    }
    return [...grouped];
  }, [result]);
  const option = useMemo<EChartsOption>(() => ({
    animation: false, tooltip: {trigger: 'item', renderMode: 'richText'},
    grid: {left: 75, right: 30, bottom: 65}, legend: {show: true},
    xAxis: {type: 'value', name: x, nameLocation: 'middle', nameGap: 42, scale: true},
    yAxis: {type: 'value', name: y, nameLocation: 'middle', nameGap: 55, scale: true},
    series: groups.map(([name, points]) => ({
      name, type: 'line' as const, symbolSize: 7,
      data: points.map(point => ({value: [point.x, point.y], itemStyle:
        selected.has(point.xRef) || selected.has(point.yRef) ? {color: '#b74512'} : undefined})),
    })),
  }), [groups, selected, x, y]);
  if (!result.length) return <p>{t('No analytical values match the current settings.')}</p>;
  return <>
    {more && <Callout intent="warning">{t('Point limit reached. Refine the query to see more detail.')}</Callout>}
    {<ChartSurface option={option} label={t('Curve plot')} onPoint={event => {
      const point = groups[event.seriesIndex ?? -1]?.[1][event.dataIndex ?? -1];
      if (point) toggle([...new Set([point.xRef, point.yRef])]);
    }}/>}
    <details><summary>{t('Measurement pairs')} ({result.length})</summary>
      <ol className="project-point-ids">
        {result.map(point => <li key={point.xId + ':' + point.yId} data-pair={point.xId + ':' + point.yId}>
          <button type="button" className="secondary" onKeyDown={event=>{if(event.key==='Enter'||event.key===' ')event.stopPropagation();}} onClick={()=>inspect(point)}>{point.xId} → {point.yId}</button>{point.branch && ' · ' + point.branch + ' · ' + point.step} · {point.x}, {point.y}
        </li>)}
      </ol>
    </details>
  </>;
}
