import {useTranslation} from "../i18n";
import {createContext,useContext,useCallback,useEffect,useRef,useState,useMemo,useId} from 'react';
import type {CSSProperties} from 'react';
import {AxisLinks} from './AxisLinks';
import {publishedInput,publishedPair} from '../visualization/crossplotSource';
import {measurementGroups,pairGroups} from '../scientificQuery';
import type {Group} from '../scientificQuery';
import {firstChart} from '../visualization/firstChart';
import {memorySchema,memoryRecords} from './tableAdapter';
import ChartInspector, {RegisterChartSettings, useChartSettingsHost} from './ChartInspector';
import type {ChartSettingsHost} from './ChartInspector';
import {Button,Callout,Menu,MenuItem,Popover} from '@blueprintjs/core';
import {DockviewReact,themeDark,themeLight,type DockviewApi,type DockviewReadyEvent,type IDockviewPanelProps,type IDockviewPanelHeaderProps} from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import './workspace.css';
import type {Table,Decimal} from '../data';
import {numberCell} from '../data';
import type {QueryInput} from '../scientificQuery';
import Crossplot from '../visualization/Crossplot';
import HistogramEditor from '../visualization/HistogramEditor';
import CurvePlot from '../CurvePlot';
import TablePanel from './TablePanel';
import {WorkspaceSelection,useWorkspaceSelection,useScientificSelection} from './WorkspaceSelection';
import type {Row} from '../databaseQuery';
import type {RowRef,RelationIndex} from '../../../../src/geolab/identity';
import {localMeasurementRef,localSourceRef,rowRef} from '../../../../src/geolab/identity';
import {sampleIdentity} from '../scientificIdentity';
import type {Curve} from '../curveModel';
import type {IdentifiedTable} from './relations';
import OriginDialog,{localOrigins,observationOrigins} from './OriginDialog';
import type {OriginRecord} from './OriginDialog';
import type {CorrectionControls} from './TableView';

