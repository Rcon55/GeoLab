import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {addTie,moveTie,removeTie} from '../../../../src/geolab/log_picking.ts';
import type {Agreement,Tie} from '../../../../src/geolab/log_picking.ts';
import {fillMessage,useLanguage} from '../i18n';
import {coreDepths,coreFields,corePoints} from '../logs/coreOverlay';
import type {CoreLink} from '../logs/coreOverlay';
import type {LogSource} from '../logs/logSource';
import type {Interval} from '../logs/trackModel';
import type {AnalysisSource} from '../subsets';
import {useSession} from '../workspace/dataSession';
import {depthStep,roundDepth} from './layering';
import {changeRuns,changeTies,comparable,isReference,joinRun,linkCurves,losesTies,matchedDepths,runAt,runsOf,sameCurve,setOf,similarity,splitRun,startRuns,tiesOf,unlinkCurve} from './matching';
import type {Compared,CoreRun,CurveRef,DepthMatch} from './matching';
import {firstMethod} from './readings';

/** What the pointer moves: the set of a curve, or the core with one measurement to compare. */
export type Moving={curve:CurveRef}|{core:string};
export type Similarity={name:string;reference:string;before:Agreement;after:Agreement};
const noRuns:readonly CoreRun[]=[];
const isLog=(quantity:string|undefined)=>firstMethod(quantity)==='geometric';

