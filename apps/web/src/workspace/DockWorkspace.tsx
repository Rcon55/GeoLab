import {useCallback,useEffect,useRef,useState,useMemo,useId} from 'react';
import type {CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import ChartInspector, {RegisterChartSettings, useChartSettingsHost} from './ChartInspector';
import type {ChartSettingsHost} from './ChartInspector';
import {Button,Callout,HTMLSelect,Tag} from '@blueprintjs/core';
import {DockviewReact,themeDark,themeLight,type DockviewApi,type DockviewReadyEvent,type IDockviewPanelProps,type IDockviewPanelHeaderProps} from 'dockview-react';
import 'dockview-react/dist/styles/dockview.css';
import './workspace.css';
import type {Table,Decimal} from '../data';
import {distribution,numberCell} from '../data';
import type {QueryInput} from '../scientificQuery';
import Crossplot from '../visualization/Crossplot';
import {HistogramChart} from '../visualization/charts';
import CurvePlot from '../CurvePlot';

type Source={table:Table|null;decimal:Decimal;scientific?:QueryInput;sourceLabel:string;initialLogY?:boolean};
type Kind='crossplot'|'histogram'|'table'|'curve';
type Params=Source & {kind:Kind;label:string};
const titles:Record<Kind,string>={crossplot:'Crossplot',histogram:'Histogram',table:'Table',curve:'Curve plot'};
const MAX_PANELS=12;
function numericColumns(table:Table,decimal:Decimal){return table.headers.map((_,i)=>i).filter(i=>table.rows.some(row=>numberCell(row[i]??'',decimal)!==null));}
function Histogram({table,decimal,settingsTarget}:{table:Table;decimal:Decimal;settingsTarget:HTMLElement}){
 const [column,setColumn]=useState(()=>numericColumns(table,decimal)[0]??0),[bins,setBins]=useState(20);
 const result=useMemo(()=>distribution(table,column,decimal,bins),[table,column,decimal,bins]);
 return <>{createPortal(<div className="dock-controls"><label>Histogram column<HTMLSelect value={column} onChange={e=>setColumn(Number(e.target.value))}>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</HTMLSelect></label><label>Bins<HTMLSelect value={bins} onChange={e=>setBins(Number(e.target.value))}>{[10,20,30,50].map(n=><option key={n}>{n}</option>)}</HTMLSelect></label></div>,settingsTarget)}{result.count?<HistogramChart bins={result.bins} label={table.headers[column]}/>:<Callout>No numeric values in this column.</Callout>}</>;
}
function TablePanel({table}:{table:Table}){
 const [page,setPage]=useState(0),[size,setSize]=useState(50);
 const total=Math.max(1,Math.ceil(table.rows.length/size));
 return <><div className="dock-controls"><Button small icon="chevron-left" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</Button><span>Page {page+1} / {total}</span><Button small rightIcon="chevron-right" disabled={page+1>=total} onClick={()=>setPage(p=>p+1)}>Next</Button><label>Rows per page<HTMLSelect value={size} onChange={e=>{setSize(Number(e.target.value));setPage(0);}}>{[20,50,100].map(n=><option key={n}>{n}</option>)}</HTMLSelect></label></div><div className="table-scroll" tabIndex={0}><table><thead><tr>{table.headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{table.rows.slice(page*size,(page+1)*size).map((row,i)=><tr key={i}>{row.map((v,j)=><td title={v} key={j}>{v||'—'}</td>)}</tr>)}</tbody></table></div><p className="note">{table.rows.length} source rows · no aggregation</p></>;
}
function CrossplotPanel({table,decimal,initialLogY,settingsTarget}:{table:Table;decimal:Decimal;initialLogY?:boolean;settingsTarget:HTMLElement}){
 const [selected,setSelected]=useState<number[]|null>(null);
 const columns=useMemo(()=>numericColumns(table,decimal),[table,decimal]);
 return <Crossplot settingsTarget={settingsTarget} table={table} decimal={decimal} initialX={columns[0]??0} initialY={columns[1]??columns[0]??Math.min(1,table.headers.length-1)} initialLogY={initialLogY} selected={selected} setSelected={setSelected}/>;
}
function Panel({params,api}:IDockviewPanelProps<Params>){
 const {kind,table,decimal,scientific,label,initialLogY}=params;
 const settingsTarget=useChartSettingsHost(api.id,label,kind!=='table');
 return <section className="dock-panel" data-testid={'dock-panel-'+kind} aria-label={label}>
 <div className="dock-panel-content">
 {kind==='crossplot'&&table?<CrossplotPanel settingsTarget={settingsTarget} table={table} decimal={decimal} initialLogY={initialLogY}/>:kind==='histogram'&&table?<Histogram settingsTarget={settingsTarget} table={table} decimal={decimal}/>:kind==='table'&&table?<TablePanel table={table}/>:kind==='curve'&&scientific?<CurvePlot settingsTarget={settingsTarget} data={scientific} embedded/>:<Callout intent="warning">No compatible source data.</Callout>}
 </div></section>;
}
const components={analysis:Panel};
function PanelTab({api,params}:IDockviewPanelHeaderProps<Params>){
 const label=params.label;
 return <div className="dock-tab">
  <span>{label}</span>
  <Button small minimal icon="cross" aria-label={'Close '+label} onPointerDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();api.close();}}/>
 </div>;
}
const minHeight=380,maxHeight=2200;
const limitHeight=(height:number)=>Math.min(maxHeight,Math.max(minHeight,Math.round(height)));
type Placement='right'|'below'|'within';
export default function DockWorkspace(source:Source){
 const api=useRef<DockviewApi|null>(null),sequence=useRef(0);
 const [ready,setReady]=useState(false),[placement,setPlacement]=useState<Placement>('right'),[message,setMessage]=useState('');
 const [hosts,setHosts]=useState<ChartSettingsHost[]>([]);
 const [collapsed,setCollapsed]=useState(false);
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
 function add(kind:Kind,where:Placement=placement,reference?:string){
  const dock=api.current;if(!dock)return;
  if(dock.panels.length>=MAX_PANELS){setMessage('Limit of '+MAX_PANELS+' panels reached. Close a panel first.');return;}
  if(kind==='curve'?!source.scientific:!source.table)return;
  const id=++sequence.current,label=titles[kind]+' '+id;
  const ref=reference??dock.activePanel?.id??dock.panels[0]?.id;
  dock.addPanel({id:'analysis-'+id,component:'analysis',title:label,params:{...source,kind,label},renderer:'always',...(ref?{position:{referencePanel:ref,direction:where}}:{})});
  setMessage('');
 }
 function onReady(event:DockviewReadyEvent){
  api.current=event.api;
  if(source.table){add('crossplot');add('table','right','analysis-1');}
  if(source.scientific)add('curve',source.table?'below':'right',source.table?'analysis-1':undefined);
  setReady(true);
 }
 return <section className="dock-workspace" data-testid="dock-workspace">
 <div className="dock-toolbar"><div className="dock-source"><strong>{source.sourceLabel}</strong><Tag minimal>{source.table?source.table.rows.length+' scalar/table rows':'Experiment source'}</Tag></div><div className="dock-actions">
 <label>New panel position<HTMLSelect value={placement} onChange={e=>setPlacement(e.target.value as Placement)} options={[{label:'Right split',value:'right'},{label:'Below split',value:'below'},{label:'Tab in group',value:'within'}]}/></label>
 <Button small icon="plus" disabled={!ready||!source.table} onClick={()=>add('crossplot')}>Add crossplot</Button>
 <Button small icon="plus" disabled={!ready||!source.table} onClick={()=>add('histogram')}>Add histogram</Button>
 <Button small icon="plus" disabled={!ready||!source.table} onClick={()=>add('table')}>Add table</Button>
 <Button small icon="plus" disabled={!ready||!source.scientific} title={!source.scientific?'Requires structured experiment and step identities from the database':undefined} onClick={()=>add('curve')}>Add curve plot</Button></div></div>
 {message&&<Callout intent="warning">{message}</Callout>}
 <div className={'dock-workspace-grid'+(collapsed?' dock-inspector-collapsed':'')} style={height===null?undefined:{'--dock-height':height+'px'} as CSSProperties}>
 <RegisterChartSettings.Provider value={register}>
 <div className="dock-layout" id={layoutId} ref={layout}><DockviewReact components={components} defaultTabComponent={PanelTab} onReady={onReady} theme={dark?themeDark:themeLight} defaultRenderer="always" disableFloatingGroups/></div>
 </RegisterChartSettings.Provider>
 <ChartInspector hosts={hosts} collapsed={collapsed} onToggle={()=>setCollapsed(value=>!value)}/>
 </div>
 <div className="dock-resize-handle" role="separator" aria-label="Resize workspace vertically"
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
 </section>;
}
