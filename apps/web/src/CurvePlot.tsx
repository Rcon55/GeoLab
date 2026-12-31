import {useLanguage,countLabel} from "./i18n";
import {SeriesStylePanel} from './visualization/SeriesStylePanel';
import type {SeriesStyles} from './visualization/seriesStyle';
import {useEffect,useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import type {QueryInput} from './scientificQuery';
import {measurementGroups} from './scientificQuery';
import {colorCurves,COLOR_STOPS,MISSING_COLOR} from './visualization/numericColor';
import {ChartStylePanel,defaultChartStyle,swapAxisStyle} from './visualization/ChartStylePanel';
import {curveAxes,buildCurves,displayUnits,plotCurves} from './curveModel';
import type {Curve,CurvePoint} from './curveModel';
import ScalePanel from './visualization/ScalePanel';
import {autoBounds,inBounds} from './visualization/scales';
import type {Bounds} from './visualization/scales';
import {CurveChart} from './visualization/charts';
import {useDetachedWindow} from './visualization/useDetachedWindow';
import MissingFields from './visualization/MissingFields';
import {useKept} from './visualization/useKept';
import {mapCodec} from './workspace/chartSettings';
import type {KeptSettings} from './workspace/chartSettings';
const MAX_CURVES=24;
type LinkedCurves={selected:ReadonlySet<string>;references:(curve:Curve)=>string[];select:(refs:string[])=>void;inspect:(point:CurvePoint)=>void};
export default function CurvePlot({kept,data,settingsTarget,embedded=false,linked,within}:{/** Settings of the chart object. */kept?:KeptSettings;/** Limits the curves, for example to the samples of checked subsets. */within?:(curve:Curve)=>boolean;data:QueryInput;embedded?:boolean;settingsTarget?:HTMLElement;linked?:LinkedCurves}){
 const {t,language}=useLanguage();
 const axes=useMemo(()=>curveAxes(data),[data]);
 const first=axes.find(a=>a.property==='saturation'&&a.method==='micp')??axes.find(a=>a.property==='saturation')??axes[0];
 const second=axes.find(a=>a.property==='capillary_pressure'&&a.method==='micp')??axes.find(a=>a.property==='capillary_pressure')??axes.find(a=>a.key!==first?.key);
 const [xKey,setX]=useKept(kept,'xKey',first?.key??''),[yKey,setY]=useKept(kept,'yKey',second?.key??'');
 const [xUnit,setXUnit]=useKept(kept,'xUnit',first?.property==='saturation'?'%':first?.unit??''),[yUnit,setYUnit]=useKept(kept,'yUnit',second?.unit==='Pa'?'MPa':second?.unit??'');
 const [logX,setLogX]=useKept(kept,'logX',false),[logY,setLogY]=useKept(kept,'logY',second?.property==='capillary_pressure'),[reverseX,setReverseX]=useKept(kept,'reverseX',false),[reverse,setReverse]=useKept(kept,'reverse',false);
 const [quality,setQuality]=useKept(kept,'quality',false),[well,setWell]=useKept(kept,'well',''),[branch,setBranch]=useKept(kept,'branch',''),[selection,setSelection]=useKept<string[]|null>(kept,'selection',null);
 const [onlyLinked,setOnlyLinked]=useKept(kept,'onlyLinked',false);
 const [mode,setMode]=useKept<'both'|'lines'|'points'>(kept,'mode','both'),[color,setColor]=useKept<'curve'|'well'|'branch'|'sample'>(kept,'color','curve');
 const [marker,setMarker]=useKept(kept,'marker',4),[width,setWidth]=useKept(kept,'width',2),[opacity,setOpacity]=useKept(kept,'opacity',.85),[showSettings,setShowSettings]=useState(true);
 const [xBounds,setXBounds]=useKept<Bounds|null>(kept,'xBounds',null),[yBounds,setYBounds]=useKept<Bounds|null>(kept,'yBounds',null),[histX,setHistX]=useKept(kept,'histX',false),[histY,setHistY]=useKept(kept,'histY',false);
 const [style,setStyle]=useKept(kept,'style',defaultChartStyle),[numericKey,setNumericKey]=useKept(kept,'numericKey',''),[numericLog,setNumericLog]=useKept(kept,'numericLog',false),[numericUnit,setNumericUnit]=useKept(kept,'numericUnit','');
 const [seriesStyles,setSeriesStyles]=useKept<SeriesStyles>(kept,'seriesStyles',()=>new Map(),mapCodec());
 // The names stay in the settings, because a measurement that is gone has no other name.
 useEffect(()=>{
  const names=[xKey,yKey].flatMap(key=>{const axis=axes.find(a=>a.key===key);return axis?{field:key,name:axis.label}:[];});
  if(names.length===2)kept?.set('axisNames',names);
 },[kept,axes,xKey,yKey]);
 const missing=((kept?.get('axisNames')??[]) as {field:string;name:string}[]).filter(({field})=>[xKey,yKey].includes(field)&&!axes.some(a=>a.key===field));
 const detached=useDetachedWindow(t('GeoLab — Curve Plot'));
 const x=axes.find(a=>a.key===xKey),y=axes.find(a=>a.key===yKey);
 const result=useMemo(()=>buildCurves(data,xKey,yKey,quality),[data,xKey,yKey,quality]);
 const wells=[...new Set(result.curves.map(c=>c.well).filter(Boolean))].sort(),branches=[...new Set(result.curves.map(c=>c.branch))].sort();
 const linkedCurves=useMemo(()=>new Set(linked?result.curves.filter(curve=>linked.references(curve).some(id=>linked.selected.has(id))).map(curve=>curve.id):[]),[linked,result.curves]);
 const filtered=result.curves.filter(c=>(!within||within(c))&&(!well||c.well===well)&&(!branch||c.branch===branch)&&(!linked||!onlyLinked||linkedCurves.has(c.id)));
 const selected=filtered.filter(c=>selection===null||selection.includes(c.id)).slice(0,MAX_CURVES);
 const [inspectCurve,setInspectCurve]=useState(''),[inspectStep,setInspectStep]=useState('');
 const xu=displayUnits(x?.unit??'').find(u=>u.label===xUnit)??displayUnits(x?.unit??'')[0],yu=displayUnits(y?.unit??'').find(u=>u.label===yUnit)??displayUnits(y?.unit??'')[0];
 const scalarGroups=useMemo(()=>measurementGroups(data).groups,[data]);
 const numericGroup=scalarGroups.find(g=>g.key===numericKey);
 const colorUnit=displayUnits(numericGroup?.unit??'').find(u=>u.label===numericUnit)??displayUnits(numericGroup?.unit??'')[0];
 const numeric=useMemo(()=>numericGroup?colorCurves(result.curves,numericGroup,numericLog,quality,colorUnit.factor):null,[result.curves,numericGroup,numericLog,quality,colorUnit.factor]);
 const plot=useMemo(()=>{const p=plotCurves(selected,xu,yu,logX,logY,color);return {...p,series:p.series.map(s=>({...s,highlighted:linkedCurves.has(s.id),...(numeric?{color:numeric.entries.get(s.id)?.color??MISSING_COLOR,colorLabel:(numeric.entries.get(s.id)?.value==null?numeric.entries.get(s.id)?.status??'missing':Number(numeric.entries.get(s.id)!.value!.toPrecision(5))+' '+colorUnit.label)}:{})}))};},[selected,xu,yu,logX,logY,color,numeric,colorUnit.label,linkedCurves]);
 const inspection=selected.find(curve=>curve.id===inspectCurve)??selected[0];
 const step=inspection?.points.find(point=>point.step===inspectStep)??inspection?.points[0];
 const linkedVisible=selected.filter(curve=>linkedCurves.has(curve.id));
 function selectSample(curve:Curve){
  if(!linked)return;
  linked.select([...new Set(result.curves.filter(other=>other.datasetId===curve.datasetId&&other.version===curve.version&&other.sampleId===curve.sampleId).flatMap(linked.references))]);
 }
 function selectStep(curve:Curve,point:CurvePoint){
  if(!linked)return;
  const rows=[point.x?.row_ref,point.y?.row_ref].filter((ref):ref is string=>typeof ref==='string');
  linked.select(rows.length?[...new Set(rows)]:linked.references(curve));
 }
 const xScale=logX?'log':'linear',yScale=logY?'log':'linear';
 const points=plot.series.flatMap(s=>s.points.filter((p):p is [number,number]=>p[0]!==null&&p[1]!==null));
 const autoX=autoBounds(points.map(p=>p[0]),xScale),autoY=autoBounds(points.map(p=>p[1]),yScale);
 const bx=xBounds??autoX,by=yBounds??autoY;
 const visibleCount=points.filter(p=>inBounds(p[0],bx)&&inBounds(p[1],by)).length;
 const linkedSteps=plot.series.filter(series=>series.highlighted).reduce((count,series)=>count+series.points.filter(p=>p[0]!==null&&p[1]!==null&&inBounds(p[0],bx)&&inBounds(p[1],by)).length,0);
 const changeAxis=(axis:'x'|'y',k:string)=>{const a=axes.find(a=>a.key===k);if(axis==='x'){setXBounds(null);setStyle(s=>({...s,xStep:null}));setX(k);setXUnit(a?.property==='saturation'?'%':a?.unit??'');setLogX(false);}else{setYBounds(null);setStyle(s=>({...s,yStep:null}));setY(k);setYUnit(a?.unit==='Pa'?'MPa':a?.unit??'');setLogY(a?.property==='capillary_pressure');}setWell('');setBranch('');setSelection(null);};
 const swapAxes=()=>{
  setX(yKey);setY(xKey);
  setXUnit(yu.label);setYUnit(xu.label);
  setLogX(logY);setLogY(logX);
  setXBounds(yBounds);setYBounds(xBounds);
  setReverseX(reverse);setReverse(reverseX);
  setHistX(histY);setHistY(histX);
  setStyle(swapAxisStyle);
 };
 const toggle=(id:string,checked:boolean)=>{const ids=selected.map(c=>c.id);setSelection(checked?[...ids,id]:ids.filter(k=>k!==id));};
 const unitTitle=(a:typeof x,u:string)=>{
  if(!a)return '';
  const title=linked&&a.property==='capillary_pressure'?t('Capillary pressure'):
    linked&&a.property==='saturation'?(a.phase==='water'?t('Water saturation'):`${t('Saturation')}${a.phase?' ('+t(a.phase)+')':''}`):a.label;
  return title+' ['+u+']';
 };
 const left=()=> <aside className="chart-side"><details open><summary>{t("Data & axes")}</summary>
 <label>{t("Curve X")}<select value={x?xKey:''} onChange={e=>changeAxis('x',e.target.value)}>{!x&&<option value="">{t("Choose field")}</option>}{axes.map(a=><option key={a.key} value={a.key}>{a.label} [{a.unit}]</option>)}</select></label>
 <label>{t("Curve Y")}<select value={y?yKey:''} onChange={e=>changeAxis('y',e.target.value)}>{!y&&<option value="">{t("Choose field")}</option>}{axes.map(a=><option key={a.key} value={a.key}>{a.label} [{a.unit}]</option>)}</select></label>
 <button type="button" className="secondary" disabled={!x||!y||xKey===yKey} onClick={swapAxes}>{t("Swap X and Y")}</button>
 <label>{t("X display unit")}<select value={xu.label} onChange={e=>{setXUnit(e.target.value);setXBounds(null);setStyle(s=>({...s,xStep:null}));}}>{displayUnits(x?.unit??'').map(u=><option key={u.label}>{u.label}</option>)}</select></label>
 <label>{t("Y display unit")}<select value={yu.label} onChange={e=>{setYUnit(e.target.value);setYBounds(null);setStyle(s=>({...s,yStep:null}));}}>{displayUnits(y?.unit??'').map(u=><option key={u.label}>{u.label}</option>)}</select></label>
 <label className="check"><input type="checkbox" checked={logX} onChange={e=>{setLogX(e.target.checked);setXBounds(null);setStyle(s=>({...s,xStep:null}));}}/>{t(" Log₁₀ X")}</label>
 <label className="check"><input type="checkbox" checked={logY} onChange={e=>{setLogY(e.target.checked);setYBounds(null);setStyle(s=>({...s,yStep:null}));}}/>{t(" Log₁₀ Y")}</label>
 <label className="check"><input type="checkbox" checked={reverseX} onChange={e=>setReverseX(e.target.checked)}/>{t(" Reverse X")}</label>
 <label className="check"><input type="checkbox" checked={reverse} onChange={e=>setReverse(e.target.checked)}/>{t(" Reverse Y")}</label></details>
 <details open><summary>{t("Filter curves")}</summary><label>{t("Curve well")}<select value={well} onChange={e=>{setWell(e.target.value);setSelection(null);}}><option value="">{t("All wells")}</option>{wells.map(w=><option key={w}>{w}</option>)}</select></label>
 <label>{t("Branch")}<select aria-label={t('Branch')} value={branch} onChange={e=>{setBranch(e.target.value);setSelection(null);}}><option value="">{t("All branches")}</option>{branches.map(b=><option key={b}>{b}</option>)}</select></label>
 <label className="check"><input type="checkbox" checked={quality} onChange={e=>{setQuality(e.target.checked);setWell('');setBranch('');setSelection(null);}}/>{t(" Accepted quality only")}</label>{linked&&<label className="check"><input type="checkbox" checked={onlyLinked} onChange={e=>{setOnlyLinked(e.target.checked);setSelection(null);}}/>{t('Show linked curves only')}</label>}</details></aside>;
 const right=()=> <aside className="chart-side"><details open><summary>{t("Appearance")}</summary>
 <label>{t("Curve style")}<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="both">{t("Lines + points")}</option><option value="lines">{t("Lines")}</option><option value="points">{t("Points")}</option></select></label>
 <label>{t("Color by")}<select value={color} onChange={e=>setColor(e.target.value as typeof color)}><option value="curve">{t("Curve")}</option><option value="sample">{t("Sample")}</option><option value="well">{t("Well")}</option><option value="branch">{t("Branch")}</option></select></label>
 <label>{t("Numeric color property")}<select value={numericKey} onChange={e=>{const g=scalarGroups.find(g=>g.key===e.target.value);setNumericKey(e.target.value);setNumericLog(g?.property.includes('permeability')??false);setNumericUnit(g?.unit==='m2'?'mD':g?.property==='porosity'?'%':g?.unit??'');}}><option value="">{t("Off (categorical color)")}</option>{scalarGroups.map(g=><option value={g.key} key={g.key}>{g.label}</option>)}</select></label>
 {numericGroup&&<><label>{t("Color display unit")}<select value={colorUnit.label} onChange={e=>setNumericUnit(e.target.value)}>{displayUnits(numericGroup.unit).map(u=><option key={u.label}>{u.label}</option>)}</select></label><label className="check"><input type="checkbox" checked={numericLog} onChange={e=>setNumericLog(e.target.checked)}/>{t(" Logarithmic color scale")}</label><p className="note">{t("Numeric color overrides categorical color. Explicit measurement group; repeats are not averaged.")}</p></>}
 <label>{t("Marker size (")}{marker}{t("px)")}<input type="range" min="2" max="12" value={marker} onChange={e=>setMarker(Number(e.target.value))}/></label>
 <label>{t("Line width (")}{width}{t("px)")}<input type="range" min="1" max="6" value={width} onChange={e=>setWidth(Number(e.target.value))}/></label>
 <label>{t("Opacity (")}{Math.round(opacity*100)}%)<input type="range" min="10" max="100" value={opacity*100} onChange={e=>setOpacity(Number(e.target.value)/100)}/></label></details>
 <SeriesStylePanel series={plot.series} styles={seriesStyles} onChange={setSeriesStyles} defaults={{markerSize:marker,opacity,lineWidth:width}} numericColor={!!numeric}/>
 <ChartStylePanel value={style} onChange={setStyle} x={bx} y={by} xScale={xScale} yScale={yScale}/>
 <details open><summary>{t("Visible curves (")}{selected.length}/{filtered.length})</summary><button className="secondary" onClick={()=>setSelection(null)}>{t("Select first ")}{MAX_CURVES}</button><button className="secondary" onClick={()=>setSelection([])}>{t("Clear curves")}</button>
 <div className="curve-list">{filtered.map(c=><label className="check" key={c.id}><input type="checkbox" checked={selected.some(s=>s.id===c.id)} disabled={selected.length>=MAX_CURVES&&!selected.some(s=>s.id===c.id)} onChange={e=>toggle(c.id,e.target.checked)}/><span title={c.name}>{c.name}</span></label>)}</div></details></aside>;
 const scales=()=><ScalePanel x={{name:'X',label:x?x.property+' ['+xu.label+']':'X',scale:xScale,automatic:autoX,manual:xBounds,onChange:setXBounds}} y={{name:'Y',label:y?y.property+' ['+yu.label+']':'Y',scale:yScale,automatic:autoY,manual:yBounds,onChange:setYBounds}} histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>;
 const graph=(popup:boolean)=> <div className="chart-plot">{(!settingsTarget||popup)&&scales()}{x&&y&&plot.plotted>0?<CurveChart series={plot.series} seriesStyles={seriesStyles} x={{label:unitTitle(x,xu.label),scale:xScale,inverse:reverseX,...bx}} y={{label:unitTitle(y,yu.label),scale:yScale,inverse:reverse,...by}} markerSize={marker} lineWidth={width} opacity={opacity} mode={mode} histX={histX} histY={histY} style={style}/>:<p className="notice">{t("No plottable curves. Choose two distinct measured quantities with at least two compatible paired steps.")}</p>}{numeric&&numericGroup&&<div className="numeric-color-legend" aria-label={t("Numeric color legend")}><strong>{numericGroup.property} · {numericGroup.method} [{colorUnit.label}] · {numericLog?'log':'linear'}</strong>{numeric.min!==null&&numeric.max!==null?<><div style={{height:10,background:numeric.min===numeric.max?COLOR_STOPS[2]:'linear-gradient(to right,'+COLOR_STOPS.join(',')+')'}}/><div className="chart-status"><span>{Number(numeric.min.toPrecision(5))}</span><span>{Number(numeric.max.toPrecision(5))}</span></div></>:<p className="note">{t("No valid color values.")}</p>}<p className="note" data-testid="numeric-color-counts">{selected.filter(c=>numeric.entries.get(c.id)?.status==='valid').length}{t(" colored · ")}{selected.filter(c=>numeric.entries.get(c.id)?.status==='missing').length}{t(" missing · ")}{selected.filter(c=>numeric.entries.get(c.id)?.status==='ambiguous').length}{t(" ambiguous · ")}{selected.filter(c=>numeric.entries.get(c.id)?.status==='invalid').length}{t(" invalid (gray). Scale over eligible curves, independent of visibility.")}</p></div>}<div className="chart-status"><span>{selected.length}{t(" curves · ")}{plot.plotted}{t(" plotted pairs · ")}{plot.excluded}{t(" excluded by axis scale")}</span>{visibleCount!==plot.plotted&&<span>{visibleCount}{t(" points inside bounds")}</span>}</div></div>;
 const toolbar=(popup:boolean)=><div className="chart-toolbar">{(!settingsTarget||popup)&&<h3>{t("Curve Plot")}</h3>}<span className="chart-toolbar-spacer"/>{(!settingsTarget||popup)&&<><button type="button" className="secondary" onClick={()=>{const show=!(histX||histY);setHistX(show);setHistY(show);}}>{histX||histY?t("Hide histograms"):t("Show histograms")}</button><button className="secondary" onClick={()=>setShowSettings(v=>!v)}>{showSettings?t("Hide settings"):t("Show settings")}</button></>}{popup?<button onClick={detached.dock}>{t("Return to workspace")}</button>:<button onClick={detached.target?detached.focus:detached.detach}>{detached.target?t("Focus window"):t("Open in separate window ↗")}</button>}</div>;
 const workspace=(popup:boolean)=>{
  const inlineSettings=!settingsTarget||popup;
  return <div className={'chart-workspace'+((!showSettings||!inlineSettings)?' chart-workspace-wide':'')}>{inlineSettings&&showSettings&&left()}{!popup&&detached.target?<div className="chart-detached-placeholder"><p>{t("Curve Plot is open in a separate window.")}</p><button onClick={detached.focus}>{t("Focus chart window")}</button><button className="secondary" onClick={detached.dock}>{t("Return chart here")}</button></div>:graph(popup)}{inlineSettings&&showSettings&&right()}</div>;
 };
 const audit=()=> <details><summary>{t("Data quality")}</summary><p className="note" data-testid="curve-audit">{result.curves.length}{t(" eligible curves · ")}{result.unpaired}{t(" unpaired steps · ")}{result.ambiguous}{t(" ambiguous series segments · ")}{result.conditionMismatch}{t(" mismatched condition steps · ")}{result.quality}{t(" quality exclusions · ")}{result.invalid}{t(" invalid steps/segments. Maximum ")}{MAX_CURVES}{t(" visible curves; select/filter others explicitly.")}</p></details>;
 return <div id={embedded?undefined:"curve-plot"} className="curve-editor explorer-block">{!settingsTarget&&toolbar(false)}
 {detached.error&&<p role="alert">{t(detached.error)}</p>}
 {linked&&<div className="dock-controls curve-linked-selection"><span data-testid="linked-curve-count" aria-live="polite">{linkedVisible.length}/{linkedCurves.size} {countLabel(language,'linkedCurves',linkedCurves.size)}{' · '}{linkedSteps} {countLabel(language,'visibleLinkedSteps',linkedSteps)}</span>
   {inspection&&<><label>{t('Inspect curve')}<select value={inspection.id} onChange={e=>{setInspectCurve(e.target.value);setInspectStep('');}}>{selected.map(curve=><option value={curve.id} key={curve.id}>{linkedCurves.has(curve.id)?'✓ ':''}{curve.name}</option>)}</select></label><button className="secondary" onClick={()=>selectSample(inspection)}>{t('Select curve sample')}</button>
   <label>{t('Inspect step')}<select value={step?.step??''} onChange={e=>setInspectStep(e.target.value)}>{inspection.points.map(point=><option key={point.step} value={point.step}>{point.step}</option>)}</select></label><button className="secondary" disabled={!step} onClick={()=>step&&selectStep(inspection,step)}>{t('Select curve step')}</button><button className="secondary" disabled={!step} onClick={()=>step&&linked.inspect(step)}>{t('Inspect source measurements')}</button></>}</div>}
 <MissingFields names={missing.map(item=>item.name)}/>
 {axes.length<2?<p>{t("No multi-step axis candidates in this release.")}</p>:workspace(false)}
 {settingsTarget&&createPortal(axes.length>=2 ? <div className="dock-chart-settings">{toolbar(false)}{left()}{scales()}{right()}{audit()}</div> : <p className="note">{t("No compatible axes in this release.")}</p>,settingsTarget)}

 {!settingsTarget&&audit()}
 {detached.target&&createPortal(<div className="chart-popout">{toolbar(true)}{workspace(true)}</div>,detached.target)}
 </div>;
}
