import {useTranslation} from "../i18n";
import {useEffect,useState} from 'react';
import type {Bounds,Scale} from './scales';
import {parseBounds} from './scales';
type AxisProps={name:'X'|'Y';label:string;scale:Scale;automatic:Bounds;manual:Bounds|null;onChange:(b:Bounds|null)=>void;resetRevision?:number};
const fmt=(v:number)=>String(v);
export function AxisRange({name,label,scale,automatic,manual,onChange,resetRevision}:AxisProps){
 const t=useTranslation();
 const actual=manual??automatic;
 const [lo,setLo]=useState(fmt(actual.min)),[hi,setHi]=useState(fmt(actual.max)),[error,setError]=useState('');
 useEffect(()=>{setLo(fmt(actual.min));setHi(fmt(actual.max));setError('');},[actual.min,actual.max,scale,label,manual===null,resetRevision]);
 function apply(){try{onChange(parseBounds(lo,hi,scale));setError('');}catch(e){setError(e instanceof Error?e.message:'Invalid bounds');}}
 return <div className="scale-axis"><div className="scale-label"><strong>{name} · {label}</strong><span>{manual?t("Manual"):t("Auto")}</span></div>
 <div className="scale-fields"><label>{name}{t(" min")}<input aria-label={name+t(" min")} value={lo} onChange={e=>setLo(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')apply();}} inputMode="decimal"/></label>
 <label>{name}{t(" max")}<input aria-label={name+t(" max")} value={hi} onChange={e=>setHi(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')apply();}} inputMode="decimal"/></label>
 <button type="button" className="secondary" onClick={apply}>{t("Apply ")}{name}</button><button type="button" className="secondary" onClick={()=>{onChange(null);setLo(fmt(automatic.min));setHi(fmt(automatic.max));setError('');}}>{t("Auto ")}{name}</button></div>
 {error&&<p role="alert"> {t(error)}</p>}</div>;
}
export default function ScalePanel({x,y,histX,histY,onHistX,onHistY,onAutoBoth}:{onAutoBoth?:()=>void;x:AxisProps;y:AxisProps;histX:boolean;histY:boolean;onHistX:(v:boolean)=>void;onHistY:(v:boolean)=>void}){
 const t=useTranslation();
 const [revision,setRevision]=useState(0);
 return <div className="scale-panel" role="group" aria-label={t("Axis scales")}><div className="scale-heading"><strong>{t("Axis scales")}</strong><button type="button" className="secondary" onClick={()=>{if(onAutoBoth)onAutoBoth();else{x.onChange(null);y.onChange(null);}setRevision(v=>v+1);}}>{t("Auto both")}</button></div>
 <div className="scale-grid"><AxisRange {...x} resetRevision={revision}/><AxisRange {...y} resetRevision={revision}/></div>
 <div className="scale-hist"><label className="check"><input type="checkbox" checked={histX} onChange={e=>onHistX(e.target.checked)}/>{t(" X histogram")}</label><label className="check"><input type="checkbox" checked={histY} onChange={e=>onHistY(e.target.checked)}/>{t(" Y histogram")}</label></div>
 <p className="note">{t("Bounds use displayed units. Log scales require positive values. Histograms count visible pairs, in axis-aligned bins. Scroll moves the page.")}</p></div>;
}
