import {useTranslation} from "../i18n";
import {createContext,useContext,useCallback,useEffect,useRef,useState,useMemo,useId} from 'react';
import type {CSSProperties} from 'react';
import {AxisLinks} from './AxisLinks';
import {publishedInput,publishedPair} from '../visualization/crossplotSource';
import {measurementGroups,pairGroups} from '../scientificQuery';
import type {Group} from '../scientificQuery';
import {firstChart} from '../visualization/firstChart';
import {memorySchema,memoryRecords} from './tableAdapter';
import {ChartSettingsBlock,ChartSettingsButton,ChartSettingsProvider,useChartSettingsHost} from './ChartInspector';
import {Button,Callout,Menu,MenuItem,Popover,Tag} from '@blueprintjs/core';
import {DockviewReact,themeDark,themeLight,type DockviewApi,type DockviewReadyEvent,type IDockviewHeaderActionsProps,type IDockviewPanelProps,type IDockviewPanelHeaderProps} from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import './workspace.css';
import type {Table,Decimal} from '../data';
import {numberCell} from '../data';
import type {QueryInput} from '../scientificQuery';
import Crossplot from '../visualization/Crossplot';
import CurvePlot from '../CurvePlot';
import TablePanel from './TablePanel';
import {CategoriesOffContext,SelectionActions,WorkspaceSelection,useWorkspaceSelection,useScientificSelection} from './WorkspaceSelection';
import {forgetAxes} from '../visualization/useKept';
import type {KeptSettings} from '../visualization/useKept';
import type {Row} from '../databaseQuery';
import type {RowRef,RelationIndex} from '../../../../src/geolab/identity';
import {localMeasurementRef,localSourceRef,rowRef} from '../../../../src/geolab/identity';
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
import {MAX_SERIES,checkSubset,closePanel,isDetached,screenSeries,viewOf} from './viewSets';
import {checkedRows,groupField,restrictTable,sampleField,sourceRows,subsetScope,toSubsetFilters} from '../subsets';
import type {AnalysisSource,Subset,SubsetFilter} from '../subsets';
import type {Filter} from '../explorerData';
import TracksPanel from '../logs/TracksPanel';
import type {LogSource} from '../logs/logSource';
import type {AxisView} from '../visualization/Crossplot';