type PanelSource={id:string;name?:string;table:Table|null;decimal:Decimal;scientific?:QueryInput;initialLogY?:boolean;rowIds:readonly RowRef[];local?:IdentifiedTable;references?:{sample:string;measurements:Row[]}[];curveRevision?:string;original?:IdentifiedTable;revision?:string;corrections?:CorrectionControls;versions?:string[];resolveRevision?:(revision:string)=>{local:IdentifiedTable;scientific?:QueryInput}};
type Source=Omit<PanelSource,'id'|'rowIds'>&{id?:string;rowIds?:readonly RowRef[];related?:PanelSource;relation?:RelationIndex};
type WorkspaceSource=PanelSource&{related?:PanelSource;relation?:RelationIndex};
type Kind='crossplot'|'histogram'|'table'|'curve';
const DockSource=createContext<WorkspaceSource|null>(null);
function panelIdentity(id:string){
 const [,kind,number]=id.split('-');
 return {kind:kind as Kind,number:Number(number)};
}
const titles:Record<Kind,string>={crossplot:'Crossplot',histogram:'Histogram',table:'Table',curve:'Curve plot'};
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
function PairControls({pair,swapped=false,choose}:{pair:PublishedPair;swapped?:boolean;choose:(x:string,y:string)=>void}){
 const t=useTranslation();
 const x=swapped?pair.y:pair.x,y=swapped?pair.x:pair.y;
 // Choosing the measurement of the other axis exchanges the two.
 const select=(label:string,own:Group,other:Group,change:(own:string,other:string)=>void)=><label>{t(label)}<select value={own.key} title={own.label}
  onChange={event=>change(event.target.value,event.target.value===other.key?own.key:other.key)}>
  {pair.groups.map(group=><option key={group.key} value={group.key}>{group.label} ({group.sampleCount})</option>)}</select></label>;
 return <>{select('X axis',x,y,choose)}{select('Y axis',y,x,(own,other)=>choose(other,own))}</>;
}
function CrossplotPanel({pairControls,table,decimal,initialLogY,settingsTarget,rowIds,onInspect,exportSource,axisSource,input}:{pairControls?:React.ComponentProps<typeof Crossplot>['pairControls'];input?:React.ComponentProps<typeof Crossplot>["input"];axisSource?:React.ComponentProps<typeof Crossplot>['axisSource'];exportSource?:React.ComponentProps<typeof Crossplot>['exportSource'];table:Table;decimal:Decimal;initialLogY?:boolean;settingsTarget:HTMLElement;rowIds:readonly string[];onInspect:(row:number,fields:number[])=>void}){
 const selection=useWorkspaceSelection(rowIds)!;
 const columns=useMemo(()=>numericColumns(table,decimal),[table,decimal]);
 // Published pairs always occupy the first two columns.
 const suggested=input?.scalar?{x:0,y:1,logY:initialLogY??false}:firstChart(input?.schema.fields.map(field=>field.quantity)??[]);
 const [axes,setAxes]=useState(suggested);
 // Units declared later complete the choice. A chart on screen keeps its own axes.
 if(!axes&&suggested)setAxes(suggested);
 if(!axes)return <AxisChoice headers={table.headers} columns={columns} choose={(x,y)=>setAxes({x,y,logY:false})}/>;
 return <Crossplot pairControls={pairControls} input={input} settingsTarget={settingsTarget} table={table} decimal={decimal} initialX={axes.x} initialY={axes.y} initialLogY={axes.logY} anchors={selection.anchors} selected={selection.selected} setSelected={selection.setSelected} rowCategories={selection.categoriesByRow} onTogglePoint={selection.toggleRow} onInspect={onInspect} exportSource={exportSource} axisSource={axisSource}/>;
}
function LinkedCurvePanel({source,settingsTarget,inspect}:{source:PanelSource;settingsTarget:HTMLElement;inspect:(rows:Row[])=>void}){
 const selection=useScientificSelection();
 function curveRefs(curve:Curve):string[]{
  const rows=curve.points.flatMap(point=>[point.x?.row_ref,point.y?.row_ref]).filter((ref):ref is string=>typeof ref==='string');
  return rows.length?[...new Set(rows)]:[sampleIdentity({dataset_id:curve.datasetId??null,version:curve.version??null,sample_id:curve.sampleId})];
 }
 return <CurvePlot key={source.curveRevision??source.id} settingsTarget={settingsTarget} data={source.scientific!} embedded linked={selection?{selected:selection.selected,references:curveRefs,select:selection.setSelected,inspect:point=>inspect([point.x,point.y].filter((row):row is Row=>!!row))}:undefined}/>;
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
 const {pair,paired,choose}=usePublishedPair(baseSource,kind==='crossplot');
 const source=baseSource&&paired?{...baseSource,...paired}:baseSource;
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

 return <section className="dock-panel" data-testid={'dock-panel-'+kind} aria-label={label}>
 <div className="dock-panel-content">
 {root.related&&source?.name&&<div className="note panel-source">{t('Source')}: {source.name}</div>}
 {currentSource?.versions&&currentSource.versions.length>1&&<label>{t('Input revision')}<select value={pinned} onChange={e=>setPinned(e.target.value)}><option value="">{t('Current revision')}</option>{currentSource.versions.map(id=><option key={id} value={id}>{id}</option>)}</select></label>}
 {kind==='crossplot'&&pair&&!source?.table&&<><div className="dock-controls chart-axes" role="group" aria-label={t('Chart axes')}><PairControls pair={pair} choose={choose}/></div>
  <p className="note" role="status">{t('No sample has exactly one value of each measurement. Choose another pair.')}</p></>}
 {kind==='crossplot'&&source?.table?<CrossplotPanel key={pair&&pair.x.key+pair.y.key} pairControls={pair&&(swapped=><PairControls pair={pair} swapped={swapped} choose={choose}/>)} settingsTarget={settingsTarget} table={source.table} decimal={source.decimal} initialLogY={pair?pair.y.property.includes('permeability'):source.initialLogY} rowIds={source.rowIds} onInspect={inspect}
  input={input} axisSource={{id:api.id,label,fields:axisFields}}
  exportSource={source.local&&!source.references?{source:source.local.identity.source,revision:source.revision??'original',fields:source.local.identity.fields,rowRefs:source.rowIds,
   origins:(row,fields)=>localOrigins(source.original??source.local!,row,fields)}:undefined}/>:kind==='histogram'&&source?.table?<HistogramEditor settingsTarget={settingsTarget} table={source.table} decimal={source.decimal} initialColumn={numericColumns(source.table,source.decimal)[0]}/>:kind==='table'&&source?.table?<TablePanel table={source.table} decimal={source.decimal} rowIds={source.rowIds} source={source.local} original={source.original} revision={source.revision} corrections={source.corrections} historyForExport={currentSource?.corrections?.history} references={source.references} onInspect={inspect}/>:kind==='curve'&&source?.scientific?<LinkedCurvePanel source={source} settingsTarget={settingsTarget} inspect={inspectCurve}/>:!(kind==='crossplot'&&pair)&&<Callout intent="warning">{t("No compatible source data.")}</Callout>}
 {origins&&<OriginDialog records={origins} onClose={()=>setOrigins(undefined)}/>}
 </div></section>;
}
const components={analysis:Panel};
function PanelTab({api}:IDockviewPanelHeaderProps){
 const t=useTranslation();
 const {kind,number}=panelIdentity(api.id);
 const label=t(titles[kind])+' '+number;
 useEffect(()=>{api.setTitle(label);},[api,label]);
 return <div className="dock-tab">
  <span>{label}</span>
  <Button small minimal icon="cross" aria-label={t("Close ")+label} onPointerDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();api.close();}}/>
 </div>;
}
const minHeight=380,maxHeight=2200;
const limitHeight=(height:number)=>Math.min(maxHeight,Math.max(minHeight,Math.round(height)));
const kinds:Kind[]=['crossplot','histogram','curve','table'];
const PanelMenuContext=createContext<{add:(kind:Kind,id?:string)=>void;available:(kind:Kind,id?:string)=>boolean;related?:PanelSource}|null>(null);
function AddPanelMenu(){
 const t=useTranslation();
 const actions=useContext(PanelMenuContext);
 if(!actions)return null;
 return <Popover placement="bottom-end" content={<Menu aria-label={t("Panel types")}>
  {kinds.map(kind=><MenuItem key={kind} text={t(titles[kind])} disabled={!actions.available(kind)}
   onClick={()=>actions.add(kind)}/>)}
  {actions.related&&kinds.map(kind=><MenuItem key={'related-'+kind} text={t(titles[kind])+' · '+actions.related!.name} disabled={!actions.available(kind,actions.related!.id)} onClick={()=>actions.add(kind,actions.related!.id)}/>)}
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

function DockWorkspaceLayout(source:WorkspaceSource){
 const t=useTranslation();
 const api=useRef<DockviewApi|null>(null),sequence=useRef(0);
 const [message,setMessage]=useState('');
 const [hosts,setHosts]=useState<ChartSettingsHost[]>([]);
 const [collapsed,setCollapsed]=useState(true);
 const [activeId,setActiveId]=useState<string>();
 const [inspectorWidth,setInspectorWidth]=useState(270);
 const activeSubscription=useRef<{dispose:()=>void}|null>(null);
 useEffect(()=>()=>activeSubscription.current?.dispose(),[]);
 const layoutId=useId();
 const layout=useRef<HTMLDivElement>(null);
 const drag=useRef<{pointer:number;y:number;height:number}|null>(null);
 const [height,setHeight]=useState<number|null>(null);
 const currentHeight=()=>layout.current?.offsetHeight??minHeight;
 const register=useCallback((host:ChartSettingsHost)=>{
  setHosts(previous=>[...previous.filter(item=>item.id!==host.id),host]);
  return ()=>setHosts(previous=>previous.filter(item=>item!==host));
 },[]);
 const [dark,setDark]=useState(()=>document.documentElement.dataset.theme==='dark');
 useEffect(()=>{const root=document.documentElement;const update=()=>setDark(root.dataset.theme==='dark');const observer=new MutationObserver(update);observer.observe(root,{attributes:true,attributeFilter:['data-theme']});update();return()=>observer.disconnect();},[]);
 const pairable=useMemo(()=>!source.local&&!!source.scientific&&measurementGroups(source.scientific).groups.length>1,[source.local,source.scientific]);
 const available=(kind:Kind,id=source.id)=>{const target=id===source.id?source:source.related?.id===id?source.related:undefined;return kind==='curve'?!!target?.scientific:!!target?.table||kind==='crossplot'&&target===source&&pairable;};
 const scopeRows=useMemo(()=>[...new Set([...source.rowIds,...(source.related?.rowIds??[]),...(source.scientific?.samples.map(sampleIdentity)??[])])],[source.rowIds,source.related?.rowIds,source.scientific]);
 function add(kind:Kind,sourceId=source.id){
  const dock=api.current;if(!dock)return;
  if(dock.panels.length>=MAX_PANELS){setMessage('Panel limit reached. Close a tab first.');return;}
  if(!available(kind,sourceId))return;
  const id=++sequence.current,label=titles[kind]+' '+id;
  const ref=dock.activePanel?.id??dock.panels[0]?.id;
  dock.addPanel({id:'analysis-'+kind+'-'+id,component:'analysis',title:label,renderer:'always',params:{sourceId},...(ref?{position:{referencePanel:ref,direction:'within'}}:{})});
  setMessage('');
 }
 function onReady(event:DockviewReadyEvent){
  api.current=event.api;
  activeSubscription.current?.dispose();
  activeSubscription.current=event.api.onDidActivePanelChange(({panel})=>setActiveId(panel?.id));
  if(source.table)add('crossplot');
 }
 return <section className="dock-workspace" data-testid="dock-workspace">
 <WorkspaceSelection enabled={!!source.table||!!source.scientific} rows={scopeRows} relation={source.relation}>
 {message&&<Callout intent="warning">{t(message)}</Callout>}
 <div className={'dock-workspace-grid'+(collapsed?' dock-inspector-collapsed':'')} style={{'--inspector-width':inspectorWidth+'px',...(height===null?{}:{'--dock-height':height+'px'})} as CSSProperties}>
 <AxisLinks><RegisterChartSettings.Provider value={register}>
 <DockSource.Provider value={source}>
 <PanelMenuContext.Provider value={{add,available,related:source.related}}>
 <div className="dock-layout" id={layoutId} ref={layout}><DockviewReact components={components} defaultTabComponent={PanelTab} rightHeaderActionsComponent={AddPanelMenu} watermarkComponent={AddPanelMenu} disableDnd onReady={onReady} theme={dark?themeDark:themeLight} defaultRenderer="always" disableFloatingGroups/></div>
 </PanelMenuContext.Provider>
 </DockSource.Provider>
 </RegisterChartSettings.Provider>
 <ChartInspector hosts={hosts} activeId={activeId} width={inspectorWidth} onWidth={setInspectorWidth} collapsed={collapsed} onToggle={()=>setCollapsed(value=>!value)}/></AxisLinks>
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
