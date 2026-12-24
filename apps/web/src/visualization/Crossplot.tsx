import {useTranslation} from "../i18n";
import {SeriesStylePanel} from './SeriesStylePanel';
import type {SeriesStyles} from './seriesStyle';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Table, Decimal } from '../data';
import { ScatterChart } from './charts';
import type {RowCategory} from './model';
import { inspectScatter, groupPoints } from './model';
import {ChartStylePanel,defaultChartStyle,swapAxisStyle} from './ChartStylePanel';
import ScalePanel from './ScalePanel';
import {autoBounds,inBounds} from './scales';
import type {Bounds} from './scales';
import {combineSelection,type SelectionOperation} from '../../../../src/geolab/crossplot_query';
import { useDetachedWindow } from './useDetachedWindow';

type Props={table:Table;decimal:Decimal;selected:number[]|null;setSelected:(ids:number[]|null)=>void;initialLogY?:boolean;initialX?:number;initialY?:number;settingsTarget?:HTMLElement;overlay?:ReadonlyMap<string,string>;onSwapOverlay?:()=>void;rowCategories?:ReadonlyMap<number,RowCategory>;onTogglePoint?:(row:number)=>void;onInspect?:(row:number,fields:number[])=>void};
export default function Crossplot({table,decimal,selected,setSelected,initialLogY=false,initialX=0,initialY=Math.min(1,table.headers.length-1),settingsTarget,overlay,onSwapOverlay,rowCategories,onTogglePoint,onInspect}:Props){
 const t=useTranslation();
  const [x,setX]=useState(initialX),[y,setY]=useState(initialY);
  const [logX,setLogX]=useState(false),[log,setLog]=useState(initialLogY),[inverseX,setInverseX]=useState(false),[inverseY,setInverseY]=useState(false);
  const [size,setSize]=useState(5),[opacity,setOpacity]=useState(.65);
  const [group,setGroup]=useState(-1),[chartRevision,setChartRevision]=useState(0);
  const [panels,setPanels]=useState(true);
  const [xBounds,setXBounds]=useState<Bounds|null>(null),[yBounds,setYBounds]=useState<Bounds|null>(null),[histX,setHistX]=useState(true),[histY,setHistY]=useState(true);
  const [style,setStyle]=useState(defaultChartStyle);
  const [seriesStyles,setSeriesStyles]=useState<SeriesStyles>(()=>new Map());
  const detached=useDetachedWindow(t('GeoLab — Crossplot'));
  const {points,counts}=useMemo(()=>inspectScatter(table,x,y,decimal,logX,log),[table,x,y,decimal,logX,log]);
  const [selectionOperation,setSelectionOperation]=useState<SelectionOperation>('replace');
  const [priorBounds,setPriorBounds]=useState<{x:Bounds|null;y:Bounds|null}>();
  const xScale=logX?'log':'linear',yScale=log?'log':'linear';
  const autoX=useMemo(()=>autoBounds(points.map(p=>p.x),xScale),[points,xScale]),autoY=useMemo(()=>autoBounds(points.map(p=>p.y),yScale),[points,yScale]);
  const bx=xBounds??autoX,by=yBounds??autoY;
  const visible=useMemo(()=>points.filter(p=>inBounds(p.x,bx)&&inBounds(p.y,by)),[points,bx.min,bx.max,by.min,by.max]);
  const grouped=useMemo(()=>{try{return {series:groupPoints(visible,table,overlay?2:group).map(series=>{
    if(!overlay)return series;
    const key=table.rows[series.points[0].rowId][2];
    return {...series,id:key,name:overlay.get(key)??key};
  }),error:''};}catch(e){return {series:[],error:String(e)};}},[visible,table,group,overlay]);
  const resetSelection=()=>{if(!onTogglePoint)setSelected(null);setChartRevision(r=>r+1);};
  const swapAxes=()=>{
    if(overlay)onSwapOverlay?.();
    else{setX(y);setY(x);}
    setPriorBounds(undefined);setLogX(log);setLog(logX);
    setXBounds(yBounds);setYBounds(xBounds);
    setInverseX(inverseY);setInverseY(inverseX);
    setHistX(histY);setHistY(histX);
    setStyle(swapAxisStyle);
    resetSelection();
  };
  const columns=table.headers.map((h,i)=><option key={i} value={i}>{h}</option>);
  const left=()=> <aside className="chart-side" aria-label={t("Data and axes")}>
    {!overlay&&<details open><summary>{t("Data & series")}</summary>
      <label>{t("X column")}<select aria-label={t("X column")} value={x} onChange={e=>{setPriorBounds(undefined);setX(Number(e.target.value));setXBounds(null);setStyle(s=>({...s,xStep:null}));resetSelection();}}>{columns}</select></label>
      <label>{t("Y column")}<select aria-label={t("Y column")} value={y} onChange={e=>{setPriorBounds(undefined);setY(Number(e.target.value));setYBounds(null);setStyle(s=>({...s,yStep:null}));resetSelection();}}>{columns}</select></label>
      <label>{t("Color / group series by")}<select aria-label={t("Color / group series by")} value={group} onChange={e=>{setGroup(Number(e.target.value));resetSelection();}}><option value={-1}>{t("Single series")}</option>{columns}</select></label>
    </details>}
    <details open><summary>{t("Axes")}</summary>
      <button type="button" className="secondary" disabled={overlay?!onSwapOverlay:x===y} onClick={swapAxes}>{t("Swap X and Y")}</button>
      <label className="check"><input type="checkbox" checked={logX} onChange={e=>{setPriorBounds(undefined);setLogX(e.target.checked);setXBounds(null);setStyle(s=>({...s,xStep:null}));resetSelection();}}/>{t(" Log₁₀ X (positive values only)")}</label>
      <label className="check"><input type="checkbox" checked={log} onChange={e=>{setPriorBounds(undefined);setLog(e.target.checked);setYBounds(null);setStyle(s=>({...s,yStep:null}));resetSelection();}}/>{t(" Log₁₀ Y (positive values only)")}</label>
      <label className="check"><input type="checkbox" checked={inverseX} onChange={e=>{setInverseX(e.target.checked);resetSelection();}}/>{t(" Reverse X")}</label>
      <label className="check"><input type="checkbox" checked={inverseY} onChange={e=>{setInverseY(e.target.checked);resetSelection();}}/>{t(" Reverse Y")}</label>
    </details>
  </aside>;
  const right=()=> <aside className="chart-side" aria-label={t("Style and selection")}>
    <details open><summary>{t("Markers")}</summary>
      <label>{t("Marker size (")}{size}{t("px)")}<input type="range" aria-label={t("Marker size")} min="2" max="15" value={size} onChange={e=>{setSize(Number(e.target.value));resetSelection();}}/></label>
      <label>{t("Marker opacity (")}{Math.round(opacity*100)}%)<input type="range" aria-label={t("Marker opacity")} min="10" max="100" value={opacity*100} onChange={e=>{setOpacity(Number(e.target.value)/100);resetSelection();}}/></label>
    </details>
    <SeriesStylePanel series={grouped.series} styles={seriesStyles} onChange={setSeriesStyles} defaults={{markerSize:size,opacity}}/>
    <ChartStylePanel value={style} onChange={setStyle} x={bx} y={by} xScale={xScale} yScale={yScale}/>
    <details open><summary>{t("Selection")}</summary>
      <button type="button" disabled={!!grouped.error||!visible.length} onClick={()=>setSelected(visible.map(p=>p.rowId))}>{t("Select all plotted rows")}</button>
      <button type="button" className="secondary" onClick={()=>{setSelected(null);resetSelection();}}>{t("Clear selection")}</button>
      <p className="note" aria-live="polite">{selected===null?t("No active selection."):selected.length+t(" selected source rows.")}</p>
      <p className="note">{onTogglePoint?t("Selection is shared with workspace tables and crossplots."):t("Linked to distribution and table. Changing axes or style resets selection.")}</p>
    </details>
  </aside>;
  const scales=()=><ScalePanel x={{name:'X',label:table.headers[x],scale:xScale,automatic:autoX,manual:xBounds,onChange:b=>{setViewBounds(b,yBounds);resetSelection();}}} y={{name:'Y',label:table.headers[y],scale:yScale,automatic:autoY,manual:yBounds,onChange:b=>{setViewBounds(xBounds,b);resetSelection();}}} histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>;
 const setViewBounds=(nextX:Bounds|null,nextY:Bounds|null)=>{setPriorBounds({x:xBounds,y:yBounds});setXBounds(nextX);setYBounds(nextY);};
 const selectedPoints=useMemo(()=>{const ids=new Set(selected??[]);return points.filter(point=>ids.has(point.rowId));},[points,selected]);
 const graph=(popup:boolean)=> <div className="chart-plot">
    {(!settingsTarget||popup)&&scales()}
    {grouped.error?<p role="alert">{grouped.error}</p>:visible.length?<ScatterChart key={chartRevision} series={grouped.series} seriesStyles={seriesStyles} config={{x:{label:table.headers[x],scale:xScale,inverse:inverseX,...bx},y:{label:table.headers[y],scale:yScale,inverse:inverseY,...by},markerSize:size,opacity,histX,histY}} onSelection={rows=>{if(rows===null){if(selectionOperation==='replace')setSelected(null);return;}setSelected(combineSelection(selected??[],rows,selectionOperation));}} style={style} selected={selected} rowCategories={rowCategories} onTogglePoint={onTogglePoint}/>:<p className="note">{t("No finite numeric pairs inside the current axis bounds.")}</p>}
    <div className="dock-controls">
      {onTogglePoint&&<label>{t('Selection operation')}<select value={selectionOperation} onChange={event=>setSelectionOperation(event.target.value as SelectionOperation)}>{Object.entries({replace:'Replace selection',union:'Add to selection',intersect:'Intersect selection',subtract:'Subtract from selection'}).map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}</select></label>}
      <button type="button" className="secondary" disabled={!selectedPoints.length} onClick={()=>setViewBounds(autoBounds(selectedPoints.map(p=>p.x),xScale),autoBounds(selectedPoints.map(p=>p.y),yScale))}>{t('Fit selection')}</button>
      <button type="button" className="secondary" disabled={!priorBounds} onClick={()=>{if(priorBounds){setXBounds(priorBounds.x);setYBounds(priorBounds.y);setPriorBounds(undefined);}}}>{t('Previous scale')}</button>
    </div>
    <div className="chart-status"><span>{points.length}{t(" valid pairs; ")}{table.rows.length-points.length}{t(" excluded; ")}{grouped.error?0:visible.length}{t(" plotted.")}</span><span>{grouped.series.length}{t(" series")}</span>{onInspect&&<button className="secondary" disabled={selected?.length!==1} onClick={()=>selected?.length===1&&onInspect(selected[0],[x,y])}>{t('Inspect source measurements')}</button>}</div>
    {(counts.missing>0||counts.invalid>0||counts.nonpositive>0)&&<details><summary>{t('Excluded pairs')}</summary><ul><li>{t('Missing values')}: {counts.missing}</li><li>{t('Invalid values')}: {counts.invalid}</li><li>{t('Nonpositive values on log axes')}: {counts.nonpositive}</li></ul></details>}
  </div>;
  const workspace=(popup:boolean)=> {
    const inlineSettings=!settingsTarget||popup;
    return <div className={'chart-workspace'+((!panels||!inlineSettings)?' chart-workspace-wide':'')}>
    {inlineSettings&&panels&&left()}
    {!popup&&detached.target?<div className="chart-detached-placeholder"><strong>{t("Crossplot is open in a separate window")}</strong><p className="note">{t("Data, chart settings and selection are shared with this workspace.")}</p><button type="button" onClick={detached.focus}>{t("Focus chart window")}</button><button type="button" className="secondary" onClick={detached.dock}>{t("Return chart here")}</button></div>:graph(popup)}
    {inlineSettings&&panels&&right()}
    </div>;
  };
  const toolbar=(popup:boolean)=> <div className="chart-toolbar">{(!settingsTarget||popup)&&<h3>{t("Crossplot")}</h3>}<span className="chart-toolbar-spacer"/>{(!settingsTarget||popup)&&<><button type="button" className="secondary" onClick={()=>{const show=!(histX||histY);setHistX(show);setHistY(show);}}>{histX||histY?t("Hide histograms"):t("Show histograms")}</button><button type="button" className="secondary" aria-pressed={!panels} onClick={()=>setPanels(v=>!v)}>{panels?t("Hide settings"):t("Show settings")}</button></>}{popup?<button type="button" onClick={detached.dock}>{t("Return to workspace")}</button>:!detached.target?<button type="button" onClick={detached.detach}>{t("Open in separate window ↗")}</button>:<button type="button" onClick={detached.focus}>{t("Focus window ↗")}</button>}
  </div>;
  return <div className="explorer-block crossplot-editor">
    {!settingsTarget&&toolbar(false)}
    {detached.error&&<p role="alert">{t(detached.error)}</p>}
    {workspace(false)}
    {settingsTarget&&createPortal(<div className="dock-chart-settings">{toolbar(false)}{left()}{scales()}{right()}</div>,settingsTarget)}
    {detached.target&&createPortal(<div className="chart-popout">{toolbar(true)}{workspace(true)}<p className="note chart-footnote">{t("Linked to the original workspace. Closing or clearing the original dataset closes this window.")}</p></div>,detached.target)}
  </div>;
}
