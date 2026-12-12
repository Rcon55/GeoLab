import {SeriesStylePanel} from './visualization/SeriesStylePanel';
import type {SeriesStyles} from './visualization/seriesStyle';
import {useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import type {QueryInput} from './scientificQuery';
import {measurementGroups} from './scientificQuery';
import {colorCurves,COLOR_STOPS,MISSING_COLOR} from './visualization/numericColor';
import {ChartStylePanel,defaultChartStyle} from './visualization/ChartStylePanel';
import {curveAxes,buildCurves,displayUnits,plotCurves} from './curveModel';
import ScalePanel from './visualization/ScalePanel';
import {autoBounds,inBounds} from './visualization/scales';
import type {Bounds} from './visualization/scales';
import {CurveChart} from './visualization/charts';
import {useDetachedWindow} from './visualization/useDetachedWindow';
const MAX_CURVES=24;
const fmt=(v:unknown)=>v==null?'—':String(v);
export default function CurvePlot({data,settingsTarget,embedded=false}:{data:QueryInput;embedded?:boolean;settingsTarget?:HTMLElement}){
 const axes=useMemo(()=>curveAxes(data),[data]);
 const first=axes.find(a=>a.property==='saturation'&&a.method==='micp')??axes[0];
 const second=axes.find(a=>a.property==='capillary_pressure'&&a.method==='micp')??axes.find(a=>a.key!==first?.key);
 const [xKey,setX]=useState(first?.key??''),[yKey,setY]=useState(second?.key??'');
 const [xUnit,setXUnit]=useState(first?.property==='saturation'?'%':first?.unit??''),[yUnit,setYUnit]=useState(second?.unit==='Pa'?'MPa':second?.unit??'');
 const [logX,setLogX]=useState(false),[logY,setLogY]=useState(second?.property==='capillary_pressure'),[reverse,setReverse]=useState(false);
 const [quality,setQuality]=useState(false),[well,setWell]=useState(''),[branch,setBranch]=useState(''),[selection,setSelection]=useState<string[]|null>(null);
 const [mode,setMode]=useState<'both'|'lines'|'points'>('both'),[color,setColor]=useState<'curve'|'well'|'branch'|'sample'>('curve');
 const [marker,setMarker]=useState(4),[width,setWidth]=useState(2),[opacity,setOpacity]=useState(.85),[showSettings,setShowSettings]=useState(true),[inspect,setInspect]=useState('');
 const [xBounds,setXBounds]=useState<Bounds|null>(null),[yBounds,setYBounds]=useState<Bounds|null>(null),[histX,setHistX]=useState(false),[histY,setHistY]=useState(false);
 const [style,setStyle]=useState(defaultChartStyle),[numericKey,setNumericKey]=useState(''),[numericLog,setNumericLog]=useState(false),[numericUnit,setNumericUnit]=useState('');
 const [seriesStyles,setSeriesStyles]=useState<SeriesStyles>(()=>new Map());
 const detached=useDetachedWindow('GeoLab — Curve Plot');
 const x=axes.find(a=>a.key===xKey),y=axes.find(a=>a.key===yKey);
 const result=useMemo(()=>buildCurves(data,xKey,yKey,quality),[data,xKey,yKey,quality]);
 const wells=[...new Set(result.curves.map(c=>c.well).filter(Boolean))].sort(),branches=[...new Set(result.curves.map(c=>c.branch))].sort();
 const filtered=result.curves.filter(c=>(!well||c.well===well)&&(!branch||c.branch===branch));
 const selected=filtered.filter(c=>selection===null||selection.includes(c.id)).slice(0,MAX_CURVES);
 const xu=displayUnits(x?.unit??'').find(u=>u.label===xUnit)??displayUnits(x?.unit??'')[0],yu=displayUnits(y?.unit??'').find(u=>u.label===yUnit)??displayUnits(y?.unit??'')[0];
 const scalarGroups=useMemo(()=>measurementGroups(data).groups,[data]);
 const numericGroup=scalarGroups.find(g=>g.key===numericKey);
 const colorUnit=displayUnits(numericGroup?.unit??'').find(u=>u.label===numericUnit)??displayUnits(numericGroup?.unit??'')[0];
 const numeric=useMemo(()=>numericGroup?colorCurves(result.curves,numericGroup,numericLog,quality,colorUnit.factor):null,[result.curves,numericGroup,numericLog,quality,colorUnit.factor]);
 const plot=useMemo(()=>{const p=plotCurves(selected,xu,yu,logX,logY,color);return numeric?{...p,series:p.series.map(s=>({...s,color:numeric.entries.get(s.id)?.color??MISSING_COLOR,colorLabel:(numeric.entries.get(s.id)?.value==null?numeric.entries.get(s.id)?.status??'missing':Number(numeric.entries.get(s.id)!.value!.toPrecision(5))+' '+colorUnit.label)}))}:p;},[selected,xu,yu,logX,logY,color,numeric,colorUnit.label]);
 const xScale=logX?'log':'linear',yScale=logY?'log':'linear';
 const points=plot.series.flatMap(s=>s.points.filter((p):p is [number,number]=>p[0]!==null&&p[1]!==null));
 const autoX=autoBounds(points.map(p=>p[0]),xScale),autoY=autoBounds(points.map(p=>p[1]),yScale);
 const bx=xBounds??autoX,by=yBounds??autoY;
 const visibleCount=points.filter(p=>inBounds(p[0],bx)&&inBounds(p[1],by)).length;
 const active=selected.find(c=>c.id===inspect)??selected[0];
 const changeAxis=(axis:'x'|'y',k:string)=>{const a=axes.find(a=>a.key===k);if(axis==='x'){setXBounds(null);setStyle(s=>({...s,xStep:null}));setX(k);setXUnit(a?.property==='saturation'?'%':a?.unit??'');setLogX(false);}else{setYBounds(null);setStyle(s=>({...s,yStep:null}));setY(k);setYUnit(a?.unit==='Pa'?'MPa':a?.unit??'');setLogY(a?.property==='capillary_pressure');}setWell('');setBranch('');setSelection(null);setInspect('');};
 const toggle=(id:string,checked:boolean)=>{const ids=selected.map(c=>c.id);setSelection(checked?[...ids,id]:ids.filter(k=>k!==id));};
 const unitTitle=(a:typeof x,u:string)=>a?a.label+' ['+u+']':'';
 const left=()=> <aside className="chart-side"><details open><summary>Data & axes</summary>
 <label>Curve X<select value={xKey} onChange={e=>changeAxis('x',e.target.value)}>{axes.map(a=><option key={a.key} value={a.key}>{a.label} [{a.unit}]</option>)}</select></label>
 <label>Curve Y<select value={yKey} onChange={e=>changeAxis('y',e.target.value)}>{axes.map(a=><option key={a.key} value={a.key}>{a.label} [{a.unit}]</option>)}</select></label>
 <label>X display unit<select value={xu.label} onChange={e=>{setXUnit(e.target.value);setXBounds(null);setStyle(s=>({...s,xStep:null}));}}>{displayUnits(x?.unit??'').map(u=><option key={u.label}>{u.label}</option>)}</select></label>
 <label>Y display unit<select value={yu.label} onChange={e=>{setYUnit(e.target.value);setYBounds(null);setStyle(s=>({...s,yStep:null}));}}>{displayUnits(y?.unit??'').map(u=><option key={u.label}>{u.label}</option>)}</select></label>
 <label className="check"><input type="checkbox" checked={logX} onChange={e=>{setLogX(e.target.checked);setXBounds(null);setStyle(s=>({...s,xStep:null}));}}/> Log₁₀ X</label>
 <label className="check"><input type="checkbox" checked={logY} onChange={e=>{setLogY(e.target.checked);setYBounds(null);setStyle(s=>({...s,yStep:null}));}}/> Log₁₀ Y</label>
 <label className="check"><input type="checkbox" checked={reverse} onChange={e=>setReverse(e.target.checked)}/> Reverse Y</label></details>
 <details open><summary>Filter curves</summary><label>Curve well<select value={well} onChange={e=>{setWell(e.target.value);setSelection(null);}}><option value="">All wells</option>{wells.map(w=><option key={w}>{w}</option>)}</select></label>
 <label>Branch<select value={branch} onChange={e=>{setBranch(e.target.value);setSelection(null);}}><option value="">All branches</option>{branches.map(b=><option key={b}>{b}</option>)}</select></label>
 <label className="check"><input type="checkbox" checked={quality} onChange={e=>{setQuality(e.target.checked);setWell('');setBranch('');setSelection(null);}}/> Accepted quality only</label></details></aside>;
 const right=()=> <aside className="chart-side"><details open><summary>Appearance</summary>
 <label>Curve style<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="both">Lines + points</option><option value="lines">Lines</option><option value="points">Points</option></select></label>
 <label>Color by<select value={color} onChange={e=>setColor(e.target.value as typeof color)}><option value="curve">Curve</option><option value="sample">Sample</option><option value="well">Well</option><option value="branch">Branch</option></select></label>
 <label>Numeric color property<select value={numericKey} onChange={e=>{const g=scalarGroups.find(g=>g.key===e.target.value);setNumericKey(e.target.value);setNumericLog(g?.property.includes('permeability')??false);setNumericUnit(g?.unit==='m2'?'mD':g?.property==='porosity'?'%':g?.unit??'');}}><option value="">Off (categorical color)</option>{scalarGroups.map(g=><option value={g.key} key={g.key}>{g.label}</option>)}</select></label>
 {numericGroup&&<><label>Color display unit<select value={colorUnit.label} onChange={e=>setNumericUnit(e.target.value)}>{displayUnits(numericGroup.unit).map(u=><option key={u.label}>{u.label}</option>)}</select></label><label className="check"><input type="checkbox" checked={numericLog} onChange={e=>setNumericLog(e.target.checked)}/> Logarithmic color scale</label><p className="note">Numeric color overrides categorical color. Explicit measurement group; repeats are not averaged.</p></>}
 <label>Marker size ({marker}px)<input type="range" min="2" max="12" value={marker} onChange={e=>setMarker(Number(e.target.value))}/></label>
 <label>Line width ({width}px)<input type="range" min="1" max="6" value={width} onChange={e=>setWidth(Number(e.target.value))}/></label>
 <label>Opacity ({Math.round(opacity*100)}%)<input type="range" min="10" max="100" value={opacity*100} onChange={e=>setOpacity(Number(e.target.value)/100)}/></label></details>
 <SeriesStylePanel series={plot.series} styles={seriesStyles} onChange={setSeriesStyles} defaults={{markerSize:marker,opacity,lineWidth:width}} numericColor={!!numeric}/>
 <ChartStylePanel value={style} onChange={setStyle} x={bx} y={by} xScale={xScale} yScale={yScale}/>
 <details open><summary>Visible curves ({selected.length}/{filtered.length})</summary><button className="secondary" onClick={()=>setSelection(null)}>Select first {MAX_CURVES}</button><button className="secondary" onClick={()=>setSelection([])}>Clear curves</button>
 <div className="curve-list">{filtered.map(c=><label className="check" key={c.id}><input type="checkbox" checked={selected.some(s=>s.id===c.id)} disabled={selected.length>=MAX_CURVES&&!selected.some(s=>s.id===c.id)} onChange={e=>toggle(c.id,e.target.checked)}/><span title={c.name}>{c.name}</span></label>)}</div></details></aside>;
 const scales=()=><ScalePanel x={{name:'X',label:x?x.property+' ['+xu.label+']':'X',scale:xScale,automatic:autoX,manual:xBounds,onChange:setXBounds}} y={{name:'Y',label:y?y.property+' ['+yu.label+']':'Y',scale:yScale,automatic:autoY,manual:yBounds,onChange:setYBounds}} histX={histX} histY={histY} onHistX={setHistX} onHistY={setHistY}/>;
 const graph=(popup:boolean)=> <div className="chart-plot">{(!settingsTarget||popup)&&scales()}{x&&y&&plot.plotted>0?<CurveChart series={plot.series} seriesStyles={seriesStyles} x={{label:unitTitle(x,xu.label),scale:xScale,...bx}} y={{label:unitTitle(y,yu.label),scale:yScale,inverse:reverse,...by}} markerSize={marker} lineWidth={width} opacity={opacity} mode={mode} histX={histX} histY={histY} style={style}/>:<p className="notice">No plottable curves. Choose two distinct measured quantities with at least two compatible paired steps.</p>}{numeric&&numericGroup&&<div className="numeric-color-legend" aria-label="Numeric color legend"><strong>{numericGroup.property} · {numericGroup.method} [{colorUnit.label}] · {numericLog?'log':'linear'}</strong>{numeric.min!==null&&numeric.max!==null?<><div style={{height:10,background:numeric.min===numeric.max?COLOR_STOPS[2]:'linear-gradient(to right,'+COLOR_STOPS.join(',')+')'}}/><div className="chart-status"><span>{Number(numeric.min.toPrecision(5))}</span><span>{Number(numeric.max.toPrecision(5))}</span></div></>:<p className="note">No valid color values.</p>}<p className="note" data-testid="numeric-color-counts">{selected.filter(c=>numeric.entries.get(c.id)?.status==='valid').length} colored · {selected.filter(c=>numeric.entries.get(c.id)?.status==='missing').length} missing · {selected.filter(c=>numeric.entries.get(c.id)?.status==='ambiguous').length} ambiguous · {selected.filter(c=>numeric.entries.get(c.id)?.status==='invalid').length} invalid (gray). Scale over eligible curves, independent of visibility.</p></div>}<div className="chart-status"><span>{selected.length} curves · {plot.plotted} plotted pairs · {plot.excluded} excluded by axis scale</span>{visibleCount!==plot.plotted&&<span>{visibleCount} points inside bounds</span>}</div></div>;
 const toolbar=(popup:boolean)=><div className="chart-toolbar"><h3>Curve Plot</h3><span className="chart-toolbar-spacer"/>{(!settingsTarget||popup)&&<><button type="button" className="secondary" onClick={()=>{const show=!(histX||histY);setHistX(show);setHistY(show);}}>{histX||histY?'Hide histograms':'Show histograms'}</button><button className="secondary" onClick={()=>setShowSettings(v=>!v)}>{showSettings?'Hide settings':'Show settings'}</button></>}{popup?<button onClick={detached.dock}>Return to workspace</button>:<button onClick={detached.target?detached.focus:detached.detach}>{detached.target?'Focus window':'Open in separate window ↗'}</button>}</div>;
 const workspace=(popup:boolean)=>{
  const inlineSettings=!settingsTarget||popup;
  return <div className={'chart-workspace'+((!showSettings||!inlineSettings)?' chart-workspace-wide':'')}>{inlineSettings&&showSettings&&left()}{!popup&&detached.target?<div className="chart-detached-placeholder"><p>Curve Plot is open in a separate window.</p><button onClick={detached.focus}>Focus chart window</button><button className="secondary" onClick={detached.dock}>Return chart here</button></div>:graph(popup)}{inlineSettings&&showSettings&&right()}</div>;
 };
 return <div id={embedded?undefined:"curve-plot"} className="curve-editor explorer-block">{toolbar(false)}
 <p className="note">Pairing uses exact experiment, step and replicate IDs; each curve is a distinct series pair / branch / cycle / repeat. Connect in acquisition order; no interpolation, smoothing, averaging or zero filling.</p>
 <p className="notice">MICP saturation represents the reported phase in the mercury–gas laboratory system, not reservoir water saturation. Missing test conditions remain unknown. Staging results are unreviewed.</p>
 {detached.error&&<p role="alert">{detached.error}</p>}
 {axes.length<2?<p>No multi-step axis candidates in this release.</p>:workspace(false)}
 {settingsTarget&&createPortal(axes.length>=2 ? <div className="dock-chart-settings">{left()}{scales()}{right()}</div> : <p className="note">No compatible axes in this release.</p>,settingsTarget)}
 <p className="note" data-testid="curve-audit">{result.curves.length} eligible curves · {result.unpaired} unpaired steps · {result.ambiguous} ambiguous series segments · {result.conditionMismatch} mismatched condition steps · {result.quality} quality exclusions · {result.invalid} invalid steps/segments. Maximum {MAX_CURVES} visible curves; select/filter others explicitly.</p>
 {active&&<div className="explorer-block"><h3>Curve data & provenance</h3><label>Inspect curve<select value={active.id} onChange={e=>setInspect(e.target.value)}>{selected.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
 <p className="note">{active.analysis} · {active.protocol||'Protocol unknown'} · X series {active.xSeries} / Y series {active.ySeries} · {active.points.filter(p=>!p.reason).length} paired steps. Values below are canonical, not converted display units.</p>
 <div className="table-scroll"><table><thead><tr>{['Step','X ['+x?.unit+']','Y ['+y?.unit+']','X source','Y source','X quality','Y quality','Condition set','Status'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{active.points.map(p=><tr key={p.step}><td>{p.step}</td><td>{fmt(p.x?.value)}</td><td>{fmt(p.y?.value)}</td><td title={fmt(p.x?.source_locator)}>{fmt(p.x?.source_locator)}</td><td title={fmt(p.y?.source_locator)}>{fmt(p.y?.source_locator)}</td><td>{fmt(p.x?.quality_flag)}</td><td>{fmt(p.y?.quality_flag)}</td><td>{p.condition??'—'}</td><td>{p.reason??'paired'}</td></tr>)}</tbody></table></div>
 <details><summary>Recorded conditions and fluids for this curve</summary><p className="note">Only condition sets referenced by the paired points are shown. No conditions is not evidence of ambient pressure or temperature.</p>{[...new Set(active.points.flatMap(p=>p.condition?[p.condition]:[]))].map(k=><div key={k}><strong>{k}</strong>{data.conditions.filter(r=>r.experiment_id===active.experiment&&r.condition_set_id===k).map((r,i)=><p className="note" key={i}>{fmt(r.kind_code)}: {fmt(r.value)} {fmt(r.unit_code)} · {fmt(r.pressure_reference)} · {fmt(r.description)}</p>)}{data.fluids.filter(r=>r.experiment_id===active.experiment&&r.condition_set_id===k).map((r,i)=><p className="note" key={i}>{fmt(r.fluid_name)} · {fmt(r.phase)} · {fmt(r.wetting_role)}</p>)}</div>)}{!active.points.some(p=>p.condition)&&<p className="note">No condition set recorded for these paired points.</p>}</details></div>}
 {detached.target&&createPortal(<div className="chart-popout">{toolbar(true)}{workspace(true)}</div>,detached.target)}
 </div>;
}