type PanelSource={id:string;name?:string;table:Table|null;decimal:Decimal;scientific?:QueryInput;initialLogY?:boolean;rowIds:readonly RowRef[];local?:IdentifiedTable;references?:{sample:string;measurements:Row[]}[];curveRevision?:string;original?:IdentifiedTable;revision?:string;corrections?:CorrectionControls;versions?:string[];resolveRevision?:(revision:string)=>{local:IdentifiedTable;scientific?:QueryInput}};
type Source=Omit<PanelSource,'id'|'rowIds'>&{id?:string;rowIds?:readonly RowRef[];related?:PanelSource;relation?:RelationIndex;sources:AnalysisSources;logs?:readonly LogSource[]};
type WorkspaceSource=PanelSource&{related?:PanelSource;relation?:RelationIndex;sources:AnalysisSources;logs?:readonly LogSource[]};
type Kind='crossplot'|'histogram'|'table'|'curve'|'tracks';
const DockSource=createContext<WorkspaceSource|null>(null);
function panelIdentity(id:string){
 const [,kind,number]=id.split('-');
 return {kind:kind as Kind,number:Number(number)};
}
const titles:Record<Kind,string>={crossplot:'Crossplot',histogram:'Histogram',table:'Table',curve:'Curve plot',tracks:'Depth tracks'};
const MAX_PANELS=12;
const crossplotSections=['Data','Axes','Layers','Appearance','Links'] as const;
function numericColumns(table:Table,decimal:Decimal){return table.headers.map((_,i)=>i).filter(i=>table.rows.some(row=>numberCell(row[i]??'',decimal)!==null));}
function AxisChoice({headers,columns,choose}:{headers:string[];columns:number[];choose:(x:number,y:number)=>void}){
 const t=useTranslation();
 const [x,setX]=useState(''),[y,setY]=useState('');
 const select=(label:string,value:string,change:(value:string)=>void)=><label>{t(label)}<select value={value} onChange={event=>change(event.target.value)}>
  <option value="">{t('Choose column')}</option>{columns.map(index=><option key={index} value={index}>{headers[index]}</option>)}</select></label>;
 return <form className="explorer-controls" onSubmit={event=>{event.preventDefault();choose(Number(x),Number(y));}}>
  <p className="axis-choice-text"><strong>{t('Choose the chart axes')}</strong><br/>{t(columns.length?'Quantities are not declared for this table, so the axes are not chosen automatically. The table itself is available in a new tab.':'There are no numeric columns for a chart. The table itself is available in a new tab.')}</p>
  {columns.length>0&&<>{select('X axis',x,setX)}{select('Y axis',y,setY)}<button disabled={!x||!y}>{t('Build chart')}</button></>}
 </form>;
}
type PublishedPair={groups:Group[];x:Group;y:Group};
/** Every published crossplot chooses its own pair of measurement groups. */
function usePublishedPair(source:PanelSource|undefined,enabled:boolean){
 const data=enabled&&!source?.local?source?.scientific:undefined;
 const groups=useMemo(()=>data?measurementGroups(data).groups:[],[data]);
 const [chosen,setChosen]=useState<{x:string;y:string}>();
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
 return {pair,paired,choose:(x:string,y:string)=>setChosen({x,y})};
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
function CrossplotPanel({kept,onlySeries,view,onAxes,pairControls,table,decimal,initialLogY,settingsTarget,rowIds,onInspect,exportSource,axisSource,input}:{kept:KeptSettings;onlySeries?:React.ComponentProps<typeof Crossplot>['onlySeries'];view?:{x:number;y:number;logX:boolean;logY:boolean};onAxes:(axes:AxisView)=>void;pairControls?:React.ComponentProps<typeof Crossplot>['pairControls'];input?:React.ComponentProps<typeof Crossplot>["input"];axisSource?:React.ComponentProps<typeof Crossplot>['axisSource'];exportSource?:React.ComponentProps<typeof Crossplot>['exportSource'];table:Table;decimal:Decimal;initialLogY?:boolean;settingsTarget:HTMLElement;rowIds:readonly string[];onInspect:(row:number,fields:number[])=>void}){
 const selection=useWorkspaceSelection(rowIds)!;
 const columns=useMemo(()=>numericColumns(table,decimal),[table,decimal]);
 // Published pairs always occupy the first two columns.
 const suggested=view??(input?.scalar?{x:0,y:1,logY:initialLogY??false}:firstChart(input?.schema.fields.map(field=>field.quantity)??[]));
 const [axes,setAxes]=useState(suggested);
 // Units declared later complete the choice. A chart on screen keeps its own axes.
 if(!axes&&suggested)setAxes(suggested);
 if(!axes)return <AxisChoice headers={table.headers} columns={columns} choose={(x,y)=>setAxes({x,y,logY:false})}/>;
 return <Crossplot kept={kept} onlySeries={onlySeries} initialLogX={view?.logX} onAxes={onAxes} pairControls={pairControls} input={input} settingsTarget={settingsTarget} table={table} decimal={decimal} initialX={axes.x} initialY={axes.y} initialLogY={axes.logY} anchors={selection.anchors} selected={selection.selected} setSelected={selection.setSelected} rowCategories={selection.categoriesByRow} onTogglePoint={selection.toggleRow} onInspect={onInspect} exportSource={exportSource} axisSource={axisSource}/>;
}
const firstField=(source?:AnalysisSource)=>source&&subsetScope(source)?.schema.fields[0].ref||'';
const initialGroup=(fields:readonly {quantity?:string;unit?:string}[])=>{
 const porosity=fields.findIndex(field=>field.quantity==='porosity_fraction');
 return porosity>=0?porosity:Math.max(0,fields.findIndex(field=>field.unit));
};
function LinkedCurvePanel({source,settingsTarget,inspect,rows}:{/** Rows of the checked subsets. */rows?:ReadonlySet<string>;source:PanelSource;settingsTarget:HTMLElement;inspect:(rows:Row[])=>void}){
 const selection=useScientificSelection();
 function curveRefs(curve:Curve):string[]{
  const rows=curve.points.flatMap(point=>[point.x?.row_ref,point.y?.row_ref]).filter((ref):ref is string=>typeof ref==='string');
  return rows.length?[...new Set(rows)]:[sampleIdentity({dataset_id:curve.datasetId??null,version:curve.version??null,sample_id:curve.sampleId})];
 }
 return <CurvePlot key={source.curveRevision??source.id} settingsTarget={settingsTarget} data={source.scientific!} embedded within={rows&&(curve=>curveRefs(curve).some(id=>rows.has(id)))} linked={selection?{selected:selection.selected,references:curveRefs,select:selection.setSelected,inspect:point=>inspect([point.x,point.y].filter((row):row is Row=>!!row))}:undefined}/>;
}
function Panel({api,params}:IDockviewPanelProps<{sourceId:string}>){
 const t=useTranslation();
 const root=useContext(DockSource)!;
 const currentSource=params.sourceId===root.id?root:root.related?.id===params.sourceId?root.related:undefined;
 const [pinned,setPinned]=useState('');
 const pinnedData=useMemo(()=>pinned&&currentSource?.versions?.includes(pinned)?currentSource.resolveRevision?.(pinned):undefined,[pinned,currentSource?.original,currentSource?.revision]);
 const baseSource=pinnedData&&currentSource?{...currentSource,...pinnedData,table:pinnedData.local.table,revision:pinned,corrections:undefined}:currentSource;
 const [origins,setOrigins]=useState<OriginRecord[]>();
 const {kind,number}=panelIdentity(api.id);
 const {pair,paired,choose}=usePublishedPair(baseSource,kind==='crossplot'||kind==='table');
 const pairedSource=baseSource&&paired?{...baseSource,...paired}:baseSource;
 const session=useSession();
 const {createSubset}=useContext(PanelDataContext)!;
 const target=useMemo(()=>({screen:root.id,panel:api.id}),[root.id,api.id]);
 const choices=usePanelSeries(target,params.sourceId);
 const view=viewOf(session.views,target),detached=isDetached(session.views,target);
 const checked=useMemo(()=>choices.flatMap(item=>session.subsets.find(subset=>subset.id===item.id)??[]),[choices,session.subsets]);
 const members=useMemo(()=>checkedRows(baseSource,checked),[baseSource?.local,baseSource?.scientific,checked]);
 // Checked for another table of this screen.
 const elsewhere=!checked.length&&view.subsets.length>0;
 const kept=useRef<KeptSettings>(new Map()).current;
 const choosePair=(x:string,y:string)=>{forgetAxes(kept);choose(x,y);};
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
 const [axes,setAxes]=useState<AxisKeys>();
 const onAxes=useCallback(({x,y,logX,logY}:AxisView)=>{
  const keys=local?[local.identity.fields[x],local.identity.fields[y]]:pair?[x>y?pair.y.key:pair.x.key,x>y?pair.x.key:pair.y.key]:undefined;
  if(keys)setAxes(previous=>previous?.x===keys[0]&&previous.y===keys[1]&&previous.logX===logX&&previous.logY===logY?previous:{x:keys[0],y:keys[1],logX,logY});
 },[local?.identity.fields,pair]);
 const comparing=kind==='crossplot'&&choices.length>1&&!!axes;
 const own=useMemo<AnalysisSource|undefined>(()=>baseSource&&{id:params.sourceId,name:root.sources.find(item=>item.id===params.sourceId)?.name??baseSource.name??'',
  kind:baseSource.local?'local':'public',local:baseSource.local,original:baseSource.original,scientific:baseSource.local?undefined:baseSource.scientific},[params.sourceId,root.sources,baseSource?.name,baseSource?.local,baseSource?.original,baseSource?.scientific]);
 // Comparison and single view continue from each other's axes.
 useEffect(()=>{if(comparing&&pair&&(pair.x.key!==axes.x||pair.y.key!==axes.y))choose(axes.x,axes.y);},[comparing,pair,axes]);
 const continued=!axes?undefined:local?{x:local.identity.fields.indexOf(axes.x),y:local.identity.fields.indexOf(axes.y),logX:axes.logX,logY:axes.logY}:
  pair?.x.key===axes.x&&pair.y.key===axes.y?{x:0,y:1,logX:axes.logX,logY:axes.logY}:undefined;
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
  createSubset(params.sourceId,[...(checked.length===1?checked[0].filters:[]),...added].map(filter=>({...filter,id:crypto.randomUUID()})),api.id);
 }
 const [notice,setNotice]=useState('');
 const label=t(titles[kind])+' '+number;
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
  setOrigins(source?.local?localOrigins(source.original??source.local,index,fields):observationOrigins(source?.references?.[index]?.measurements??[]));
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
 {root.related&&source?.name&&<div className="note panel-source">{t('Source')}: {source.name}</div>}
 <PanelDataBar target={target} sourceId={params.sourceId} series={choices} shown={members?members.ids.size:sourceRows(baseSource)} total={members?.total??sourceRows(baseSource)}
  union={checked.length>1&&kind!=='crossplot'} addable={kind==='crossplot'&&!!axes}>
  {kind!=='table'&&<ChartSettingsButton id={api.id}/>}
 </PanelDataBar>
 {kind!=='histogram'&&<SelectionActions/>}
 {currentSource?.versions&&currentSource.versions.length>1&&<label>{t('Input revision')}<select value={pinned} onChange={e=>setPinned(e.target.value)}><option value="">{t('Current revision')}</option>{currentSource.versions.map(id=><option key={id} value={id}>{id}</option>)}</select></label>}
 {elsewhere&&<p className="note" role="status">{t('The checked subsets belong to another table and are not applied here.')}</p>}
 {members?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
 {members&&!members.ids.size&&<p className="note" role="status">{t('No rows match the checked subsets.')}</p>}
 {notice&&<p role="alert">{t(notice)}</p>}
 {kind==='table'&&pair&&<div className="dock-controls chart-axes" role="group" aria-label={t('Table measurements')}><PairControls labels={['First measurement','Second measurement']} pair={pair} choose={choose}/></div>}
 {kind==='table'&&pair&&!source?.table&&<p className="note" role="status">{t('No sample has exactly one value of each measurement. Choose another pair.')}</p>}
 {kind==='crossplot'&&!comparing&&pair&&!source?.table&&<><div className="dock-controls chart-axes" role="group" aria-label={t('Chart axes')}><PairControls pair={pair} choose={choosePair}/></div>
  <p className="note" role="status">{t('No sample has exactly one value of each measurement. Choose another pair.')}</p></>}
 {comparing&&own?<ComparisonPanel target={target} panel={api.id} label={label} settingsTarget={settingsTarget} kept={kept} source={own} choices={choices} axes={axes} setAxes={setAxes} onOrigins={setOrigins}/>:
  kind==='crossplot'&&source?.table?<CrossplotPanel kept={kept} onlySeries={only&&{id:only.id,name:only.name,color:only.color}} view={continued} onAxes={onAxes} key={pair&&pair.x.key+pair.y.key} pairControls={pair&&(swapped=><PairControls pair={pair} swapped={swapped} choose={choosePair}/>)} settingsTarget={settingsTarget} table={source.table} decimal={source.decimal} initialLogY={pair?pair.y.property.includes('permeability'):source.initialLogY} rowIds={source.rowIds} onInspect={inspect}
  input={input} axisSource={{id:api.id,label,fields:axisFields}}
  exportSource={source.local&&!source.references?{source:source.local.identity.source,revision:source.revision??'original',fields:source.local.identity.fields,rowRefs:source.rowIds,
   origins:(row,fields)=>localOrigins(source.original??source.local!,row,fields)}:undefined}/>:kind==='histogram'&&(columns||source?.table)?<HistogramPanel settingsTarget={settingsTarget} {...columns?{table:columns.table,decimal:'.',columns:columns.schema.fields,
   rowIds:columns.records.map(record=>record.ref!),repeated:index=>columns.repeated.get(columns.schema.fields[index].ref)?.size??0,initialColumn:initialGroup(columns.schema.fields)}:
   {table:source!.table!,decimal:source!.decimal,columns:source!.table!.headers.map((_,index)=>source!.local?.units?.[index]??{}),rowIds:source!.rowIds,initialColumn:numericColumns(source!.table!,source!.decimal)[0]}}/>:kind==='table'&&source?.table?<TablePanel key={pair&&pair.x.key+pair.y.key} saveFilters={saveFilters} table={source.table} decimal={source.decimal} rowIds={source.rowIds} source={source.local} original={source.original} revision={source.revision} corrections={source.corrections} historyForExport={currentSource?.corrections?.history} references={source.references} onInspect={inspect}/>:kind==='curve'&&source?.scientific?<LinkedCurvePanel rows={members?.ids} source={source} settingsTarget={settingsTarget} inspect={inspectCurve}/>:!((kind==='crossplot'||kind==='table')&&pair)&&<Callout intent="warning">{t("No compatible source data.")}</Callout>}
 {origins&&<OriginDialog records={origins} onClose={()=>setOrigins(undefined)}/>}
 </div>
 {kind!=='table'&&<ChartSettingsBlock id={api.id}/>}
 </div></section></CategoriesOffContext.Provider>;
}
/** Conditions of a subset. A new one is a draft of its tab until it is created. */
type SubsetTab={subsetId:string;draft?:Subset;/** Chart that asked for the subset. */panel?:string};
function SubsetPanel({api,params}:IDockviewPanelProps<SubsetTab>){
 const root=useContext(DockSource)!;
 const {subsets,saveSubset,setViews}=useSession();
 const {drafts}=useContext(PanelMenuContext)!;
 const subset=subsets.find(item=>item.id===params.subsetId)??params.draft;
 const onDirty=useCallback((dirty:boolean)=>{if(dirty)drafts.add(api.id);else drafts.delete(api.id);},[drafts,api.id]);
 const close=useCloseTab(api);
 if(!subset)return null;
 function save(next:Subset){
  saveSubset(next);
  if(!params.draft)return;
  const target={screen:root.id,panel:params.panel};
  setViews(previous=>viewOf(previous,target).subsets.length<MAX_SERIES?checkSubset(previous,target,next.id):previous);
  drafts.delete(api.id);
  api.close();
 }
 return <section className="dock-panel" data-testid="dock-panel-subset"><div className="dock-panel-content">
  <SubsetConditions key={subset.id} subset={subset} created={!!params.draft} source={root.sources.find(source=>source.id===subset.sourceId)} save={save}
   onDirty={onDirty} cancel={close}/>
 </div></section>;
}
/** Depth tracks of one well. The well stays with the panel, core comes from any dataset of the session. */
function LogsPanel({api}:IDockviewPanelProps){
 const t=useTranslation();
 const root=useContext(DockSource)!,{cores,chooseCore}=useContext(PanelDataContext)!;
 const {subsets,views}=useSession();
 const {number}=panelIdentity(api.id),label=t(titles.tracks)+' '+number;
 const settingsTarget=useChartSettingsHost(api.id,label,true);
 const logs=root.logs??[],own=logs.find(item=>item.id===root.id);
 const [chosen,setChosen]=useState('');
 const source=own??logs.find(item=>item.id===chosen)??logs[0];
 const onCore=useCallback((sourceId:string|null)=>chooseCore(api.id,sourceId),[chooseCore,api.id]);
 const view=viewOf(views,{screen:root.id,panel:api.id}),coreId=cores[api.id];
 // Checked subsets narrow core points. Log curves have no rows of the dataset.
 const checked=useMemo(()=>subsets.filter(subset=>subset.sourceId===coreId&&view.subsets.includes(subset.id)),[subsets,coreId,view.subsets]);
 const core=root.sources.find(item=>item.id===coreId);
 const members=useMemo(()=>checkedRows(core,checked),[core,checked]);
 return <CategoriesOffContext.Provider value={view.off}><section className="dock-panel" data-testid="dock-panel-tracks" aria-label={label}><div className="dock-panel-frame"><div className="dock-panel-content">
  <div className="panel-data">
   {!own&&logs.length>1&&<label className="panel-source">{t('Well logs')} <select value={source?.id} onChange={event=>{setChosen(event.target.value);onCore(null);}}>{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
   {members&&<span className="note" role="status">{t('Core')}: {checked.map(subset=>subset.name).join(', ')}</span>}
   <span className="panel-data-spacer"/><ChartSettingsButton id={api.id}/>
  </div>
  {members?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
  {coreId&&<SelectionActions/>}
  {source?<TracksPanel key={source.id} source={source} sources={logs} cores={root.sources} coreRows={members?.ids} preferredCore={root.id} onCore={onCore} settingsTarget={settingsTarget} label={label}/>
   :<Callout intent="warning">{t('No compatible source data.')}</Callout>}
 </div><ChartSettingsBlock id={api.id}/></div></section></CategoriesOffContext.Provider>;
}
const components={analysis:Panel,tracks:LogsPanel,subset:SubsetPanel};
/** Conditions that were changed but not applied are discarded only with consent. */
function useCloseTab(api:{id:string;close:()=>void}){
 const t=useTranslation();
 const {drafts}=useContext(PanelMenuContext)!;
 return ()=>{
  if(drafts.has(api.id)&&!window.confirm(t('The changed conditions are not applied. Close the tab?')))return;
  drafts.delete(api.id);
  api.close();
 };
}
const isChartTab=(id:string)=>id.startsWith('analysis-');
function useTabLabel(id:string,params:Partial<SubsetTab>){
 const t=useTranslation();
 const {subsets}=useSession();
 if(!isChartTab(id))return params.draft?t('New subset'):t('Conditions: ')+(subsets.find(item=>item.id===params.subsetId)?.name??'');
 const {kind,number}=panelIdentity(id);
 return t(titles[kind])+' '+number;
}
function PanelTab({api,params}:IDockviewPanelHeaderProps<Partial<SubsetTab>>){
 const t=useTranslation();
 const root=useContext(DockSource)!;
 const {views}=useSession();
 const {column}=useContext(PanelMenuContext)!;
 const close=useCloseTab(api);
 const label=useTabLabel(api.id,params);
 useEffect(()=>{api.setTitle(label);},[api,label]);
 const side=column(api.id);
 return <div className="dock-tab">
  <span>{label}</span>
  {isChartTab(api.id)&&isDetached(views,{screen:root.id,panel:api.id})&&<Tag minimal intent="primary">{t('Own set')}</Tag>}
  <span className="dock-tab-actions">
  {side&&<Popover placement="bottom-start" content={<Menu aria-label={t('Tab actions')+': '+label}>
    <MenuItem icon={side.right?'arrow-left':'add-column-right'} text={t(side.right?'Move back to the left':'Place on the right')} disabled={!side.move}
     labelElement={side.reason&&<span className="note">{t(side.reason)}</span>} onClick={side.move}/>
    <MenuItem icon="cross" text={t('Close')} onClick={close}/></Menu>}>
   <Button small minimal icon="more" aria-label={t('Tab actions')+': '+label} onPointerDown={event=>event.stopPropagation()}/></Popover>}
  <Button small minimal icon="cross" aria-label={t("Close ")+label} onPointerDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();close();}}/></span>
 </div>;
}
const minHeight=380,maxHeight=2200;
const limitHeight=(height:number)=>Math.min(maxHeight,Math.max(minHeight,Math.round(height)));
const kinds:Kind[]=['crossplot','histogram','curve','table','tracks'];
type Column={right:boolean;/** Absent when the tab cannot move. */move?:()=>void;reason?:string};
type PanelMenu={add:(kind:Kind,id?:string,group?:string)=>void;available:(kind:Kind,id?:string)=>boolean;related?:PanelSource;
 column:(id:string)=>Column|undefined;/** Tabs whose conditions are changed and not applied. */drafts:Set<string>};
const PanelMenuContext=createContext<PanelMenu|null>(null);
function AddPanelMenu({group}:{group?:Pick<IDockviewHeaderActionsProps['group'],'id'>}){
 const t=useTranslation();
 const actions=useContext(PanelMenuContext);
 if(!actions)return null;
 return <Popover placement="bottom-end" content={<Menu aria-label={t("Panel types")}>
  {kinds.map(kind=><MenuItem key={kind} text={t(titles[kind])} disabled={!actions.available(kind)}
   onClick={()=>actions.add(kind,undefined,group?.id)}/>)}
  {actions.related&&kinds.filter(kind=>kind!=='tracks').map(kind=><MenuItem key={'related-'+kind} text={t(titles[kind])+' · '+actions.related!.name} disabled={!actions.available(kind,actions.related!.id)} onClick={()=>actions.add(kind,actions.related!.id,group?.id)}/>)}
 </Menu>}>
  <Button small minimal icon="plus" aria-label={t("Add tab")} title={t("Add tab")}/>
 </Popover>;
}
export default function DockWorkspace(source:Source){
 const fallback=useId();
 const id=source.id??fallback;
 const rowIds=useMemo(()=>source.rowIds??source.references?.map(reference=>reference.sample)??source.table?.rows.map((_,index)=>rowRef(localSourceRef(id),String(index+1)))??[],[source.rowIds,source.references,source.table,id]);
 const [snapshot,setSnapshot]=useState({table:source.table,revision:0});
 if(!source.local&&snapshot.table!==source.table)setSnapshot({table:source.table,revision:snapshot.revision+1});
 return <DockWorkspaceLayout key={snapshot.revision} {...source} id={id} rowIds={rowIds}/>;
}

const narrowWindow='(max-width: 959px)';
const leftEdge=(group:{element:HTMLElement})=>group.element.getBoundingClientRect().left;
function DockWorkspaceLayout(source:WorkspaceSource){
 const t=useTranslation();
 const api=useRef<DockviewApi|null>(null),sequence=useRef(0);
 const [message,setMessage]=useState('');
 const session=useSession();
 const {subsets,views,setViews,setActive,register}=session;
 const drafts=useRef(new Set<string>()).current;
 // Dataset with the core of each track tab. The link acts whether or not the tab follows the screen.
 const [cores,setCores]=useState<Readonly<Record<string,string>>>({});
 const chooseCore=useCallback((panel:string,sourceId:string|null)=>setCores(({[panel]:_,...rest})=>sourceId?{...rest,[panel]:sourceId}:rest),[]);
 const activeSubscription=useRef<{dispose:()=>void}|null>(null);
 useEffect(()=>()=>activeSubscription.current?.dispose(),[]);
 const layoutId=useId();
 const layout=useRef<HTMLDivElement>(null);
 const drag=useRef<{pointer:number;y:number;height:number}|null>(null);
 const [height,setHeight]=useState<number|null>(null);
 const currentHeight=()=>layout.current?.offsetHeight??minHeight;
 const [dark,setDark]=useState(()=>document.documentElement.dataset.theme==='dark');
 useEffect(()=>{const root=document.documentElement;const update=()=>setDark(root.dataset.theme==='dark');const observer=new MutationObserver(update);observer.observe(root,{attributes:true,attributeFilter:['data-theme']});update();return()=>observer.disconnect();},[]);
 const scalarGroups=useMemo(()=>!source.local&&source.scientific?measurementGroups(source.scientific).groups.length:0,[source.local,source.scientific]);
 const wellLogs=source.logs?.some(item=>item.id===source.id);
 const available=(kind:Kind,id=source.id)=>{if(kind==='tracks')return !!source.logs?.length;const target=id===source.id?source:source.related?.id===id?source.related:undefined;return kind==='curve'?!!target?.scientific:!!target?.table||target===source&&scalarGroups>(kind==='histogram'?0:1);};
 const createSubset=useCallback((sourceId:string,filters?:SubsetFilter[],panel?:string)=>{
  const names=new Set(subsets.map(subset=>subset.name));
  let number=subsets.length+1;
  while(names.has(t('Subset')+' '+number))number++;
  openSubset({id:crypto.randomUUID(),sourceId,name:t('Subset')+' '+number,
   filters:filters??[{id:crypto.randomUUID(),field:firstField(source.sources.find(item=>item.id===sourceId)),operator:'filled',value:'',upper:'',categories:[],lowerClosed:true,upperClosed:false}]},true,panel);
 },[subsets,source.sources,t]);
 function openSubset(subset:Subset,created:boolean,panel?:string){
  const dock=api.current;
  if(!dock)return;
  const id='subset-'+subset.id,open=dock.getPanel(id);
  if(open){open.api.setActive();return;}
  if(!room(dock))return;
  const params:SubsetTab={subsetId:subset.id,panel:panel??(dock.activePanel&&isChartTab(dock.activePanel.id)?dock.activePanel.id:undefined),...(created?{draft:subset}:{})};
  dock.addPanel({id,component:'subset',title:subset.name,renderer:'always',params,...place(dock)});
 }
 const place=(dock:DockviewApi,group?:string)=>{
  const target=group?dock.groups.find(item=>item.id===group):undefined;
  const panel=dock.activePanel?.id??dock.panels[0]?.id;
  return target?{position:{referenceGroup:target.id,direction:'within' as const}}:panel?{position:{referencePanel:panel,direction:'within' as const}}:{};
 };
 function room(dock:DockviewApi){
  const free=dock.panels.length<MAX_PANELS;
  setMessage(free?'':'Panel limit reached. Close a tab first.');
  return free;
 }
 // Conditions of a deleted subset close together with it.
 useEffect(()=>{
  for(const panel of api.current?.panels??[]){
   const params=panel.params as Partial<SubsetTab>|undefined;
   if(!isChartTab(panel.id)&&!params?.draft&&!subsets.some(subset=>subset.id===params?.subsetId))panel.api.close();
  }
 },[subsets]);
 const [ready,setReady]=useState(false);
 const commands=useRef({openSubset,createSubset,cores});
 commands.current={openSubset,createSubset,cores};
 useEffect(()=>{
  if(!ready)return;
  return register(source.id,{
   openSubset:(subset,sourceId)=>subset?commands.current.openSubset(subset,false):commands.current.createSubset(sourceId),
   panels:()=>api.current?.panels.filter(panel=>isChartTab(panel.id)).map(panel=>({panel:panel.id,sourceId:commands.current.cores[panel.id]??String(panel.params?.sourceId)}))??[],
  });
 },[ready,register,source.id]);
 // The object panel shows the checkboxes of the active tab.
 const [activeId,setActiveId]=useState<string>();
 const relatedId=source.related?.id,coreId=activeId===undefined?undefined:cores[activeId];
 useEffect(()=>{
  const chart=activeId!==undefined&&isChartTab(activeId)?panelIdentity(activeId):undefined;
  const sourceId=String((chart&&api.current?.getPanel(activeId!)?.params?.sourceId)??source.id);
  setActive(source.id,{panel:chart&&activeId,sourceId,title:chart?titles[chart.kind]:'',number:chart?.number??0,sources:[source.id,relatedId,coreId].filter(id=>id!==undefined)});
 },[activeId,relatedId,coreId,source.id,setActive]);

 // Two columns at most. A narrow window has one, and its tabs return to it.
 const [narrow,setNarrow]=useState(()=>matchMedia(narrowWindow).matches);
 const [columns,setColumns]=useState('');
 function column(id:string):Column|undefined{
  const dock=api.current,panel=dock?.getPanel(id);
  if(!dock||!panel)return;
  const own=panel.group,other=dock.groups.find(group=>group!==own);
  const right=!!other&&leftEdge(own)>leftEdge(other);
  const reason=right?undefined:narrow?'The window is too narrow for two columns.':!other&&own.panels.length<2?'Add another tab first.':undefined;
  return {right,reason,move:reason?undefined:()=>panel.api.moveTo({group:other??dock.addGroup({direction:'right'})})};
 }
 useEffect(()=>{
  const query=matchMedia(narrowWindow);
  const update=()=>{
   setNarrow(query.matches);
   const dock=api.current;
   if(!query.matches||!dock||dock.groups.length<2)return;
   const active=dock.activePanel,[left,...rest]=[...dock.groups].sort((a,b)=>leftEdge(a)-leftEdge(b));
   for(const panel of rest.flatMap(group=>[...group.panels]))panel.api.moveTo({group:left});
   active?.api.setActive();
  };
  query.addEventListener('change',update);
  return ()=>query.removeEventListener('change',update);
 },[]);

 // Rows of compared datasets take part in the selection as well.
 const comparedIds=JSON.stringify([...new Set([...screenSeries(views,source.id).map(item=>item.sourceId),...Object.values(cores)])].sort());
 const compared=useMemo(()=>{
  const ids=new Set<string>(JSON.parse(comparedIds));
  return source.sources.filter(item=>item.id!==source.id&&ids.has(item.id)).flatMap(item=>item.local?item.local.identity.rows:item.scientific?.samples.map(sampleIdentity)??[]);
 },[comparedIds,source.sources,source.id]);
 const scopeRows=useMemo(()=>[...new Set([...compared,...source.rowIds,...(source.related?.rowIds??[]),...(source.scientific?.samples.map(sampleIdentity)??[])])],[compared,source.rowIds,source.related?.rowIds,source.scientific]);
 function add(kind:Kind,sourceId=source.id,group?:string){
  const dock=api.current;
  if(!dock||!available(kind,sourceId)||!room(dock))return;
  const id=++sequence.current,label=titles[kind]+' '+id;
  dock.addPanel({id:'analysis-'+kind+'-'+id,component:kind==='tracks'?'tracks':'analysis',title:label,renderer:'always',params:{sourceId},...place(dock,group)});
 }
 function onReady(event:DockviewReadyEvent){
  const dock=api.current=event.api;
  activeSubscription.current?.dispose();
  const subscriptions=[
   dock.onDidActivePanelChange(({panel})=>setActiveId(panel?.id)),
   dock.onDidRemovePanel(panel=>{setViews(previous=>closePanel(previous,{screen:source.id,panel:panel.id}));chooseCore(panel.id,null);}),
   // Tab menus depend on the columns and on the number of tabs in them.
   dock.onDidLayoutChange(()=>setColumns(dock.groups.map(group=>group.id+group.panels.length).join())),
  ];
  activeSubscription.current={dispose:()=>subscriptions.forEach(item=>item.dispose())};
  if(source.table)add('crossplot');
  else if(wellLogs)add('tracks');
  setReady(true);
 }
 const menu={add,available,related:source.related,column,drafts};
 const panelData=useMemo(()=>({sources:source.sources,createSubset,cores,chooseCore}),[source.sources,createSubset,cores,chooseCore]);
 return <section className="dock-workspace" data-testid="dock-workspace" data-columns={columns}>
 <WorkspaceSelection enabled={!!source.table||!!source.scientific||!!wellLogs} rows={scopeRows} relation={source.relation} screen={source.id}>
 {message&&<Callout intent="warning">{t(message)}</Callout>}
 <div className="dock-workspace-grid" style={height===null?undefined:{'--dock-height':height+'px'} as CSSProperties}>
 <AxisLinks><ChartSettingsProvider>
 <DockSource.Provider value={source}><PanelDataContext.Provider value={panelData}>
 <PanelMenuContext.Provider value={menu}>
 <div className="dock-layout" id={layoutId} ref={layout}><DockviewReact components={components} defaultTabComponent={PanelTab} rightHeaderActionsComponent={AddPanelMenu} watermarkComponent={AddPanelMenu} disableDnd onReady={onReady} theme={dark?themeDark:themeLight} defaultRenderer="always" disableFloatingGroups/></div>
 </PanelMenuContext.Provider>
 </PanelDataContext.Provider></DockSource.Provider>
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
