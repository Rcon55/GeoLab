import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useAxisLink,type AxisUnit} from '../workspace/AxisLinks';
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
import {projectMarginals,streamProjectPairs,type ProjectPoint} from './queries';
import PairExport from '../visualization/PairExport';
import AxisField from '../visualization/AxisField';
import AxisUnitPicker,{displayedAxisLabel,displayedAxisUnit} from '../visualization/AxisUnitPicker';
import {combineSelection,type SelectionOperation} from '../../../../src/geolab/crossplot_query';
import {useDetachedWindow} from '../visualization/useDetachedWindow';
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

export function ProjectPanel({project, source, panel, update, selected, toggle, select, suspended, inactive, initialResult,onSessionSettings,settingsTarget}: {
  project: StudioProject; source: LocalProjectSource; panel: Definition; update: (settings: PanelSettings) => void;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select?:(ids:string[])=>void; suspended: boolean; inactive?:boolean; onSessionSettings?:(dirty:boolean)=>void; initialResult?: PanelResult; settingsTarget?:HTMLElement;
}) {
  const t = useTranslation();
  const [draft, setDraft] = useState(panel.settings);
  const [result, setResult] = useState(initialResult);
  const [error, setError] = useState('');
  const [loading,setLoading]=useState(!initialResult);
  const [retry,setRetry]=useState(0);
  const completed = useRef(initialResult ? {project, source, panel} : undefined);
  useEffect(() => {
    if (panel.kind==='table'||suspended || (completed.current?.project === project &&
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
  const swapAxes=()=>setDraft(value=>({...value,x:value.y,y:value.x,xSeries:value.ySeries,ySeries:value.xSeries,xMethod:value.yMethod,yMethod:value.xMethod}));
  const science = (name: string, key: 'experiment' | 'xSeries' | 'ySeries' | 'xMethod' | 'yMethod') =>
    <label>{t(name)}<input value={draft[key]} maxLength={256} onChange={event => set(key, event.target.value)}/></label>;
  const schema=useMemo(()=>diskSchema(project,source),[project,source]);
  const table=useMemo(()=>({headers:source.columns.map(c=>c.name),rows:[] as string[][]}),[source]);
  const legacy=useMemo<TableQuery['filters']>(()=>{const [min,max]=numericRange(panel.settings);const field=schema.fields[panel.settings.field].ref;const base={field,upper:'',categories:[],lowerClosed:true,upperClosed:true,domain:'normalized' as const};return [...(min===null?[]:[{...base,operator:'gte' as const,value:String(min)}]),...(max===null?[]:[{...base,operator:'lte' as const,value:String(max)}])];},[schema,panel.settings.field,panel.settings.min,panel.settings.max]);
  const read=useCallback((q:TableQuery)=>diskQuery(project,schema,q),[project,schema]);
  const [origins,setOrigins]=useState<OriginRecord[]>();
  const pointChart = panel.kind === 'curve' || panel.kind === 'crossplot';
  const current = panel.settings;
  const confirmed=completed.current?.project===project&&completed.current.source===source?completed.current.panel.settings:undefined;
  const chartSettings=confirmed??current;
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
      {pointChart ? <>{axisField('X field','x')}{axisField('Y field','y')}
        {panel.kind==='crossplot'&&<Button small type="button" onClick={swapAxes}>{t('Swap X and Y')}</Button>}</> : <>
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
    {error && <Callout role="alert" intent="danger">{t(error)}
      {panel.kind!=='table'&&<Button small onClick={()=>setRetry(value=>value+1)}>{t('Retry')}</Button>}
    </Callout>}
    {panel.kind!=='table'&&loading && <Spinner size={24}/>}
    {panel.kind==='table'&&<TableView disk schema={schema} table={table} read={read} stream={(q,signal)=>streamDiskTable(project,schema,q,signal)} legacy={legacy} initialPage={current.page} onPage={page=>update({...current,page})} suspended={suspended} onSessionSettings={onSessionSettings} selected={selected} toggle={toggle} select={select} exportable={!source.id.startsWith('public:')} inspect={(ref,fields,ordinal)=>void inspect(fields.map(field=>({ref,field,ordinal}))) }/>}
    {origins&&<OriginDialog records={origins} onClose={()=>setOrigins(undefined)}/>}
    {confirmed&&result?.kind === 'histogram' && <Histogram result={result.data} title={label(source, chartSettings.field)}/>}
    {result?.kind==='chart'&&panel.kind==='crossplot'&&<output data-testid="crossplot-pair-count">
      {result.data.points.length} / {result.data.total} {t('eligible pairs')}
    </output>}
    {confirmed&&result?.kind === 'chart' && <Points result={result.data.points} more={result.data.more} curve={panel.kind === 'curve'}
      x={label(source, chartSettings.x)} y={label(source, chartSettings.y)}
      shared={{project,source,settings:chartSettings,extent:result.data.extent,active:!inactive,exportable:!suspended&&completed.current?.panel===panel&&!source.id.startsWith('public:'),id:panel.id,sessionSettings:onSessionSettings,target:settingsTarget,x:{quantity:source.columns[chartSettings.x]?.mapping?.quantity,unit:source.columns[chartSettings.x]?.mapping?.analysisUnit},
        y:{quantity:source.columns[chartSettings.y]?.mapping?.quantity,unit:source.columns[chartSettings.y]?.mapping?.analysisUnit}}}
      selected={selected} toggle={toggle} select={select} inspect={point=>void inspect([
        {ordinal:point.xId,ref:point.xRef,field:chartSettings.x,measurement:point.xMeasurementRef},
        {ordinal:point.yId,ref:point.yRef,field:chartSettings.y,measurement:point.yMeasurementRef},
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

type SharedSettings={project:StudioProject;source:LocalProjectSource;settings:PanelSettings;
  extent?:{x:number[];y:number[]};active:boolean;exportable:boolean;id:string;sessionSettings?:(dirty:boolean)=>void;target?:HTMLElement;x:AxisUnit;y:AxisUnit};

function Points({result, more, curve, x, y, selected, toggle, select, inspect,shared}: {
  result: ProjectPoint[]; more: boolean; curve: boolean; x: string; y: string;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select?:(ids:string[])=>void; inspect:(point:ProjectPoint)=>void; shared:SharedSettings;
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
    }}/>:<FileScatter result={result} x={x} y={y} selected={selected} toggle={toggle} select={select} shared={shared}/>}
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
function FileScatter({result,x,y,selected,toggle,select,shared}:{result:ProjectPoint[];x:string;y:string;selected:ReadonlySet<string>;toggle:(ids:string[])=>void;select?:(ids:string[])=>void;shared:SharedSettings}){
  const t=useTranslation();
  const [xScale,setXScale]=useState<Scale>('linear'),[yScale,setYScale]=useState<Scale>('linear');
  const [xUnit,setXUnit]=useState(''),[yUnit,setYUnit]=useState('');
  const xDisplay=displayedAxisUnit(shared.x,xUnit),yDisplay=displayedAxisUnit(shared.y,yUnit);
  const xLabel=displayedAxisLabel(x,xDisplay),yLabel=displayedAxisLabel(y,yDisplay);
  const values=useMemo(()=>result.map(point=>({...point,x:point.x*xDisplay.factor,y:point.y*yDisplay.factor})),[result,xDisplay.factor,yDisplay.factor]);

  const [xBounds,setXBounds]=useState<Bounds|null>(null),[yBounds,setYBounds]=useState<Bounds|null>(null);
  const linkX=useAxisLink(shared.id+'-x',t('Crossplot')+' · X · '+xLabel,xDisplay,xScale,setXBounds);
  const linkY=useAxisLink(shared.id+'-y',t('Crossplot')+' · Y · '+yLabel,yDisplay,yScale,setYBounds);

  const [histX,setHistX]=useState(false),[histY,setHistY]=useState(false);
  const [bins,setBins]=useState(20),[density,setDensity]=useState(false);
  const [marginals,setMarginals]=useState<Awaited<ReturnType<typeof projectMarginals>>>();
  const [marginalError,setMarginalError]=useState('');
  const [inverseX,setInverseX]=useState(false),[inverseY,setInverseY]=useState(false);
  const [prior,setPrior]=useState<{x:Bounds|null;y:Bounds|null}>();
  const [operation,setOperation]=useState<SelectionOperation>('replace');
  const detached=useDetachedWindow(t('GeoLab — Crossplot'));
  const changesAreSessionOnly=Boolean(xScale==='log'||yScale==='log'||xBounds||yBounds||inverseX||inverseY||xUnit||yUnit||operation!=='replace'||histX||histY||density||bins!==20);
  useEffect(()=>{shared.sessionSettings?.(changesAreSessionOnly);},[shared.sessionSettings,changesAreSessionOnly]);

  const automaticX=useMemo(()=>autoBounds(xScale==='linear'&&shared.extent?shared.extent.x.map(value=>value*xDisplay.factor):values.map(point=>point.x),xScale),[values,xScale,shared.extent,xDisplay.factor]);
  const automaticY=useMemo(()=>autoBounds(yScale==='linear'&&shared.extent?shared.extent.y.map(value=>value*yDisplay.factor):values.map(point=>point.y),yScale),[values,yScale,shared.extent,yDisplay.factor]);
  const bx=xBounds??automaticX,by=yBounds??automaticY;
  const {project,source,settings:querySettings,active}=shared;
  useEffect(()=>{
    if(!active||(!histX&&!histY))return;
    let live=true;
    setMarginals(undefined);
    setMarginalError('');
    const original=(bounds:Bounds,factor:number)=>({min:bounds.min/factor,max:bounds.max/factor});
    const convert=(axis:NonNullable<typeof marginals>['x'],factor:number)=>
      axis.map(bin=>({...bin,lower:bin.lower*factor,upper:bin.upper*factor}));
    void projectMarginals(project,source,querySettings,{x:original(bx,xDisplay.factor),y:original(by,yDisplay.factor)},xScale,yScale,bins)
      .then(value=>{if(live)setMarginals({...value,x:convert(value.x,xDisplay.factor),y:convert(value.y,yDisplay.factor)});},
        error=>{if(live)setMarginalError(String(error.message??error));});
    return ()=>{live=false;};
  },[project,source,querySettings,active,bx,by,xScale,yScale,bins,histX,histY,xDisplay.factor,yDisplay.factor]);
  const distribution=useMemo(()=>{
    if(!marginals||!density||!marginals.count)return marginals;
    const normalize=(axis:typeof marginals.x)=>axis.map(bin=>({...bin,count:bin.count/marginals.count/(bin.upper-bin.lower)}));
    return {...marginals,x:normalize(marginals.x),y:normalize(marginals.y)};
  },[marginals,density]);
  const series=useMemo(()=>[{id:'project-pairs',name:'Samples',points:values.flatMap((point,rowId)=>inBounds(point.x,bx)&&inBounds(point.y,by)?[{x:point.x,y:point.y,rowId}]:[])}],[values,bx,by]);
  const selection=useMemo(()=>result.flatMap((point,index)=>selected.has(point.xRef)||selected.has(point.yRef)?[index]:[]),[result,selected]);
  const refs=(indices:number[])=>[...new Set(indices.flatMap(index=>{const point=result[index];return point?[point.xRef,point.yRef]:[];}))];
  const setView=(nextX:Bounds|null,nextY:Bounds|null)=>{
    setPrior({x:xBounds,y:yBounds});setXBounds(nextX);setYBounds(nextY);
    if(nextX!==xBounds)linkX.publish(nextX);
    if(nextY!==yBounds)linkY.publish(nextY);
  };
  const settings=<div className="dock-chart-settings"><section data-inspector-section="Axes">
    <AxisUnitPicker axis="X" meta={shared.x} value={xDisplay.unit??''} onChange={unit=>{setXUnit(unit);setXBounds(null);setPrior(undefined);}}/>
    <AxisUnitPicker axis="Y" meta={shared.y} value={yDisplay.unit??''} onChange={unit=>{setYUnit(unit);setYBounds(null);setPrior(undefined);}}/>
    <div className="dock-controls">
      <label><input type="checkbox" checked={xScale==='log'} onChange={event=>{setXScale(event.target.checked?'log':'linear');setXBounds(null);setPrior(undefined);}}/>{t('Log X')}</label>
      <label><input type="checkbox" checked={yScale==='log'} onChange={event=>{setYScale(event.target.checked?'log':'linear');setYBounds(null);setPrior(undefined);}}/>{t('Log Y')}</label>
      <label><input type="checkbox" checked={inverseX} onChange={event=>setInverseX(event.target.checked)}/>{t(' Reverse X')}</label>
      <label><input type="checkbox" checked={inverseY} onChange={event=>setInverseY(event.target.checked)}/>{t(' Reverse Y')}</label>
    </div>
    <ScalePanel x={{name:'X',label:xLabel,scale:xScale,automatic:automaticX,manual:xBounds,onChange:bounds=>setView(bounds,yBounds)}}
      y={{name:'Y',label:yLabel,scale:yScale,automatic:automaticY,manual:yBounds,onChange:bounds=>setView(xBounds,bounds)}}
      histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>
    <label>{t('Bins')}<input type="number" min={1} max={100} value={bins} onChange={event=>{
      const value=Number(event.target.value);if(Number.isInteger(value)&&value>=1&&value<=100)setBins(value);
    }}/></label>
    <label><input type="checkbox" checked={density} onChange={event=>setDensity(event.target.checked)}/>{t('Marginal density')}</label>
    </section><section data-inspector-section="Links">{linkX.control}{linkY.control}</section></div>;
  const graph=<>
    <div className="dock-controls">
      <label>{t('Selection operation')}<select value={operation} onChange={event=>setOperation(event.target.value as SelectionOperation)}>
        {Object.entries({replace:'Replace selection',union:'Add to selection',intersect:'Intersect selection',subtract:'Subtract from selection'}).map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}
      </select></label>
      <Button small disabled={!selection.length} onClick={()=>{
        const points=selection.map(index=>values[index]);setView(autoBounds(points.map(p=>p.x),xScale),autoBounds(points.map(p=>p.y),yScale));
      }}>{t('Fit selection')}</Button>
      <Button small disabled={!prior} onClick={()=>{if(prior){setView(prior.x,prior.y);setPrior(undefined);}}}>{t('Previous scale')}</Button>
      {shared.exportable&&<PairExport manifest={{source:project.sourceRevision,revision:'original',
        x:{field:querySettings.x,unit:shared.x.unit,scale:xScale,displayUnit:xDisplay.unit},
        y:{field:querySettings.y,unit:shared.y.unit,scale:yScale,displayUnit:yDisplay.unit},
        settings:querySettings,scope:'eligible-pairs'}}
        rows={signal=>streamProjectPairs(project,source,querySettings,{x:xScale,y:yScale},signal)}/>}

    </div>
    <ScatterChart label={t('Crossplot')} series={series} seriesStyles={emptySeriesStyles} fullMarginals={distribution}
      config={{x:{label:xLabel,scale:xScale,inverse:inverseX,...bx},y:{label:yLabel,scale:yScale,inverse:inverseY,...by},markerSize:7,opacity:.8,histX:histX&&!!distribution,histY:histY&&!!distribution}}
      selected={selection} onSelection={indices=>{if(indices!==null||operation==='replace')select?.(combineSelection([...selected],refs(indices??[]),operation));}}
      onTogglePoint={index=>operation==='replace'?toggle(refs([index])):select?.(combineSelection([...selected],refs([index]),operation))}/>
    {distribution&&(histX||histY)&&<p className="note">{t('Marginal denominator')} {distribution.count}</p>}
    {marginalError&&<Callout role="alert" intent="danger">{t(marginalError)}</Callout>}
  </>;
  return <>
    {shared.target?createPortal(settings,shared.target):settings}
    {!detached.target?<><Button small onClick={detached.detach}>{t('Open in separate window ↗')}</Button>{graph}</>:
      <Button small onClick={detached.dock}>{t('Return chart here')}</Button>}
    {detached.error&&<Callout role="alert" intent="danger">{t(detached.error)}</Callout>}
    {detached.target&&createPortal(<div className="chart-popout"><Button onClick={detached.dock}>{t('Return to workspace')}</Button>{settings}{graph}</div>,detached.target)}
  </>;
}
