import {SeriesStylePanel} from './SeriesStylePanel';
import type {SeriesStyles} from './seriesStyle';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Table, Decimal } from '../data';
import { ScatterChart } from './charts';
import { scatterPoints, groupPoints } from './model';
import {ChartStylePanel,defaultChartStyle} from './ChartStylePanel';
import ScalePanel from './ScalePanel';
import {autoBounds,inBounds} from './scales';
import type {Bounds} from './scales';
import { useDetachedWindow } from './useDetachedWindow';

type Props={table:Table;decimal:Decimal;selected:number[]|null;setSelected:(ids:number[]|null)=>void;initialLogY?:boolean;initialX?:number;initialY?:number;settingsTarget?:HTMLElement;overlay?:ReadonlyMap<string,string>};
export default function Crossplot({table,decimal,selected,setSelected,initialLogY=false,initialX=0,initialY=Math.min(1,table.headers.length-1),settingsTarget,overlay}:Props){
  const [x,setX]=useState(initialX),[y,setY]=useState(initialY);
  const [logX,setLogX]=useState(false),[log,setLog]=useState(initialLogY),[inverseY,setInverseY]=useState(false);
  const [size,setSize]=useState(5),[opacity,setOpacity]=useState(.65);
  const [group,setGroup]=useState(-1),[chartRevision,setChartRevision]=useState(0);
  const [panels,setPanels]=useState(true);
  const [xBounds,setXBounds]=useState<Bounds|null>(null),[yBounds,setYBounds]=useState<Bounds|null>(null),[histX,setHistX]=useState(true),[histY,setHistY]=useState(true);
  const [style,setStyle]=useState(defaultChartStyle);
  const [seriesStyles,setSeriesStyles]=useState<SeriesStyles>(()=>new Map());
  const detached=useDetachedWindow('GeoLab — Crossplot');
  const points=useMemo(()=>scatterPoints(table,x,y,decimal,logX,log),[table,x,y,decimal,logX,log]);
  const xScale=logX?'log':'linear',yScale=log?'log':'linear';
  const autoX=useMemo(()=>autoBounds(points.map(p=>p.x),xScale),[points,xScale]),autoY=useMemo(()=>autoBounds(points.map(p=>p.y),yScale),[points,yScale]);
  const bx=xBounds??autoX,by=yBounds??autoY;
  const visible=useMemo(()=>points.filter(p=>inBounds(p.x,bx)&&inBounds(p.y,by)),[points,bx.min,bx.max,by.min,by.max]);
  const grouped=useMemo(()=>{try{return {series:groupPoints(visible,table,overlay?2:group).map(series=>{
    if(!overlay)return series;
    const key=table.rows[series.points[0].rowId][2];
    return {...series,id:key,name:overlay.get(key)??key};
  }),error:''};}catch(e){return {series:[],error:String(e)};}},[visible,table,group,overlay]);
  const resetSelection=()=>{setSelected(null);setChartRevision(r=>r+1);};
  const columns=table.headers.map((h,i)=><option key={i} value={i}>{h}</option>);
  const left=()=> <aside className="chart-side" aria-label="Data and axes">
    {!overlay&&<details open><summary>Data & series</summary>
      <label>X column<select aria-label="X column" value={x} onChange={e=>{setX(Number(e.target.value));setXBounds(null);setStyle(s=>({...s,xStep:null}));resetSelection();}}>{columns}</select></label>
      <label>Y column<select aria-label="Y column" value={y} onChange={e=>{setY(Number(e.target.value));setYBounds(null);setStyle(s=>({...s,yStep:null}));resetSelection();}}>{columns}</select></label>
      <label>Color / group series by<select aria-label="Color / group series by" value={group} onChange={e=>{setGroup(Number(e.target.value));resetSelection();}}><option value={-1}>Single series</option>{columns}</select></label>
    </details>}
    <details open><summary>Axes</summary>
      <label className="check"><input type="checkbox" checked={logX} onChange={e=>{setLogX(e.target.checked);setXBounds(null);setStyle(s=>({...s,xStep:null}));resetSelection();}}/> Log₁₀ X (positive values only)</label>
      <label className="check"><input type="checkbox" checked={log} onChange={e=>{setLog(e.target.checked);setYBounds(null);setStyle(s=>({...s,yStep:null}));resetSelection();}}/> Log₁₀ Y (positive values only)</label>
      <label className="check"><input type="checkbox" checked={inverseY} onChange={e=>{setInverseY(e.target.checked);resetSelection();}}/> Reverse Y</label>
    </details>
  </aside>;
  const right=()=> <aside className="chart-side" aria-label="Style and selection">
    <details open><summary>Markers</summary>
      <label>Marker size ({size}px)<input type="range" aria-label="Marker size" min="2" max="15" value={size} onChange={e=>{setSize(Number(e.target.value));resetSelection();}}/></label>
      <label>Marker opacity ({Math.round(opacity*100)}%)<input type="range" aria-label="Marker opacity" min="10" max="100" value={opacity*100} onChange={e=>{setOpacity(Number(e.target.value)/100);resetSelection();}}/></label>
    </details>
    <SeriesStylePanel series={grouped.series} styles={seriesStyles} onChange={setSeriesStyles} defaults={{markerSize:size,opacity}}/>
    <ChartStylePanel value={style} onChange={setStyle} x={bx} y={by} xScale={xScale} yScale={yScale}/>
    <details open><summary>Selection</summary>
      <button type="button" disabled={!!grouped.error||!visible.length} onClick={()=>setSelected(visible.map(p=>p.rowId))}>Select all plotted rows</button>
      <button type="button" className="secondary" onClick={resetSelection}>Clear selection</button>
      <p className="note" aria-live="polite">{selected===null?'No active selection.':selected.length+' selected source rows.'}</p>
      <p className="note">Linked to distribution and table. Changing axes or style resets selection.</p>
    </details>
  </aside>;
  const scales=()=><ScalePanel x={{name:'X',label:table.headers[x],scale:xScale,automatic:autoX,manual:xBounds,onChange:b=>{setXBounds(b);resetSelection();}}} y={{name:'Y',label:table.headers[y],scale:yScale,automatic:autoY,manual:yBounds,onChange:b=>{setYBounds(b);resetSelection();}}} histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>;
 const graph=(popup:boolean)=> <div className="chart-plot">
    {(!settingsTarget||popup)&&scales()}
    {grouped.error?<p role="alert">{grouped.error}</p>:visible.length?<ScatterChart key={chartRevision} series={grouped.series} seriesStyles={seriesStyles} config={{x:{label:table.headers[x],scale:xScale,...bx},y:{label:table.headers[y],scale:yScale,inverse:inverseY,...by},markerSize:size,opacity,histX,histY}} onSelection={setSelected} style={style}/>:<p className="note">No finite numeric pairs inside the current axis bounds.</p>}
    <div className="chart-status"><span>{points.length} valid pairs; {table.rows.length-points.length} excluded; {grouped.error?0:visible.length} plotted.</span><span>{grouped.series.length} series</span></div>
  </div>;
  const workspace=(popup:boolean)=> {
    const inlineSettings=!settingsTarget||popup;
    return <div className={'chart-workspace'+((!panels||!inlineSettings)?' chart-workspace-wide':'')}>
    {inlineSettings&&panels&&left()}
    {!popup&&detached.target?<div className="chart-detached-placeholder"><strong>Crossplot is open in a separate window</strong><p className="note">Data, chart settings and selection are shared with this workspace.</p><button type="button" onClick={detached.focus}>Focus chart window</button><button type="button" className="secondary" onClick={detached.dock}>Return chart here</button></div>:graph(popup)}
    {inlineSettings&&panels&&right()}
    </div>;
  };
  const toolbar=(popup:boolean)=> <div className="chart-toolbar"><h3>Crossplot</h3><span className="chart-toolbar-spacer"/>{(!settingsTarget||popup)&&<><button type="button" className="secondary" onClick={()=>{const show=!(histX||histY);setHistX(show);setHistY(show);}}>{histX||histY?'Hide histograms':'Show histograms'}</button><button type="button" className="secondary" aria-pressed={!panels} onClick={()=>setPanels(v=>!v)}>{panels?'Hide settings':'Show settings'}</button></>}{popup?<button type="button" onClick={detached.dock}>Return to workspace</button>:!detached.target?<button type="button" onClick={detached.detach}>Open in separate window ↗</button>:<button type="button" onClick={detached.focus}>Focus window ↗</button>}
  </div>;
  return <div className="explorer-block crossplot-editor">
    {toolbar(false)}
    {detached.error&&<p role="alert">{detached.error}</p>}
    {workspace(false)}
    {settingsTarget&&createPortal(<div className="dock-chart-settings">{left()}{scales()}{right()}</div>,settingsTarget)}
    <p className="note chart-footnote">{overlay?'Values use the units shown on the shared axes.':'Values remain in source units.'} Use Axis scales for manual or automatic bounds; the toolbar retains area selection and PNG export. Moving between windows keeps bounds, settings and selected row IDs; the brush outline resets.</p>
    {detached.target&&createPortal(<div className="chart-popout">{toolbar(true)}{workspace(true)}<p className="note chart-footnote">Linked to the original workspace. Closing or clearing the original dataset closes this window.</p></div>,detached.target)}
  </div>;
}
