import {baseQuantity} from '../../../../src/geolab/units/dictionary.ts';
import {countLabel,fillMessage,useLanguage,useTranslation} from "../i18n";
import {createContext,useContext,useCallback,useEffect,useLayoutEffect,useRef,useState,useMemo,useId} from 'react';
import type {CSSProperties} from 'react';
import {AxisLinks} from './AxisLinks';
import {publishedInput,publishedPair} from '../visualization/crossplotSource';
import {measurementGroups,pairGroups} from '../scientificQuery';
import type {Group} from '../scientificQuery';
import {firstChart} from '../visualization/firstChart';
import {memorySchema,memoryRecords} from './tableAdapter';
import {ChartSettingsBlock,ChartSettingsButton,ChartSettingsProvider,useChartSettingsHost} from './ChartInspector';
import {Button,Callout,Menu,MenuDivider,MenuItem,Popover,Tag} from '@blueprintjs/core';
import {DockviewReact,themeDark,themeLight,type DockviewApi,type DockviewReadyEvent,type DockviewWillDropEvent,type DockviewWillShowOverlayLocationEvent,type IDockviewHeaderActionsProps,type IDockviewPanelProps,type IDockviewPanelHeaderProps} from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import './workspace.css';
import type {Table,Decimal} from '../data';
import {numberCell} from '../data';
import type {QueryInput} from '../scientificQuery';
import Crossplot from '../visualization/Crossplot';
import CurvePlot from '../CurvePlot';
import TablePanel from './TablePanel';
import {CategoriesOffContext,SelectionActions,WorkspaceSelection,useWorkspaceSelection,useScientificSelection} from './WorkspaceSelection';
import MissingFields from '../visualization/MissingFields';
import {useKept} from '../visualization/useKept';
import {forgetAxes,missingFields,saveSettings,settingsChanged} from './chartSettings';
import type {FieldName,KeptSettings} from './chartSettings';
import {baseSource,chartName,chartsOn,chartTitles,findChart,isChartTab,isModel,pickingSourceId,readModelSource,setOwner} from './screens';
import {layeringName} from '../picking/layering';
import type {Layering} from '../picking/layering';
import type {ReadingChart} from '../picking/readingTable';
import type {ChartKind as Kind,ChartObject,Screen} from './screens';
import {MAX_AREAS,areaOf,areasOf,emptyLayout,flatten,joinTab,neighbour,sameAreas,splitTab,tabsOf} from './layout';
import type {Layout,Side} from './layout';
import {mergeNarrow,readLayout,writeLayout} from './dockLayout';
import {chartTitles as titles} from './screens';
import type {Row} from '../databaseQuery';
import type {RowRef,RelationIndex} from '../../../../src/geolab/identity';
import {localMeasurementRef} from '../../../../src/geolab/identity';
import {sampleIdentity} from '../scientificIdentity';
import type {Curve} from '../curveModel';
import type {IdentifiedTable} from './relations';
import OriginDialog,{localOrigins,observationOrigins} from './OriginDialog';
import type {OriginRecord} from './OriginDialog';
import type {CorrectionControls} from './TableView';
import {ComparisonPanel,HistogramPanel,PanelDataBar,PanelDataContext,scientificColumns,usePanelSeries} from './PanelData';
import type {AnalysisSources,AxisKeys} from './PanelData';
import SubsetConditions from './SubsetConditions';
import {useSession} from './dataSession';
import {MAX_SERIES,chartSeries,checkSubset,isDetached,viewOf} from './viewSets';
import {checkedRows,groupField,restrictTable,sampleField,sourceRows,subsetScope,toSubsetFilters} from '../subsets';
import type {AnalysisSource,Subset,SubsetFilter} from '../subsets';
import type {Filter} from '../explorerData';
import type {PlotLine} from '../models/modelTables';
import type {ValueLine} from '../models/shaleModel';
import ModelPanel from '../models/ModelPanel';
import {chainOf} from '../models/chainModel';
import PorosityPanel from '../models/PorosityPanel';
import SaturationPanel from '../models/SaturationPanel';
import NmrPanel from '../models/NmrPanel';
import CalculatorPanel from '../calculator/CalculatorPanel';
import JointPanel from '../models/JointPanel';
import ChainPanel from '../models/ChainPanel';
import RelativePanel from '../models/RelativePanel';
import PermeabilityLogPanel from '../models/PermeabilityLogPanel';
import PermeabilityPanel from '../models/PermeabilityPanel';
import ShalePanel from '../models/ShalePanel';
import {useModelContext} from '../models/useModels';
import TracksPanel from '../logs/TracksPanel';
import type {LogSource} from '../logs/logSource';
import {hasSampleTable} from '../logs/sampleTable';
import type {AxisView} from '../visualization/Crossplot';

export type PanelSource={id:string;name?:string;table:Table|null;decimal:Decimal;scientific?:QueryInput;initialLogY?:boolean;rowIds:readonly RowRef[];local?:IdentifiedTable;references?:{sample:string;measurements:Row[]}[];curveRevision?:string;original?:IdentifiedTable;revision?:string;corrections?:CorrectionControls;versions?:string[];resolveRevision?:(revision:string)=>{local:IdentifiedTable;scientific?:QueryInput};
 /** The rows are calculated by a model. */model?:{id:string;outdated:boolean;lines:readonly PlotLine[];/** Constants of the model over a histogram. */marks?:readonly ValueLine[];describe?:object;origins?:(row:number)=>OriginRecord[];/** Rows that no model made: beds with their readings, or samples of a log file. */origin?:'beds'|'samples';note?:string}};