/** Depth matching of one panel. The match belongs to the log file, so other panels show it too. */
export function useMatching({source,sources,match,link,cores,active,interval,full,cursor,reveal,say}:{
  source:LogSource;sources:readonly LogSource[];match:DepthMatch|undefined;link:CoreLink|undefined;cores:readonly AnalysisSource[];/** The tool is in use. */active:boolean;interval:Interval;full:Interval;cursor:number|null;
  reveal:(from:number,to:number)=>void;say:(message:string)=>void;
}){
  const {t}=useLanguage(),{changeMatch,switchMatch,stepMatch,stepsOfMatch}=useSession();
  const [moving,setMoving]=useState<Moving|null>(null),[chosen,setChosen]=useState<string|null>(null);
  const on=match?.on??true,logId=source.id;
  const curveOf=useCallback((curve:CurveRef)=>{const from=sources.find(item=>item.id===curve.logId),own=from?.logs.curves[curve.position-1];return from&&own?.values.length===from.logs.depthsM.length?{from,own}:undefined;},[sources]);
  const nameOf=useCallback((curve:CurveRef)=>{const found=curveOf(curve);return found?found.own.name+(found.from.id===logId?'':' ('+found.from.name+')'):t('Not in the session');},[curveOf,logId,t]);
  const coreSource=cores.find(item=>item.id===link?.sourceId),coreMoves=!!moving&&'core' in moving&&!!link&&!!coreSource;
  const set=useMemo(()=>moving&&'curve' in moving&&curveOf(moving.curve)?setOf(match,moving.curve):undefined,[moving,match,curveOf]),ties=set?.ties;
  const depths=useMemo(()=>coreSource&&link?coreDepths(coreSource,link):[],[coreSource,link]);
  const runs=useMemo(()=>!link||!coreSource?noRuns:runsOf(match,link)??startRuns(depths),[match,link,coreSource,depths]);
  const step=useMemo(()=>depthStep(source.logs.depthsM),[source]);

  const at=useRef({moving,ties,runs,link,match,on});
  at.current={moving,ties,runs,link,match,on};
  // What is gone cannot stay selected. The reference never moves.
  useEffect(()=>{
    if(moving&&('core' in moving?!coreMoves:!set||isReference(match,set)))setMoving(null);
    if(chosen&&!(coreMoves?runs:ties??[]).some(item=>item.id===chosen))setChosen(null);
  },[moving,coreMoves,set,match,chosen,runs,ties]);

  const choose=useCallback((next:Moving|null)=>{setMoving(next);setChosen(null);say('');},[say]);
  const change=useCallback((edit:(match:DepthMatch)=>DepthMatch)=>{say('');changeMatch(logId,edit);},[changeMatch,logId,say]);
  const editTies=useCallback((edit:(ties:readonly Tie[])=>readonly Tie[])=>{
    const {moving}=at.current;
    if(moving&&'curve' in moving)change(match=>changeTies(match,moving.curve,edit,'set-'+crypto.randomUUID()));
  },[change]);
  /** Why nothing can be changed now. Empty when it can. */
  const refusal=useCallback(()=>!at.current.on?'The match is switched off. Switch it on to change it.':!at.current.moving?'Click the name of a curve or of core above its track first.':'',[]);
  const tie=useCallback((pointer:number)=>{
    const why=refusal(),depth=roundDepth(pointer);
    if(why){say(t(why));return false;}
    if(at.current.ties?.some(item=>Math.abs(item.depth-depth)<step)){say(t('Another tie is closer than one depth step.'));return false;}
    const id='tie-'+crypto.randomUUID();
    editTies(ties=>addTie(ties,depth,id));
    setChosen(id);
    return true;
  },[editTies,refusal,say,step,t]);
  const moveTo=useCallback((id:string,depth:number)=>{
    const ties=at.current.ties??[],index=ties.findIndex(item=>item.id===id);
    if(index<0||refusal())return false;
    if(ties[index].depth===depth)return true;
    if(!Number.isFinite(depth)||!(depth>(ties[index-1]?.depth??-Infinity)&&depth<(ties[index+1]?.depth??Infinity)))return false;
    editTies(ties=>moveTie(ties,id,depth));
    return true;
  },[editTies,refusal]);
  const untie=useCallback((id:string)=>{editTies(ties=>removeTie(ties,id));setChosen(null);},[editTies]);
  const editRuns=useCallback((runs:readonly CoreRun[])=>{const {link}=at.current;if(link)change(match=>changeRuns(match,link,runs));},[change]);
  const shiftTo=useCallback((id:string,shift:number)=>{
    const {runs}=at.current,run=runs.find(item=>item.id===id),next=roundDepth(shift);
    if(!run||!Number.isFinite(shift)||refusal())return false;
    if(run.shift!==next)editRuns(runs.map(item=>item===run?{...run,shift:next}:item));
    return true;
  },[editRuns,refusal]);
  const split=useCallback((depth:number)=>{
    const next=splitRun(at.current.runs,depths,depth,'run-'+crypto.randomUUID());
    if(next)editRuns(next);else say(t('Both parts of a core interval need samples.'));
    return !!next;
  },[depths,editRuns,say,t]);
  const join=useCallback((id:string)=>editRuns(joinRun(at.current.runs,id)),[editRuns]);
  const add=useCallback((curves:readonly CurveRef[])=>{
    const {moving,match}=at.current;
    if(!moving||!('curve' in moving))return;
    const lost=losesTies(match,moving.curve,curves);
    if(lost.length&&!window.confirm(fillMessage(t('Already matched: {names}. Replace their ties with those of {name}?'),{names:lost.map(nameOf).join(', '),name:nameOf(moving.curve)})))return;
    change(match=>linkCurves(match,moving.curve,curves,'set-'+crypto.randomUUID()));
  },[change,nameOf,t]);
  const unlink=useCallback((curve:CurveRef)=>{
    const {moving}=at.current;
    change(match=>unlinkCurve(match,curve,'set-'+crypto.randomUUID()));
    // The others stay in hand.
    if(moving&&'curve' in moving&&sameCurve(moving.curve,curve)){
      const rest=setOf(at.current.match,curve).curves.find(item=>!sameCurve(item,curve));
      if(rest)setMoving({curve:rest});
    }
  },[change]);
  const setReference=useCallback((reference:CurveRef|null)=>change(match=>({...match,reference})),[change]);
  const toggle=useCallback((on:boolean)=>{say('');switchMatch(logId,on);},[switchMatch,logId,say]);
  const undo=useCallback(()=>{say('');return stepMatch(logId,'back');},[stepMatch,logId,say]);
  const redo=useCallback(()=>{say('');return stepMatch(logId,'forward');},[stepMatch,logId,say]);
  const steps=match&&stepsOfMatch(match.id),canUndo=!!steps?.past.length,canRedo=!!steps?.future.length;

  // Long curves take a while to compare, so this waits until nothing moves.
  const [compared,setCompared]=useState<Similarity|null>(null);
  const reference=match?.reference??null;
  useEffect(()=>{
    const base=reference&&curveOf(reference);
    if(!active||!base||!moving){setCompared(null);return;}
    // The former numbers stay until the new ones are ready, so the tracks do not jump.
    const timer=window.setTimeout(()=>{
      const scale=(from:LogSource,position:number)=>isLog(from.quantities[position]);
      const against:Compared={depths:matchedDepths(base.from.logs.depthsM,tiesOf(match,reference)),values:base.own.values,log:scale(base.from,reference.position)},prepared={...against,values:comparable(against)};
      const pair=(name:string,before:Float64Array,after:Float64Array,values:Float64Array,reach:number)=>setCompared({name,reference:nameOf(reference),before:similarity(prepared,before,values,interval,reach),after:similarity(prepared,after,values,interval,reach)});
      if('curve' in moving){
        const found=curveOf(moving.curve);
        if(!found){setCompared(null);return;}
        const own=found.from.logs.depthsM,values=comparable({values:found.own.values,log:scale(found.from,moving.curve.position)});
        pair(found.own.name,own,matchedDepths(own,tiesOf(match,moving.curve)),values,Math.max(depthStep(own),depthStep(base.from.logs.depthsM))/2);
      }else if(coreSource&&link){
        const field=coreFields(coreSource)?.values.find(item=>item.ref===moving.core);
        if(!field){setCompared(null);return;}
        const points=corePoints(coreSource,link,field.ref).points.filter(({depth})=>!chosen||runAt(runs,depth)?.id===chosen);
        pair(t('Core')+': '+field.name,Float64Array.from(points,point=>point.depth),Float64Array.from(points,({depth})=>depth+(on?runAt(runs,depth)?.shift??0:0)),
          comparable({values:Float64Array.from(points,point=>point.value),log:isLog(field.quantity)}),depthStep(base.from.logs.depthsM));
      }
    },150);
    return ()=>window.clearTimeout(timer);
  },[active,reference,moving,match,interval,runs,chosen,coreSource,link,curveOf,nameOf,on,t]);

  /** Keys of the tracks. True when the key belongs to the tool. */
  function onKey(event:KeyboardEvent){
    if(event.key==='Escape'){
      if(chosen)setChosen(null);else if(moving)choose(null);else return false;
      return true;
    }
    if(event.key==='Enter'&&!coreMoves){tie(cursor??(interval.from+interval.to)/2);return true;}
    const way=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0,by=way*step*(event.shiftKey?10:1);
    if(coreMoves){
      const run=runs.find(item=>item.id===chosen);
      if(!run||!way)return false;
      if(!shiftTo(run.id,run.shift+by))say(t(refusal()));
      return true;
    }
    const selected=ties?.find(item=>item.id===chosen);
    if(!selected)return false;
    if(event.key==='Delete'||event.key==='Backspace'){if(refusal())say(t(refusal()));else untie(selected.id);return true;}
    if(!way)return false;
    const depth=roundDepth(selected.depth+by);
    if(depth<full.from||depth>full.to||!moveTo(selected.id,depth))say(t(refusal()||'The tie cannot pass its neighbour.'));
    else reveal(depth,depth);
    return true;
  }
  const tools=useMemo(()=>({match,on,moving,choose,set,ties:ties??[],runs,depths,coreMoves,chosen,setChosen,tie,moveTo,untie,shiftTo,split,join,add,unlink,setReference,toggle,undo,redo,canUndo,canRedo,compared,nameOf,refusal,link}),
    [match,on,moving,choose,set,ties,runs,depths,coreMoves,chosen,tie,moveTo,untie,shiftTo,split,join,add,unlink,setReference,toggle,undo,redo,canUndo,canRedo,compared,nameOf,refusal,link]);
  return {tools,onKey};
}
export type MatchingTools=ReturnType<typeof useMatching>['tools'];
