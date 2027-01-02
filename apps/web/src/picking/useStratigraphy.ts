import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {earlyTops,reversals} from '../../../../src/geolab/log_picking.ts';
import type {Layers} from '../../../../src/geolab/log_picking.ts';
import {fillMessage,useLanguage} from '../i18n';
import type {LogSource} from '../logs/logSource';
import type {Interval} from '../logs/trackModel';
import {useSession} from '../workspace/dataSession';
import {roundDepth} from './layering';
import {dropTop,emptyStrata,parentsOf,putTop,setBase,setSure,topPlace,unitName} from './stratigraphy';
import type {Strata,Unit} from './stratigraphy';

/** Tops of horizons in one panel. They belong to the log file, so other panels show them too. */
export function useStratigraphy({source,layers,snapTo,step,interval,full,cursor,reveal,say}:{
  source:LogSource;/** Beds whose boundaries attract a new top. */layers:Layers;snapTo:(depth:number)=>number;step:number;interval:Interval;full:Interval;cursor:number|null;
  reveal:(from:number,to:number)=>void;say:(message:string)=>void;
}){
  const {t,language}=useLanguage(),{interpretation:{units,strata:all},changeStrata,stepStrata,stepsOfStrata}=useSession(),logId=source.id;
  const found=all.find(item=>item.logId===logId),strata=useMemo<Strata>(()=>found??emptyStrata('',logId),[found,logId]);
  /** Horizon in hand: a click puts its top, keys move it. Empty until the person chooses. */
  const [unit,setUnit]=useState('');
  const at=useRef({strata,units,layers});
  at.current={strata,units,layers};
  useEffect(()=>{if(unit&&!units.some(item=>item.id===unit))setUnit('');},[unit,units]);
  const short=useCallback((id:string)=>{const found=at.current.units.find(item=>item.id===id);return found?found.index||unitName(found,t):'';},[t]);
  const depthText=useCallback((depth:number)=>depth.toLocaleString(language,{maximumFractionDigits:4})+' '+t('m'),[language,t]);
  const reversalText=useCallback(([above,below]:readonly [string,string],{tops}:Strata)=>{
    const depth=(id:string)=>depthText(tops.find(item=>item.unit===id)!.depth);
    return fillMessage(t('Older above younger: {above} at {from}, {below} at {to}.'),{above:short(above),from:depth(above),below:short(below),to:depth(below)});
  },[depthText,short,t]);
  const earlyText=useCallback(([id,holder]:readonly [string,string],{tops}:Strata)=>{
    const depth=(id:string)=>depthText(tops.find(item=>item.unit===id)!.depth);
    return fillMessage(t('{name} at {from} stands above the top of {holder} at {to}, which holds it.'),{name:short(id),from:depth(id),holder:short(holder),to:depth(holder)});
  },[depthText,short,t]);
  /** What is unusual in the order of tops, as text. */
  const warnings=useCallback((strata:Strata,units:readonly Unit[],of?:string)=>{
    const known=strata.tops.filter(({unit})=>units.some(({id})=>id===unit)),parents=parentsOf(units),about=(pair:readonly [string,string])=>of===undefined||pair.includes(of);
    return {early:earlyTops(known,parents).filter(about).map(pair=>earlyText(pair,strata)),turned:reversals(units.map(({id})=>id),known,parents).filter(about).map(pair=>reversalText(pair,strata))};
  },[earlyText,reversalText]);
  const problems=useMemo(()=>{const {early,turned}=warnings(strata,units);return [...early,...turned];},[strata,units,warnings]);

  const choose=useCallback((id:string)=>{setUnit(id);say('');},[say]);
  const place=useCallback((id:string,pointer:number,free:boolean)=>topPlace(free?{boundaries:[],beds:[]}:at.current.layers,at.current.strata,id,pointer,free?depth=>depth:snapTo),[snapTo]);
  /** False when the top cannot stand there. */
  const put=useCallback((id:string,depth:number,/** A click moves a top from a place that may be out of sight. */far=false)=>{
    const {strata,units}=at.current,before=strata.tops.find(item=>item.unit===id);
    let after:Strata;
    try{after=putTop(strata,id,depth);}
    catch{say(t(strata.base!==null&&depth>=strata.base?'A top stands above the base of the lowest horizon.':'Another top stands at this depth.'));return false;}
    setUnit(id);
    if(after===strata)return true;
    changeStrata(logId,now=>putTop(now,id,depth));
    const {early,turned}=warnings(after,units,id);
    // One short sentence: a second line would push the tracks down. The table names every reversed pair.
    say(early.length?early[0]:turned.length?turned[0]+' '+t('It is saved: faults and overturned folds do so.'):far&&before?fillMessage(t('The top of {name} moved from {from} to {to}.'),{name:short(id),from:depthText(before.depth),to:depthText(depth)}):'');
    return true;
  },[changeStrata,depthText,logId,say,short,t,warnings]);
  const add=useCallback((id:string,pointer:number,free:boolean)=>{
    if(!id){say(t('Choose a horizon in the list first.'));return false;}
    const depth=place(id,pointer,free);
    if(depth===null){say(t('No free place for a top here.'));return false;}
    return put(id,depth,true);
  },[place,put,say,t]);
  const remove=useCallback((id:string)=>{say('');changeStrata(logId,now=>dropTop(now,id));},[changeStrata,logId,say]);
  const mark=useCallback((id:string,sure:boolean)=>{say('');changeStrata(logId,now=>setSure(now,id,sure));},[changeStrata,logId,say]);
  const putBase=useCallback((base:number|null)=>{
    try{setBase(at.current.strata,base);}catch{return false;}
    say('');changeStrata(logId,now=>setBase(now,base));
    return true;
  },[changeStrata,logId,say]);
  const undo=useCallback(()=>{say('');return stepStrata(logId,'back');},[stepStrata,logId,say]),redo=useCallback(()=>{say('');return stepStrata(logId,'forward');},[stepStrata,logId,say]);
  const steps=stepsOfStrata(strata.id),canUndo=steps.past.length>0,canRedo=steps.future.length>0;

  /** Keys of the tracks. True when the key belongs to the tool. */
  function onKey(event:KeyboardEvent){
    if(event.key==='Escape'){if(!unit)return false;choose('');return true;}
    if(event.key==='Enter'){add(unit,cursor??(interval.from+interval.to)/2,event.altKey);return true;}
    const top=strata.tops.find(item=>item.unit===unit);
    if(!top)return false;
    if(event.key==='Delete'||event.key==='Backspace'){remove(unit);return true;}
    if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return false;
    const depth=roundDepth(top.depth+(event.key==='ArrowDown'?step:-step)*(event.shiftKey?10:1));
    if(depth>=full.from&&depth<=full.to&&put(unit,depth))reveal(depth,depth);
    return true;
  }
  const tools=useMemo(()=>({strata,units,unit,choose,place,put,add,remove,mark,putBase,undo,redo,canUndo,canRedo,problems}),
    [strata,units,unit,choose,place,put,add,remove,mark,putBase,undo,redo,canUndo,canRedo,problems]);
  return {tools,onKey};
}