/** A screen and everything its charts can take data from. */
type ScreenData={screen:Screen;visible:boolean;sourceOf:(id:string)=>PanelSource|undefined;sources:AnalysisSources;logs:readonly LogSource[];/** Its charts show more than one dataset. */several:boolean};
const ScreenContext=createContext<ScreenData|null>(null);
const useScreen=()=>useContext(ScreenContext)!;
const crossplotSections=['Data','Axes','Layers','Appearance','Links'] as const;
function numericColumns(table:Table,decimal:Decimal){return table.headers.map((_,i)=>i).filter(i=>table.rows.some(row=>numberCell(row[i]??'',decimal)!==null));}
function AxisChoice({headers,columns,choose,missing}:{/** The chart had axes before. */missing?:boolean;headers:readonly string[];columns:number[];choose:(x:number,y:number)=>void}){
 const t=useTranslation();
 const [x,setX]=useState(''),[y,setY]=useState('');
 const select=(label:string,value:string,change:(value:string)=>void)=><label>{t(label)}<select value={value} onChange={event=>change(event.target.value)}>
  <option value="">{t('Choose column')}</option>{columns.map(index=><option key={index} value={index}>{headers[index]}</option>)}</select></label>;
 return <form className="explorer-controls" onSubmit={event=>{event.preventDefault();choose(Number(x),Number(y));}}>
  <p className="axis-choice-text"><strong>{t('Choose the chart axes')}</strong>{!missing&&<br/>}{!missing&&t(columns.length?'Quantities are not declared for this table, so the axes are not chosen automatically. The table itself is available in a new tab.':'There are no numeric columns for a chart. The table itself is available in a new tab.')}</p>
  {columns.length>0&&<>{select('X axis',x,setX)}{select('Y axis',y,setY)}<button disabled={!x||!y}>{t('Build chart')}</button></>}
 </form>;
}
type PublishedPair={groups:Group[];x:Group;y:Group};
/** Every published crossplot chooses its own pair of measurement groups. */
function usePublishedPair(source:PanelSource|undefined,enabled:boolean,kept:KeptSettings){
 const data=enabled&&!source?.local?source?.scientific:undefined;
 const groups=useMemo(()=>data?measurementGroups(data).groups:[],[data]);
 const [chosen,setChosen]=useKept<{x:string;y:string}|undefined>(kept,'pair',undefined);
 const references=source?.references;
 const pair=useMemo<PublishedPair|undefined>(()=>{
  if(groups.length<2)return;
  const x=groups.find(group=>group.key===chosen?.x),y=groups.find(group=>group.key===chosen?.y);
  if(x&&y)return {groups,x,y};
  return references?.length?{groups,...publishedPair(groups,references)}:{groups,x:groups[0],y:groups[1]};
 },[groups,chosen,references]);
 const paired=useMemo(()=>{
  if(!data||!pair||!chosen&&references?.length)return;
  const pairs=pairGroups(data.samples,pair.x,pair.y);
  return {table:pairs.paired?pairs.table:null,references:pairs.references,rowIds:pairs.references.map(reference=>reference.sample)};
 },[data,pair,chosen,references]);
 return {pair,paired,chosen,choose:(x:string,y:string)=>setChosen({x,y})};
}
function PairControls({pair,swapped=false,choose,labels=['X axis','Y axis']}:{labels?:[string,string];pair:PublishedPair;swapped?:boolean;choose:(x:string,y:string)=>void}){
 const t=useTranslation();
 const x=swapped?pair.y:pair.x,y=swapped?pair.x:pair.y;
 // Choosing the measurement of the other axis exchanges the two.
 const select=(label:string,own:Group,other:Group,change:(own:string,other:string)=>void)=><label>{t(label)}<select value={own.key} title={own.label}
  onChange={event=>change(event.target.value,event.target.value===other.key?own.key:other.key)}>
  {pair.groups.map(group=><option key={group.key} value={group.key}>{group.label} ({group.sampleCount})</option>)}</select></label>;
 return <>{select(labels[0],x,y,choose)}{select(labels[1],y,x,(own,other)=>choose(other,own))}</>;
}
function CrossplotPanel({lines,kept,missing,onlySeries,view,onAxes,pairControls,table,decimal,initialLogY,settingsTarget,rowIds,onInspect,exportSource,axisSource,input}:{lines?:readonly PlotLine[];kept:KeptSettings;/** Names of axis fields that the data no longer has. */missing:readonly string[];onlySeries?:React.ComponentProps<typeof Crossplot>['onlySeries'];view?:{x:number;y:number;logX:boolean;logY:boolean};onAxes:(axes:AxisView)=>void;pairControls?:React.ComponentProps<typeof Crossplot>['pairControls'];input?:React.ComponentProps<typeof Crossplot>["input"];axisSource?:React.ComponentProps<typeof Crossplot>['axisSource'];exportSource?:React.ComponentProps<typeof Crossplot>['exportSource'];table:Table;decimal:Decimal;initialLogY?:boolean;settingsTarget:HTMLElement;rowIds:readonly string[];onInspect:(row:number,fields:number[])=>void}){
 const selection=useWorkspaceSelection(rowIds)!;
 const columns=useMemo(()=>numericColumns(table,decimal),[table,decimal]);
 // Published pairs always occupy the first two columns.
 const suggested=missing.length?undefined:view??(input?.scalar?{x:0,y:1,logY:initialLogY??false}:firstChart(input?.schema.fields.map(field=>field.quantity)??[]));
 const [axes,setAxes]=useState(suggested);
 // Units declared later complete the choice. A chart on screen keeps its own axes.
 if(!axes&&suggested)setAxes(suggested);
 if(!axes)return <><MissingFields names={missing}/><AxisChoice missing={missing.length>0} headers={table.headers} columns={columns} choose={(x,y)=>{setAxes({x,y,logY:false});settingsChanged();}}/></>;
 return <Crossplot lines={lines} kept={kept} onlySeries={onlySeries} initialLogX={view?.logX} onAxes={onAxes} pairControls={pairControls} input={input} settingsTarget={settingsTarget} table={table} decimal={decimal} initialX={axes.x} initialY={axes.y} initialLogY={axes.logY} anchors={selection.anchors} selected={selection.selected} setSelected={selection.setSelected} rowCategories={selection.categoriesByRow} onTogglePoint={selection.toggleRow} onInspect={onInspect} exportSource={exportSource} axisSource={axisSource}/>;
}
const firstField=(source?:AnalysisSource)=>source&&subsetScope(source)?.schema.fields[0].ref||'';
const initialGroup=(fields:readonly {quantity?:string;unit?:string}[])=>{
 const porosity=fields.findIndex(field=>baseQuantity(field.quantity)==='porosity_fraction');
 return porosity>=0?porosity:Math.max(0,fields.findIndex(field=>field.unit));
};
function LinkedCurvePanel({kept,source,settingsTarget,inspect,rows}:{kept:KeptSettings;/** Rows of the checked subsets. */rows?:ReadonlySet<string>;source:PanelSource;settingsTarget:HTMLElement;inspect:(rows:Row[])=>void}){
 const selection=useScientificSelection();
 function curveRefs(curve:Curve):string[]{
  const rows=curve.points.flatMap(point=>[point.x?.row_ref,point.y?.row_ref]).filter((ref):ref is string=>typeof ref==='string');
  return rows.length?[...new Set(rows)]:[sampleIdentity({dataset_id:curve.datasetId??null,version:curve.version??null,sample_id:curve.sampleId})];
 }
 return <CurvePlot kept={kept} key={source.curveRevision??source.id} settingsTarget={settingsTarget} data={source.scientific!} embedded within={rows&&(curve=>curveRefs(curve).some(id=>rows.has(id)))} linked={selection?{selected:selection.selected,references:curveRefs,select:selection.setSelected,inspect:point=>inspect([point.x,point.y].filter((row):row is Row=>!!row))}:undefined}/>;
}
const print=(chart:ChartObject|undefined)=>chart&&JSON.stringify(saveSettings(chart.settings));
/** A deleted chart leaves the session a moment before its tab closes. */
function Panel({api}:IDockviewPanelProps){
 const {charts}=useSession(),chart=findChart(charts,api.id),{visible,screen,sourceOf}=useScreen();
 // Lines of a calculation come and go. A chart keeps its choices by field, so it reads them again for other columns.
 const columns=chart&&!isModel(chart)&&chart.kind!=='tracks'&&findChart(charts,readModelSource(chart.sourceId)?.model)?.kind==='calculator'?sourceOf(chart.sourceId)?.local?.identity.fields.join():'';
 // Another screen can change the same chart while this one is hidden. Then it is read again.
 const hidden=useRef<string>(undefined),latest=useRef(chart);
 latest.current=chart;
 const [revision,setRevision]=useState(0);
 useLayoutEffect(()=>{
  if(!visible){hidden.current=print(latest.current);return;}
  if(hidden.current!==undefined&&hidden.current!==print(latest.current))setRevision(previous=>previous+1);
  hidden.current=undefined;
 },[visible]);
 if(chart&&isModel(chart)){const Page=chart.kind==='shale'?ShalePanel:chart.kind==='porosity'?PorosityPanel:chart.kind==='saturation'?SaturationPanel:chart.kind==='permeability'?PermeabilityPanel:chart.kind==='permeabilityLog'?PermeabilityLogPanel:chart.kind==='nmrPermeability'?NmrPanel:chart.kind==='relativePermeability'?RelativePanel:chart.kind==='chain'?ChainPanel:chart.kind==='joint'?JointPanel:chart.kind==='calculator'?CalculatorPanel:ModelPanel;return <Page key={revision} id={api.id} visible={visible} screen={screen.id}/>;}
 return chart?chart.kind==='tracks'?<LogsPanel key={revision} api={api} chart={chart}/>:<ChartPanel key={revision+(columns??'')} api={api} chart={chart}/>:null;
}
function ChartPanel({api,chart}:Pick<IDockviewPanelProps,'api'>&{chart:ChartObject}){
 const {t,language}=useLanguage();
 const {screen,sourceOf,sources,several}=useScreen();
 const {sourceId,kind,settings:kept}=chart;
 const currentSource=sourceOf(sourceId);
 const [pinned,setPinned]=useKept(kept,'revision','');
 const pinnedData=useMemo(()=>pinned&&currentSource?.versions?.includes(pinned)?currentSource.resolveRevision?.(pinned):undefined,[pinned,currentSource?.original,currentSource?.revision]);
 const baseSource=pinnedData&&currentSource?{...currentSource,...pinnedData,table:pinnedData.local.table,revision:pinned,corrections:undefined}:currentSource;
 const [origins,setOrigins]=useState<OriginRecord[]>();
 const {pair,paired,chosen,choose}=usePublishedPair(baseSource,kind==='crossplot'||kind==='table',kept);
 const pairedSource=baseSource&&paired?{...baseSource,...paired}:baseSource;
 const session=useSession(),absent=session.missing.find(item=>item.id===sourceId);
 const {createSubset}=useContext(PanelDataContext)!;
 const target=useMemo(()=>({screen:screen.id,panel:setOwner(chart)}),[screen.id,chart.id,sourceId]);
 const choices=usePanelSeries(target,sourceId);
 const view=viewOf(session.views,target),detached=isDetached(session.views,target);
 const checked=useMemo(()=>choices.flatMap(item=>session.subsets.find(subset=>subset.id===item.id)??[]),[choices,session.subsets]);
 const members=useMemo(()=>checkedRows(baseSource,checked),[baseSource?.local,baseSource?.scientific,checked]);
 // Checked for another table of this screen.
 const calculated=currentSource?.model,elsewhere=!calculated&&!checked.length&&view.subsets.length>0;
 const local=pairedSource?.local,original=pairedSource?.original,table=pairedSource?.table,references=pairedSource?.references,rowIds=pairedSource?.rowIds;
 // A subset narrows the rows of a panel. The source keeps its revision, identities and corrections.
 const restricted=useMemo(()=>{
  if(!members||!rowIds)return;
  const {ids}=members,keep=<T,>(values:readonly T[])=>values.filter((_,index)=>ids.has(rowIds[index]));
  const rows=table&&{headers:table.headers,rows:keep(table.rows)};
  return {table:rows&&(local||rows.rows.length)?rows:null,rowIds:keep(rowIds),references:references&&keep(references),
   local:local&&restrictTable(local,ids),original:original&&restrictTable(original,ids),
   scientific:pairedSource?.scientific&&!local?{...pairedSource.scientific,samples:pairedSource.scientific.samples.filter(sample=>ids.has(sampleIdentity(sample)))}:pairedSource?.scientific};
 },[members,local,original,table,references,rowIds,pairedSource?.scientific]);
 const source=pairedSource&&restricted&&kind!=='curve'?{...pairedSource,...restricted}:pairedSource;
 const [axes,setAxes]=useKept<AxisKeys|undefined>(kept,'axes',undefined);
 // The table of another pair has other columns, so it starts anew.
 const choosePair=(x:string,y:string)=>{if(kind==='table')kept.clear();else{forgetAxes(kept);setAxes(undefined);}choose(x,y);};
 const fields=useMemo<FieldName[]|undefined>(()=>local?local.identity.fields.map((ref,index)=>({ref,name:local.table.headers[index]})):
  pair?.groups.map(({key,label})=>({ref:key,name:label})),[local?.identity.fields,local?.table.headers,pair?.groups]);
 const shownAxes=kind==='table'?chosen:axes;
 const axisX=shownAxes?.x,axisY=shownAxes?.y;
 // Names are kept beside the axes, because a field that is gone has no other name.
 useEffect(()=>{
  const names=[axisX,axisY].flatMap(ref=>{const field=fields?.find(item=>item.ref===ref);return field?{field:field.ref,name:field.name}:[];});
  if(names.length===2)kept.set('axisNames',names);
 },[axisX,axisY,fields,kept]);
 const missing=useMemo(()=>!fields||!axisX?[]:fields.some(item=>item.ref===axisX)&&fields.some(item=>item.ref===axisY)?[]:
  missingFields(new Map((kept.get('axisNames') as unknown[]|undefined)?.map((item,index)=>[String(index),item])),['0','1'],fields),[fields,axisX,axisY,kept]);
 const onAxes=useCallback(({x,y,logX,logY}:AxisView)=>{
  const keys=local?[local.identity.fields[x],local.identity.fields[y]]:pair?[x>y?pair.y.key:pair.x.key,x>y?pair.x.key:pair.y.key]:undefined;
  if(keys)setAxes(previous=>previous?.x===keys[0]&&previous.y===keys[1]&&previous.logX===logX&&previous.logY===logY?previous:{x:keys[0],y:keys[1],logX,logY});
 },[local?.identity.fields,pair]);
 const comparing=kind==='crossplot'&&choices.length>1&&!!axes&&!missing.length;
 const own=useMemo<AnalysisSource|undefined>(()=>baseSource&&{id:sourceId,name:sources.find(item=>item.id===sourceId)?.name??baseSource.name??'',
  kind:baseSource.local?'local':'public',local:baseSource.local,original:baseSource.original,scientific:baseSource.local?undefined:baseSource.scientific},[sourceId,sources,baseSource?.name,baseSource?.local,baseSource?.original,baseSource?.scientific]);
 // Comparison and single view continue from each other's axes.
 useEffect(()=>{if(comparing&&pair&&(pair.x.key!==axes.x||pair.y.key!==axes.y))choose(axes.x,axes.y);},[comparing,pair,axes]);
 const continued=!axes?undefined:local?{x:local.identity.fields.indexOf(axes.x),y:local.identity.fields.indexOf(axes.y),logX:axes.logX,logY:axes.logY}:
  pair?.x.key===axes.x&&pair.y.key===axes.y?{x:0,y:1,logX:axes.logX,logY:axes.logY}:pair?.x.key===axes.y&&pair.y.key===axes.x?{x:1,y:0,logX:axes.logX,logY:axes.logY}:undefined;
 const columns=useMemo(()=>kind==='histogram'&&source&&!source.local?scientificColumns(source):undefined,[kind,source?.local,source?.scientific]);
 function saveFilters(filters:Filter[]){
  const scope=baseSource&&subsetScope(baseSource);
  if(!scope)return;
  let added:SubsetFilter[];
  if(local)added=toSubsetFilters(scope,filters);
  else{
   if(!pair)return;
   const fields=[groupField(pair.x.key),groupField(pair.y.key),sampleField('sample_id'),sampleField('original_sample_label'),sampleField('well_id'),sampleField('depth_m')];
   if(filters.some(filter=>!fields[filter.column]||!scope.schema.fields.some(field=>field.ref===fields[filter.column]))){setNotice('Only filters on measurements, samples, wells and depth can be saved as a subset.');return;}
   const blank={value:'',upper:'',categories:[],lowerClosed:true,upperClosed:true};
   // The table shows complete pairs only, so the subset asks for both values.
   added=[...fields.slice(0,2).map(field=>({...blank,id:crypto.randomUUID(),field,operator:'filled' as const})),
    ...filters.map(({column,...filter})=>({...filter,field:fields[column]}))];
  }
  setNotice('');
  // The table already shows one checked subset, so its conditions stay in force.
  createSubset(sourceId,[...(checked.length===1?checked[0].filters:[]),...added].map(filter=>({...filter,id:crypto.randomUUID()})),api.id);
 }
 const [notice,setNotice]=useState('');
 const label=chartName(chart,t);
 const settingsTarget=useChartSettingsHost(api.id,label,kind!=='table',kind==='crossplot'?crossplotSections:undefined);
 const input=useMemo(()=>{
   if(kind!=='crossplot'||!source?.table)return;
   if(source.local)return {schema:memorySchema(source.local,source.revision??'original'),
     records:memoryRecords(source.local,source.rowIds,source.original),pairing:{kind:'wide' as const}};
   if(source.references?.length&&source.scientific)
     return publishedInput(source.scientific,source.table,source.references,rows=>setOrigins(observationOrigins(rows)));
 },[kind,source?.local,source?.revision,source?.original,source?.table,source?.scientific,source?.references,source?.rowIds]);
 const axisFields=input?.schema.fields??[];
 function inspect(index:number,fields:number[]){
  if(calculated)setOrigins(calculated.origins?.(index)??[]);
  else setOrigins(source?.local?localOrigins(source.original??source.local,index,fields):observationOrigins(source?.references?.[index]?.measurements??[]));
 }
 function inspectCurve(rows:Row[]){
  const records=observationOrigins(rows);
  const local=source?.original??source?.local;
  if(local)for(const [index,row] of rows.entries()){
   const position=local.identity.rows.indexOf(String(row.row_ref));
   if(position<0)continue;
   const field=local.identity.fields.findIndex(ref=>localMeasurementRef(local.identity.rows[position],ref)===row.measurement_ref);
   if(field<0)continue;
   const original=localOrigins(local,position,[field])[0];
   records[index]={...records[index],field:original.field,value:original.value,rowValues:original.rowValues};
  }
  setOrigins(records);
 }

 const only=checked.length===1?checked[0]:undefined;
 return <CategoriesOffContext.Provider value={view.off}><section className="dock-panel" data-testid={'dock-panel-'+kind} aria-label={label}>
 <div className="dock-panel-frame">
 <div className="dock-panel-content">
 {several&&!calculated&&source?.name&&<div className="note panel-source">{t('Source')}: {source.name}</div>}
 {calculated?<div className="panel-data"><span className="note" role="status">{t(calculated.origin==='beds'?'Taken by beds':calculated.origin==='samples'?'Samples of the log file':'Calculated by the model')}: {currentSource!.name} · {source?.rowIds.length??0} {countLabel(language,calculated.origin==='beds'?'beds':'rows',source?.rowIds.length??0)}{calculated.note&&'. '+calculated.note}</span>
  {calculated.outdated&&<Tag minimal intent="warning">{t('Outdated')}</Tag>}<span className="panel-data-spacer"/>{kind!=='table'&&<ChartSettingsButton id={api.id}/>}</div>:<PanelDataBar target={target} sourceId={sourceId} series={choices} shown={members?members.ids.size:sourceRows(baseSource)} total={members?.total??sourceRows(baseSource)}
  union={checked.length>1&&kind!=='crossplot'} addable={kind==='crossplot'&&!!axes}>
  {kind!=='table'&&<ChartSettingsButton id={api.id}/>}
 </PanelDataBar>}
 {kind!=='histogram'&&<SelectionActions/>}
 {currentSource?.versions&&currentSource.versions.length>1&&<label>{t('Input revision')}<select value={pinned} onChange={e=>setPinned(e.target.value)}><option value="">{t('Current revision')}</option>{currentSource.versions.map(id=><option key={id} value={id}>{id}</option>)}</select></label>}
 {elsewhere&&<p className="note" role="status">{t('The checked subsets belong to another table and are not applied here.')}</p>}
 {members?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
 {members&&!members.ids.size&&<p className="note" role="status">{t('No rows match the checked subsets.')}</p>}
 {notice&&<p role="alert">{t(notice)}</p>}
 {pair&&missing.length>0&&<><MissingFields names={missing}/><AxisChoice missing headers={pair.groups.map(group=>group.label)} columns={pair.groups.map((_,index)=>index)}
  choose={(x,y)=>choosePair(pair.groups[x].key,pair.groups[y].key)}/></>}
 {kind==='table'&&pair&&!missing.length&&<div className="dock-controls chart-axes" role="group" aria-label={t('Table measurements')}><PairControls labels={['First measurement','Second measurement']} pair={pair} choose={choosePair}/></div>}
 {kind==='table'&&pair&&!missing.length&&!source?.table&&<p className="note" role="status">{t('No sample has exactly one value of each measurement. Choose another pair.')}</p>}
 {kind==='crossplot'&&!comparing&&pair&&!missing.length&&!source?.table&&<><div className="dock-controls chart-axes" role="group" aria-label={t('Chart axes')}><PairControls pair={pair} choose={choosePair}/></div>
  <p className="note" role="status">{t('No sample has exactly one value of each measurement. Choose another pair.')}</p></>}
 {comparing&&own?<ComparisonPanel target={target} panel={api.id} label={label} settingsTarget={settingsTarget} kept={kept} source={own} choices={choices} axes={axes} setAxes={setAxes} onOrigins={setOrigins}/>:
  pair&&missing.length?null:kind==='crossplot'&&source?.table?<CrossplotPanel lines={calculated?.lines} missing={missing} kept={kept} onlySeries={only&&{id:only.id,name:only.name,color:only.color}} view={continued} onAxes={onAxes} key={pair&&pair.x.key+pair.y.key} pairControls={pair&&(swapped=><PairControls pair={pair} swapped={swapped} choose={choosePair}/>)} settingsTarget={settingsTarget} table={source.table} decimal={source.decimal} initialLogY={pair?pair.y.property.includes('permeability'):source.initialLogY} rowIds={source.rowIds} onInspect={inspect}
  input={input} axisSource={{id:api.id,label,fields:axisFields}}
  exportSource={source.local&&!source.references?{source:source.local.identity.source,revision:source.revision??'original',fields:source.local.identity.fields,rowRefs:source.rowIds,
   ...calculated&&{model:calculated.describe},origins:calculated?row=>calculated.origins?.(row)??[]:(row,fields)=>localOrigins(source.original??source.local!,row,fields)}:undefined}/>:kind==='histogram'&&(columns||source?.table)?<HistogramPanel marks={calculated?.marks} kept={kept} settingsTarget={settingsTarget} {...columns?{table:columns.table,decimal:'.',columns:columns.schema.fields,fields:columns.schema.fields.map(field=>field.ref),
   rowIds:columns.records.map(record=>record.ref!),repeated:index=>columns.repeated.get(columns.schema.fields[index].ref)?.size??0,initialColumn:initialGroup(columns.schema.fields)}:
   {table:source!.table!,decimal:source!.decimal,columns:source!.table!.headers.map((_,index)=>source!.local?.units?.[index]??{}),fields:source!.local?.identity.fields??source!.table!.headers,rowIds:source!.rowIds,initialColumn:numericColumns(source!.table!,source!.decimal)[0]}}/>:kind==='table'&&source?.table?<TablePanel kept={kept} key={pair&&pair.x.key+pair.y.key} saveFilters={calculated?undefined:saveFilters} table={source.table} decimal={source.decimal} rowIds={source.rowIds} source={source.local} original={source.original} revision={source.revision} corrections={source.corrections} historyForExport={currentSource?.corrections?.history} references={source.references} onInspect={inspect}/>:kind==='curve'&&source?.scientific?<LinkedCurvePanel kept={kept} rows={members?.ids} source={source} settingsTarget={settingsTarget} inspect={inspectCurve}/>:!((kind==='crossplot'||kind==='table')&&pair)&&(absent?<Callout intent="warning">{fillMessage(t('The published dataset “{name}” is not loaded. The chart and its settings stay in the project.'),{name:absent.name})}</Callout>:<Callout intent="warning">{t(calculated?'The model has no result yet. Open its page to calculate it.':'No compatible source data.')}</Callout>)}
 {origins&&<OriginDialog records={origins} onClose={()=>setOrigins(undefined)}/>}
 </div>
 {kind!=='table'&&<ChartSettingsBlock id={api.id}/>}
 </div></section></CategoriesOffContext.Provider>;
}
/** Conditions of a subset. A new one is a draft of its tab until it is created. */
function SubsetPanel({api}:IDockviewPanelProps){
 const {screen,sources}=useScreen();
 const {subsets,saveSubset,setViews,subsetTabs,drafts,closeTab}=useSession();
 const tab=subsetTabs[api.id];
 const subset=subsets.find(item=>item.id===tab?.subsetId)??tab?.draft;
 const onDirty=useCallback((dirty:boolean)=>{if(dirty)drafts.add(api.id);else drafts.delete(api.id);},[drafts,api.id]);
 const close=useCloseTab(api.id);
 if(!subset)return null;
 function save(next:Subset){
  saveSubset(next);
  if(!tab?.draft)return;
  const target={screen:screen.id,panel:tab.panel};
  setViews(previous=>viewOf(previous,target).subsets.length<MAX_SERIES?checkSubset(previous,target,next.id):previous);
  closeTab(screen.id,api.id);
 }
 return <section className="dock-panel" data-testid="dock-panel-subset"><div className="dock-panel-content">
  <SubsetConditions key={subset.id} subset={subset} created={!!tab?.draft} source={sources.find(source=>source.id===subset.sourceId)} save={save}
   onDirty={onDirty} cancel={close}/>
 </div></section>;
}
/** Depth tracks of one well. The well stays with the panel, core comes from any dataset of the session. */
function LogsPanel({api,chart}:Pick<IDockviewPanelProps,'api'>&{chart:ChartObject}){
 const {t,language}=useLanguage();
 const {screen,sources,logs,several}=useScreen();
 const {subsets,views,updateChart,charts,cores,chooseCore,missing}=useSession();
 const label=chartName(chart,t);
 const settingsTarget=useChartSettingsHost(api.id,label,true);
 const {calculatedLogs,marksOf,calculatorOf,logModelOf,outdatedOf}=useModelContext(),model=readModelSource(chart.sourceId)?.model,chain=model?chainOf(charts,model):undefined,owner=setOwner(chart)!;
 const calculatedBy=model?logModelOf(model):undefined,drawn=calculatedBy&&'drawn' in calculatedBy?calculatedBy.drawn:model?calculatorOf(model)?.rows:undefined;
 const source=logs.find(item=>item.id===baseSource(charts,chart.sourceId)),all=useMemo(()=>[...logs,...calculatedLogs],[logs,calculatedLogs]);
 const marks=useMemo(()=>marksOf(chart.sourceId),[marksOf,chart.sourceId]);
 const onCore=useCallback((sourceId:string|null)=>chooseCore(api.id,sourceId),[chooseCore,api.id]);
 const {openTab,hasRoom,addChart}=useSession(),ownLogs=useMemo(()=>new Set(all.filter(item=>source&&baseSource(charts,item.id)===source.id).map(item=>item.id)),[all,charts,source?.id]);
 const createChart=useCallback((layering:Layering,kind:ReadingChart,settings:KeptSettings)=>{
  if(hasRoom(screen.id))openTab(screen.id,addChart(kind,pickingSourceId(layering),{name:t(chartTitles[kind])+' · '+layeringName(layering,t),settings}),api.id,true);
 },[hasRoom,openTab,addChart,screen.id,api.id,t]);
 /** A table that is on the screen comes forward, and no second one is made. */
 const showTable=useCallback((sourceId:string,name:string)=>{
  const shown=chartsOn(screen).find(id=>{const item=findChart(charts,id);return item?.kind==='table'&&item.sourceId===sourceId;});
  if(shown)openTab(screen.id,shown);else if(hasRoom(screen.id))openTab(screen.id,addChart('table',sourceId,{name:t(chartTitles.table)+' · '+name}),api.id,true);
 },[screen,charts,hasRoom,openTab,addChart,api.id,t]);
 const showLayering=useCallback((layering:string)=>updateChart(api.id,{layering}),[updateChart,api.id]);
 const view=viewOf(views,{screen:screen.id,panel:owner}),coreId=cores[api.id];
 // Checked subsets narrow core points. Log curves have no rows of the dataset.
 const checked=useMemo(()=>subsets.filter(subset=>subset.sourceId===coreId&&view.subsets.includes(subset.id)),[subsets,coreId,view.subsets]);
 const core=sources.find(item=>item.id===coreId);
 // A table that already stands on this screen is offered first.
 const preferred=chartsOn(screen).flatMap(id=>findChart(charts,id)?.sourceId??[]).find(id=>sources.some(item=>item.id===id));
 const members=useMemo(()=>checkedRows(core,checked),[core,checked]);
 return <CategoriesOffContext.Provider value={view.off}><section className="dock-panel" data-testid="dock-panel-tracks" aria-label={label}><div className="dock-panel-frame"><div className="dock-panel-content">
  <div className="panel-data">
   {model&&<span className="note" role="status">{t('Calculated by the model')}: {chartName(findChart(charts,model)!,t)}{chain&&' ('+chartName(chain,t)+')'}{drawn?.beds&&<>. {fillMessage(t('One value for a bed, beds: {count}.'),{count:drawn.beds.rows.length.toLocaleString(language)})}</>}</span>}{model&&outdatedOf(model)&&<Tag minimal intent="warning">{t('Outdated')}</Tag>}
   {!model&&several&&logs.length>1&&<label className="panel-source">{t('Well logs')} <select value={source?.id} onChange={event=>{chart.settings.clear();onCore(null);updateChart(chart.id,{sourceId:event.target.value,layering:undefined});}}>{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
   {!model&&several&&logs.length===1&&<span className="note panel-source">{t('Source')}: {source?.name}</span>}
   {members&&<span className="note" role="status">{t('Core')}: {checked.map(subset=>subset.name).join(', ')}</span>}
   <span className="panel-data-spacer"/><ChartSettingsButton id={api.id}/>
  </div>
  {members?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
  {coreId&&<SelectionActions/>}
  {source?<TracksPanel kept={chart.settings} key={source.id} source={source} sources={all} marks={marks} cores={sources} missing={missing} coreRows={members?.ids} preferredCore={preferred??''} onCore={onCore} settingsTarget={settingsTarget} label={label} layering={chart.layering} showLayering={showLayering} ownLogs={ownLogs} createChart={createChart} showTable={model?undefined:showTable}/>
   :<Callout intent="warning">{t('No compatible source data.')}</Callout>}
 </div><ChartSettingsBlock id={api.id}/></div></section></CategoriesOffContext.Provider>;
}
const components={analysis:Panel,subset:SubsetPanel};
/** Conditions that were changed but not applied are discarded only with consent. */
function useCloseTab(id:string){
 const t=useTranslation();
 const {drafts,closeTab}=useSession(),{screen}=useScreen();
 return ()=>{if(!drafts.has(id)||window.confirm(t('The changed conditions are not applied. Close the tab?')))closeTab(screen.id,id);};
}
function useTabLabel(id:string){
 const t=useTranslation();
 const {subsets,charts,subsetTabs}=useSession(),chart=findChart(charts,id),tab=subsetTabs[id];
 if(!isChartTab(id))return tab?.draft?t('New subset'):t('Conditions: ')+(subsets.find(item=>item.id===tab?.subsetId)?.name??'');
 return chart?chartName(chart,t):'';
}
function PanelTab({api}:IDockviewPanelHeaderProps){
 const t=useTranslation();
 const {screen}=useScreen();
 const {views}=useSession();
 const close=useCloseTab(api.id);
 const label=useTabLabel(api.id);
 useEffect(()=>{api.setTitle(label);},[api,label]);
 return <div className="dock-tab">
  <span>{label}</span>
  {isChartTab(api.id)&&isDetached(views,{screen:screen.id,panel:api.id})&&<Tag minimal intent="primary">{t('Own set')}</Tag>}
  <span className="dock-tab-actions">
  <Popover placement="bottom-start" content={<TabMenu id={api.id} label={label} close={close}/>}>
   <Button small minimal icon="more" data-tab-menu={api.id} aria-label={t('Tab actions')+': '+label} onPointerDown={event=>event.stopPropagation()}/></Popover>
  <Button small minimal icon="cross" aria-label={t("Close ")+label} onPointerDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();close();}}/></span>
 </div>;
}
/** Everything that dragging a tab does. */
function TabMenu({id,label,close}:{id:string;label:string;close:()=>void}){
 const t=useTranslation();
 const {screen}=useScreen(),{setLayout}=useSession(),{narrow,follow}=useContext(PanelMenuContext)!;
 const layout=screen.layout??emptyLayout,area=areaOf(layout,id),areas=areasOf(layout.tree);
 if(!area)return null;
 const move=(next:Layout)=>{follow(id);setLayout(screen.id,next);};
 const place=(side:Side,icon:'add-column-right'|'add-row-bottom',text:string)=>{
  // A new area while there is something to divide and room for it, otherwise the one that is already there.
  const divided=splitTab(layout,id,side),next=divided===layout?neighbour(layout,id,side):undefined;
  const reason=narrow?'The window is too narrow for several areas.':divided!==layout||next?undefined:area.tabs.length<2?areas.length>1?'The tab already has its own area.':'Add another tab first.':
   areas.length>=MAX_AREAS?'A screen has four areas at most.':undefined;
  return <MenuItem icon={icon} text={t(text)} disabled={!!reason} labelElement={reason&&<span className="note">{t(reason)}</span>}
   onClick={()=>move(next?joinTab(layout,id,next.tabs[0]):divided)}/>;
 };
 const others=areas.filter(item=>item!==area);
 return <Menu aria-label={t('Tab actions')+': '+label}>
  {place('right','add-column-right','Place on the right')}
  {place('below','add-row-bottom','Place below')}
  {!narrow&&others.length>0&&<MenuItem icon="exchange" text={t('To another area')}>{others.map(item=><AreaItem key={item.tabs[0]} tab={item.active??item.tabs[0]} onClick={()=>move(joinTab(layout,id,item.tabs[0]))}/>)}</MenuItem>}
  {!narrow&&area!==areas[0]&&<MenuItem icon="arrow-left" text={t('Move back to the left')} onClick={()=>move(joinTab(layout,id,areas[0].tabs[0]))}/>}
  <MenuItem icon="cross" text={t('Close')} onClick={close}/>
 </Menu>;
}
/** An area is known by the tab in front of it. */
function AreaItem({tab,onClick}:{tab:string;onClick:()=>void}){return <MenuItem text={useTabLabel(tab)} onClick={onClick}/>;}
const minHeight=380,maxHeight=2200;
const limitHeight=(height:number)=>Math.min(maxHeight,Math.max(minHeight,Math.round(height)));
const kinds:Kind[]=['crossplot','histogram','curve','table','tracks'];
type PanelMenu={add:(kind:Kind,sourceId:string,beside?:string)=>void;available:(kind:Kind,sourceId:string)=>boolean;/** The window has room for one area only. */narrow:boolean;/** Leaves the keyboard at a tab that is about to move. */follow:(tab:string)=>void};
const PanelMenuContext=createContext<PanelMenu|null>(null);
/** Charts for the data of the tab in front. Other datasets have a menu of their own. */
function AddPanelMenu({activePanel,empty}:{activePanel?:IDockviewHeaderActionsProps['activePanel'];empty?:boolean}){
 const t=useTranslation();
 const {add,available}=useContext(PanelMenuContext)!,{screen,sources,logs}=useScreen(),{charts,subsetTabs,subsets}=useSession();
 const datasets=[...sources,...logs],beside=activePanel?.id,tab=beside===undefined?undefined:subsetTabs[beside];
 const own=[baseSource(charts,findChart(charts,beside)?.sourceId),(subsets.find(item=>item.id===tab?.subsetId)??tab?.draft)?.sourceId,screen.dataset,...chartsOn(screen).map(id=>baseSource(charts,findChart(charts,id)?.sourceId)),datasets[0]?.id]
  .find(id=>datasets.some(item=>item.id===id));
 if(own===undefined)return null;
 const items=(id:string)=>kinds.map(kind=><MenuItem key={kind} text={t(titles[kind])} disabled={!available(kind,id)} onClick={()=>add(kind,id,beside)}/>);
 const others=datasets.filter(item=>item.id!==own);
 return <Popover placement="bottom-end" content={<Menu aria-label={t("Panel types")}>
  {others.length>0&&<MenuDivider title={datasets.find(item=>item.id===own)!.name}/>}
  {items(own)}
  {others.length>0&&<><MenuDivider title={t('Other datasets')}/>{others.map(({id,name})=><MenuItem key={id} text={name}>{items(id)}</MenuItem>)}</>}
 </Menu>}>
  {empty?<Button icon="plus" aria-label={t("Add tab")}>{t('Add a chart or a table')}</Button>:<Button small minimal icon="plus" aria-label={t("Add tab")} title={t("Add tab")}/>}
 </Popover>;
}
const HeaderActions=({activePanel}:IDockviewHeaderActionsProps)=><AddPanelMenu activePanel={activePanel}/>;
const EmptyScreen=()=><div className="dock-empty"><AddPanelMenu empty/></div>;

const narrowWindow='(max-width: 959px)';
const groupCounts=new WeakMap<QueryInput,number>();
function groupCount(data:QueryInput){
 if(!groupCounts.has(data))groupCounts.set(data,measurementGroups(data).groups.length);
 return groupCounts.get(data)!;
}
/** Whether a dataset has what this kind of chart needs. */
export function canShow(kind:Kind,source:Pick<PanelSource,'table'|'local'|'scientific'>|undefined){
 if(kind==='curve')return !!source?.scientific;
 return !!source?.table||!source?.local&&!!source?.scientific&&groupCount(source.scientific)>(kind==='histogram'?0:1);
}
/** A tab that stands alone, or a whole area, takes its place with it. */
function addsArea(dock:DockviewApi,event:DockviewWillDropEvent|DockviewWillShowOverlayLocationEvent){
 if(event.kind!=='edge'&&(event.kind!=='content'||event.position==='center'))return false;
 const panel=event.getData()?.panelId;
 return !!panel&&(dock.getPanel(panel)?.group.panels.length??0)>1;
}
export default function DockWorkspace({screen,visible,sourceOf,sources,logs,relation}:Omit<ScreenData,'several'>&{relation?:{index:RelationIndex;left:string;right:string}}){
 const t=useTranslation();
 const api=useRef<DockviewApi|null>(null);
 const session=useSession();
 const {subsets,views,register,charts,addChart,openTab,hasRoom,openSubsetTab,setLayout,full,cores,remember}=session;
 const kept=remember(screen.id);
 const subscriptions=useRef<{dispose:()=>void}[]>([]);
 useEffect(()=>()=>subscriptions.current.forEach(item=>item.dispose()),[]);
 const layoutId=useId();
 const layout=useRef<HTMLDivElement>(null);
 const drag=useRef<{pointer:number;y:number;height:number}|null>(null);
 const [height,setHeight]=useState<number|null>(kept.height??null);
 useEffect(()=>{if(kept.height!==undefined&&kept.height!==height)settingsChanged();kept.height=height;},[kept,height]);
 const currentHeight=()=>layout.current?.offsetHeight??minHeight;
 const [dark,setDark]=useState(()=>document.documentElement.dataset.theme==='dark');
 useEffect(()=>{const root=document.documentElement;const update=()=>setDark(root.dataset.theme==='dark');const observer=new MutationObserver(update);observer.observe(root,{attributes:true,attributeFilter:['data-theme']});update();return()=>observer.disconnect();},[]);
 const isLog=(id:string|undefined)=>logs.some(item=>item.id===id);
 const available=(kind:Kind,id:string)=>kind==='tracks'?logs.length>0:isLog(id)?kind==='table'&&hasSampleTable(logs.find(item=>item.id===id)!):canShow(kind,sourceOf(id));
 function add(kind:Kind,sourceId:string,beside?:string){
  if(!available(kind,sourceId))return;
  // A full screen refuses before the chart is made.
  if(!hasRoom(screen.id))return;
  // Tracks belong to a log, even beside a table.
  openTab(screen.id,addChart(kind,kind==='tracks'&&!isLog(sourceId)?logs[0].id:sourceId),beside);
 }
 const createSubset=useCallback((sourceId:string,filters?:SubsetFilter[],panel?:string)=>{
  const names=new Set(subsets.map(subset=>subset.name));
  let number=subsets.length+1;
  while(names.has(t('Subset')+' '+number))number++;
  const subset={id:crypto.randomUUID(),sourceId,name:t('Subset')+' '+number,
   filters:filters??[{id:crypto.randomUUID(),field:firstField(sources.find(item=>item.id===sourceId)),operator:'filled' as const,value:'',upper:'',categories:[],lowerClosed:true,upperClosed:false}]};
  openSubsetTab(screen.id,{subsetId:subset.id,draft:subset,panel:panel??front.current});
 },[subsets,sources,t,openSubsetTab,screen.id]);
 /** Chart in front, for which a new subset is made. */
 const front=useRef<string>(undefined);
 front.current=screen.layout?.active!==undefined&&isChartTab(screen.layout.active)?screen.layout.active:undefined;
 const latestCreate=useRef(createSubset);
 latestCreate.current=createSubset;
 useEffect(()=>register(screen.id,{openSubset:(subset,sourceId)=>subset?openSubsetTab(screen.id,{subsetId:subset.id}):latestCreate.current(sourceId)}),[register,screen.id,openSubsetTab]);

 const [narrow,setNarrow]=useState(()=>matchMedia(narrowWindow).matches);
 useEffect(()=>{
  const query=matchMedia(narrowWindow),update=()=>setNarrow(query.matches);
  query.addEventListener('change',update);
  return ()=>query.removeEventListener('change',update);
 },[]);
 // Studio keeps the arrangement, and the docking library shows it. What the user drags comes back the same way.
 const [ready,setReady]=useState(false);
 const shown=useMemo(()=>narrow&&screen.layout?flatten(screen.layout):screen.layout,[narrow,screen.layout]);
 const state=useRef({stored:screen.layout,narrow,visible});
 state.current={stored:screen.layout,narrow,visible};
 const later=useRef<number>(undefined),moving=useRef<string>(undefined);
 // Both sides report changes late. An arrangement that came from the library is not sent back to it, and what was drawn is not taken for a change by the user.
 const reported=useRef(new WeakSet<Layout>()).current,drawn=useRef(''),writing=useRef(false),drawnNarrow=useRef(narrow);
 useEffect(()=>{
  const dock=api.current;
  if(!ready||!dock||!shown||reported.has(screen.layout!)&&drawnNarrow.current===narrow)return;
  drawnNarrow.current=narrow;
  writing.current=true;
  try{
   writeLayout(dock,shown,id=>{
    const chart=findChart(charts,id);
    return chart?{component:'analysis',title:chartName(chart,t)}:{component:'subset',title:''};
   });
  }finally{writing.current=false;}
  drawn.current=JSON.stringify(readLayout(dock));
  const tab=moving.current;
  moving.current=undefined;
  // The menu closes and moving an element takes the focus from it, so the tab gets it afterwards.
  if(tab)setTimeout(()=>layout.current?.querySelector<HTMLElement>(`[data-tab-menu="${tab}"]`)?.focus(),200);
 },[ready,shown]);
 function readBack(){
  const dock=api.current,{stored,narrow,visible}=state.current;
  if(writing.current||!dock||!stored||!visible||!dock.width)return;
  const now=readLayout(dock),text=JSON.stringify(now);
  if(text===drawn.current)return;
  // A change that is not drawn yet comes first.
  if(tabsOf(now).length!==tabsOf(stored).length)return;
  const next=narrow?mergeNarrow(stored,now):now;
  if(JSON.stringify(next)===JSON.stringify(stored))return;
  const report=()=>{reported.add(next);drawn.current=text;setLayout(screen.id,next);};
  clearTimeout(later.current);
  // A divider that is being dragged reports every step.
  if(next.active===stored.active&&sameAreas(next,stored)&&areasOf(next.tree).every((area,index)=>area.active===areasOf(stored.tree)[index].active))later.current=window.setTimeout(report,200);
  else report();
 }
 useEffect(()=>()=>clearTimeout(later.current),[]);
 const latestRead=useRef(readBack);
 latestRead.current=readBack;
 function onReady(event:DockviewReadyEvent){
  const dock=api.current=event.api;
  subscriptions.current.forEach(item=>item.dispose());
  const limit=(event:DockviewWillDropEvent|DockviewWillShowOverlayLocationEvent)=>{if(dock.groups.length>=MAX_AREAS&&addsArea(dock,event))event.preventDefault();};
  subscriptions.current=[dock.onDidActivePanelChange(()=>latestRead.current()),dock.onDidLayoutChange(()=>latestRead.current()),dock.onWillShowOverlay(limit),dock.onWillDrop(limit)];
  if(!screen.layout){
   const {dataset}=screen;
   if(dataset!==undefined&&isLog(dataset))add('tracks',dataset);
   else if(dataset!==undefined&&sourceOf(dataset)?.table)add('crossplot',dataset);
   else setLayout(screen.id,emptyLayout);
  }
  setReady(true);
 }

 // Rows of every dataset on the screen take part in its selection, compared ones and core on tracks too.
 const tabs=chartsOn(screen);
 const present=[...new Set(tabs.flatMap(id=>baseSource(charts,findChart(charts,id)?.sourceId)??[]))];
 const takingPart=JSON.stringify([...new Set([...present,...chartSeries(views,tabs).map(item=>item.sourceId),...tabs.flatMap(id=>cores[id]??[])])].sort());
 const tableIds=JSON.stringify([...new Set(tabs.flatMap(id=>{const chart=findChart(charts,id);return chart&&chart.kind!=='tracks'?chart.sourceId:[];}))].sort());
 const scopeRows=useMemo(()=>{
  const ids=new Set<string>(JSON.parse(takingPart));
  // Tables of models made from a log have rows of their own: the depths of the log.
  const calculated=(JSON.parse(tableIds) as string[]).flatMap(id=>{const source=sourceOf(id);return source?.model?source.rowIds??[]:[];});
  return calculated.concat(sources.filter(item=>ids.has(item.id)).flatMap(item=>item.local?item.local.identity.rows:item.scientific?.samples.map(sampleIdentity)??[]));
 },[takingPart,tableIds,sourceOf,sources]);
 const several=present.length>1;
 const data=useMemo(()=>({screen,visible,sourceOf,sources,logs,several}),[screen,visible,sourceOf,sources,logs,several]);
 const menu={add,available,narrow,follow:(tab:string)=>{moving.current=tab;}};
 const panelData=useMemo(()=>({sources,createSubset}),[sources,createSubset]);
 return <section className="dock-workspace" data-testid="dock-workspace">
 <WorkspaceSelection rows={scopeRows} relation={relation&&present.includes(relation.left)&&present.includes(relation.right)?relation.index:undefined} screen={screen.id}>
 {full===screen.id&&<Callout intent="warning">{t('Panel limit reached. Close a tab first.')}</Callout>}
 <div className="dock-workspace-grid" style={height===null?undefined:{'--dock-height':height+'px'} as CSSProperties}>
 <AxisLinks kept={kept}><ChartSettingsProvider>
 <ScreenContext.Provider value={data}><PanelDataContext.Provider value={panelData}>
 <PanelMenuContext.Provider value={menu}>
 <div className="dock-layout" id={layoutId} ref={layout}><DockviewReact components={components} defaultTabComponent={PanelTab} rightHeaderActionsComponent={HeaderActions} watermarkComponent={EmptyScreen} disableDnd={narrow} onReady={onReady} theme={dark?themeDark:themeLight} defaultRenderer="always" disableFloatingGroups/></div>
 </PanelMenuContext.Provider>
 </PanelDataContext.Provider></ScreenContext.Provider>
 </ChartSettingsProvider></AxisLinks>
 </div>
 <div className="dock-resize-handle" role="separator" aria-label={t("Resize workspace vertically")}
  aria-orientation="horizontal" aria-controls={layoutId} aria-valuemin={minHeight}
  aria-valuemax={maxHeight} aria-valuenow={height??Math.max(540,Math.min(1000,Math.round(window.innerHeight*.76)))} tabIndex={0}
  onPointerDown={event=>{
   if(event.button!==0)return;
   drag.current={pointer:event.pointerId,y:event.clientY,height:currentHeight()};
   event.currentTarget.setPointerCapture(event.pointerId);
  }} onPointerMove={event=>{
   const start=drag.current;
   if(start?.pointer===event.pointerId)setHeight(limitHeight(start.height+event.clientY-start.y));
  }} onLostPointerCapture={()=>{drag.current=null;}} onDoubleClick={()=>setHeight(null)}
  onKeyDown={event=>{
   const height=currentHeight();
   const next=event.key==='ArrowDown'?height+40:event.key==='ArrowUp'?height-40:
    event.key==='Home'?minHeight:event.key==='End'?maxHeight:null;
   if(next!==null){event.preventDefault();setHeight(limitHeight(next));}
  }}/>
 </WorkspaceSelection>
 </section>;
}
