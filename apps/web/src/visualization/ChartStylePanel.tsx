import {useTranslation} from "../i18n";
import {useState} from 'react';
import type {Bounds,Scale} from './scales';
import {renderCoordinate} from './scales';
export type ChartStyle={gridX:boolean;gridY:boolean;legend:boolean;bins:number;histSize:number;xStep:number|null;yStep:number|null;histSizeY?:number};
export const defaultChartStyle:ChartStyle={gridX:true,gridY:true,legend:true,bins:20,histSize:28,xStep:null,yStep:null};
export function swapAxisStyle(style:ChartStyle):ChartStyle{
 return {...style,gridX:style.gridY,gridY:style.gridX,xStep:style.yStep,yStep:style.xStep};
}
export function validTickStep(step:number|null,bounds:Bounds,scale:Scale){
 if(step===null||!Number.isFinite(step)||step<=0)return undefined;
 const span=renderCoordinate(bounds.max,scale)-renderCoordinate(bounds.min,scale);
 return Number.isFinite(span)&&span/step<=100&&span/step>=.1?step:undefined;
}
function TickStep({axis,scale,bounds,value,onChange}:{axis:'X'|'Y';scale:Scale;bounds:Bounds;value:number|null;onChange:(v:number|null)=>void}){
 const t=useTranslation();
 const [draft,setDraft]=useState(value===null?'':String(value));
 const [error,setError]=useState('');
 const invalid=value!==null&&validTickStep(value,bounds,scale)===undefined;
 return <><label>{axis}{t(" tick step (")}{scale==='log'?'decades':t("display units")})<input aria-label={axis+t(" tick step")} value={draft} placeholder={t("Auto")} onChange={e=>setDraft(e.target.value)}/></label><button type="button" className="secondary" onClick={()=>{if(!draft.trim()){onChange(null);setError('');return;}const n=Number(draft);if(validTickStep(n,bounds,scale)===undefined){setError('Use a positive step with at most 100 intervals in the current range.');return;}onChange(n);setError('');}}>{t("Apply ")}{axis}{t(" step")}</button>{(error||invalid)&&<p role="alert">{error||t("Step outside current range; automatic ticks used.")}</p>}<button type="button" className="secondary" onClick={()=>{setDraft('');setError('');onChange(null);}}>{t("Auto ")}{axis}{t(" step")}</button></>;
}
export function ChartStylePanel({value,onChange,x,y,xScale,yScale}:{value:ChartStyle;onChange:(v:ChartStyle)=>void;x:Bounds;y:Bounds;xScale:Scale;yScale:Scale}){
 const t=useTranslation();
 const set=(k:keyof ChartStyle,v:ChartStyle[keyof ChartStyle])=>onChange({...value,[k]:v});
 return <details><summary>{t("Grid, legend & histograms")}</summary>
 <label className="check"><input type="checkbox" checked={value.gridX} onChange={e=>set('gridX',e.target.checked)}/>{t(" X grid")}</label>
 <label className="check"><input type="checkbox" checked={value.gridY} onChange={e=>set('gridY',e.target.checked)}/>{t(" Y grid")}</label>
 <label className="check"><input type="checkbox" checked={value.legend} onChange={e=>set('legend',e.target.checked)}/>{t(" Show series legend")}</label>
 <TickStep key={'x'+xScale+value.xStep} axis="X" scale={xScale} bounds={x} value={value.xStep} onChange={v=>set('xStep',v)}/>
 <TickStep key={'y'+yScale+value.yStep} axis="Y" scale={yScale} bounds={y} value={value.yStep} onChange={v=>set('yStep',v)}/>
 <label>{t("Histogram bins (")}{value.bins})<input type="range" min="5" max="60" step="5" value={value.bins} onChange={e=>set('bins',Number(e.target.value))}/></label>
 <label>{t("Histogram thickness (")}{value.histSize}{t("px)")}<input type="range" min="12" max="60" step="4" value={value.histSize} onChange={e=>set('histSize',Number(e.target.value))}/></label>
 </details>;
}
