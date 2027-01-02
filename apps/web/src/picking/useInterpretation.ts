import {useCallback,useMemo,useRef,useState} from 'react';
import type {RefObject} from 'react';
import type {Layers} from '../../../../src/geolab/log_picking.ts';
import {addStep,createLayering,moveRocks,noSteps,stepBack,stepForward,stepsOf,withKnownRocks} from './layering';
import type {Interpretation,Layering,Rock,Steps} from './layering';
import {emptyMatch} from './matching';
import type {DepthMatch} from './matching';
import {keepManual} from './readings';
import type {Division,Readings} from './readings';
import {emptyStrata,moveTops,withKnownUnits} from './stratigraphy';
import type {Strata,Unit} from './stratigraphy';

export type Moves=ReadonlyMap<string,string|null>;
const noMoves:Moves=new Map();
const inSteps=<T,>(all:Map<string,Steps<T>>,edit:(item:T)=>T)=>{for(const [id,{past,future}] of all)all.set(id,{past:past.map(edit),future:future.map(edit)});};
/** Lists before a change, with the objects that it touched as they were and as it left them. */
type ListStep=Pick<Interpretation,'rocks'|'units'>&{layerings:ReadonlyMap<string,readonly [Layering,Layering]>;strata:ReadonlyMap<string,readonly [Strata,Strata]>};
/** Objects that a change replaced. */
const replaced=<T extends {id:string}>(before:readonly T[],after:readonly T[])=>new Map(after.flatMap((item,index)=>item===before[index]?[]:[[item.id,[before[index],item] as const] as const]));

/** Objects of one kind, one for a log file, with steps for undo. The first change makes the object. */
function useFileObjects<T extends {id:string;logId:string}>(kind:'matches'|'strata',latest:RefObject<Interpretation>,set:(next:Interpretation)=>void,make:(logId:string)=>T,/** Fits a former state to the present one. */fit:(next:T,now:T)=>T){
  const steps=useRef(new Map<string,Steps<T>>()).current,rules=useRef({make,fit});
  rules.current={make,fit};
  return useMemo(()=>{
    const walk=stepsOf<T>(item=>item),all=()=>latest.current[kind] as unknown as readonly T[],write=(items:readonly T[])=>set({...latest.current,[kind]:items});
    const find=(logId:string)=>all().find(item=>item.logId===logId)??rules.current.make(logId);
    const put=(next:T)=>write(all().some(item=>item.logId===next.logId)?all().map(item=>item.logId===next.logId?next:item):[...all(),next]);
    /** One step for undo. */
    const change=(logId:string,edit:(item:T)=>T)=>{
      const before=find(logId),after=edit(before);
      if(after===before)return;
      steps.set(before.id,walk.add(steps.get(before.id)??noSteps,before));
      put(after);
    };
    return {find,put,change,
      /** Former states follow a replacement in the list, so undo does not lose what they name. */
      fix:(edit:(item:T)=>T)=>inSteps(steps,edit),
      step(logId:string,way:'back'|'forward'){
        const now=find(logId),next=walk[way](steps.get(now.id)??noSteps,now);
        if(!next)return false;
        steps.set(now.id,next.steps);
        put(rules.current.fit(next.layers,now));
        return true;
      },
      stepsOf:(id:string):Steps<T>=>steps.get(id)??noSteps,
      take(logId:string){
        const found=all().find(item=>item.logId===logId);
        if(found)write(all().filter(item=>item!==found));
        return found;
      },
      /** What was made after the deletion stays one step back. */
      giveBack(item:T){
        const found=all().find(({logId})=>logId===item.logId),back=rules.current.fit(item,item);
        if(found)change(item.logId,now=>({...back,id:now.id}));else put(back);
      }};
  },[kind,latest,set,steps]);
}
/** Interpretation of the session. It belongs to log files and not to the charts that show it. */
export function useInterpretation(initial:Interpretation){
  // Several changes can follow each other before the next render, so each one starts from the latest value.
  const latest=useRef(initial),[state,setState]=useState(initial);
  /** Steps live as long as the session and do not go to the file. */
  const steps=useRef(new Map<string,Steps>()).current;
  const set=useCallback((next:Interpretation)=>{latest.current=next;setState(next);},[]);
  const find=(id:string)=>latest.current.layerings.find(item=>item.id===id);
  const put=useCallback((id:string,patch:Partial<Layering>)=>set({...latest.current,layerings:latest.current.layerings.map(item=>item.id===id?{...item,...patch}:item)}),[set]);
  const addLayering=useCallback((logId:string,start:Partial<Division>={})=>{
    const id='layering-'+crypto.randomUUID();
    set(createLayering(latest.current,{id,logId,...start}));
    return id;
  },[set]);
  /** One step for undo. */
  const changeLayers=useCallback((id:string,change:(layers:Layering)=>Layers&{readings?:Readings})=>{
    const before=find(id);
    if(!before)return;
    const {boundaries,beds,readings}=keepManual({readings:before.readings,...change(before)});
    if(boundaries===before.boundaries&&beds===before.beds&&readings===before.readings)return;
    steps.set(id,addStep(steps.get(id)??noSteps,before));
    put(id,{boundaries,beds,readings});
  },[put,steps]);
  const step=useCallback((id:string,move:typeof stepBack)=>{
    const now=find(id),next=now&&move(steps.get(id)??noSteps,now);
    if(!next)return false;
    steps.set(id,next.steps);
    put(id,withKnownRocks(next.layers,latest.current.rocks));
    return true;
  },[put,steps]);
  const undoLayers=useCallback((id:string)=>step(id,stepBack),[step]),redoLayers=useCallback((id:string)=>step(id,stepForward),[step]);
  const renameLayering=useCallback((id:string,name:string)=>put(id,{name}),[put]);
  const copyLayering=useCallback((id:string,name:string)=>{
    const found=find(id);
    if(!found)return undefined;
    const copy='layering-'+crypto.randomUUID();
    set(createLayering(latest.current,{id:copy,logId:found.logId,name,boundaries:found.boundaries,beds:found.beds,readings:found.readings}));
    return copy;
  },[set]);
  const takeLayering=useCallback((id:string)=>{
    const index=latest.current.layerings.findIndex(item=>item.id===id),layering=latest.current.layerings[index];
    if(!layering)return undefined;
    set({...latest.current,layerings:latest.current.layerings.filter(item=>item!==layering)});
    return {layering,index};
  },[set]);
  const returnLayering=useCallback((layering:Layering,index:number)=>{
    const items=[...latest.current.layerings];
    items.splice(index,0,withKnownRocks(layering,latest.current.rocks));
    set({...latest.current,layerings:items});
  },[set]);
  const dropLayerings=useCallback((logId:string)=>{
    const {layerings,matches,strata}=latest.current;
    if([...layerings,...matches,...strata].some(item=>item.logId===logId))set({...latest.current,layerings:layerings.filter(item=>item.logId!==logId),matches:matches.filter(item=>item.logId!==logId),strata:strata.filter(item=>item.logId!==logId)});
  },[set]);
  const match=useFileObjects<DepthMatch>('matches',latest,set,logId=>emptyMatch('match-'+crypto.randomUUID(),logId),(next,now)=>({...next,on:now.on}));
  const {change:changeMatch,step:stepMatch,stepsOf:stepsOfMatch,take:takeMatch,giveBack:returnMatch,put:putMatch,find:matchOf}=match;
  /** Switching a match off is a way to look and not a step. */
  const switchMatch=useCallback((logId:string,on:boolean)=>putMatch({...matchOf(logId),on}),[putMatch,matchOf]);
  const strata=useFileObjects<Strata>('strata',latest,set,logId=>emptyStrata('strata-'+crypto.randomUUID(),logId),next=>withKnownUnits(next,latest.current.units));
  const {change:changeStrata,step:stepStrata,stepsOf:stepsOfStrata,take:takeStrata,giveBack:returnStrata,fix:fixStrata}=strata;
  const listSteps=useRef<ListStep[]>([]),[canUndoLists,setCanUndoLists]=useState(false);
  const saveLists=useCallback((next:Interpretation)=>{
    const {rocks,units,layerings,strata}=latest.current;
    listSteps.current=[...listSteps.current,{rocks,units,layerings:replaced(layerings,next.layerings),strata:replaced(strata,next.strata)}].slice(-100);
    setCanUndoLists(true);set(next);
  },[set]);
  /** `moves` names what the beds of a deleted rock get. Without an answer they stay without a rock. */
  const saveRocks=useCallback((rocks:readonly Rock[],moves:Moves=noMoves)=>{
    const edit=<T extends Division>(item:T)=>withKnownRocks(moveRocks(item,moves),rocks);
    saveLists({...latest.current,rocks,layerings:latest.current.layerings.map(edit)});
    inSteps(steps,item=>moveRocks(item,moves));
  },[saveLists,steps]);
  /** Tops of the units that left the list go with them, unless `moves` gives them to another unit. */
  const saveUnits=useCallback((units:readonly Unit[],moves:Moves=noMoves)=>{
    const edit=(item:Strata)=>withKnownUnits(moveTops(item,moves),units);
    saveLists({...latest.current,units,strata:latest.current.strata.map(edit)});
    // A former state that had both units keeps them, and the deleted one leaves it when it returns.
    fixStrata(item=>{try{return moveTops(item,moves);}catch{return item;}});
  },[fixStrata,saveLists]);
  /** Beds and tops that were changed after the lists stay as they are now. False when they use what the undo would take away. */
  const undoLists=useCallback(()=>{
    const step=listSteps.current.at(-1);
    if(!step)return false;
    const back=<T extends {id:string}>(items:readonly T[],touched:ReadonlyMap<string,readonly [T,T]>)=>items.map(item=>{const [before,after]=touched.get(item.id)??[];return before&&after===item?before:item;});
    const layerings=back(latest.current.layerings,step.layerings),strata=back(latest.current.strata,step.strata);
    if(layerings.some(item=>withKnownRocks(item,step.rocks)!==item)||strata.some(item=>withKnownUnits(item,step.units)!==item))return false;
    listSteps.current=listSteps.current.slice(0,-1);
    setCanUndoLists(listSteps.current.length>0);
    set({...latest.current,rocks:step.rocks,units:step.units,layerings,strata});
    return true;
  },[set]);
  /** Lists of a new project. This is not a change of the person. */
  const startLists=useCallback((lists:Pick<Interpretation,'rocks'|'units'>)=>set({...latest.current,...lists}),[set]);
  const layerSteps=useCallback((id:string)=>steps.get(id)??noSteps,[steps]);
  return useMemo(()=>({interpretation:state,addLayering,changeLayers,undoLayers,redoLayers,layerSteps,renameLayering,copyLayering,takeLayering,returnLayering,dropLayerings,saveRocks,changeMatch,switchMatch,stepMatch,stepsOfMatch,takeMatch,returnMatch,changeStrata,stepStrata,stepsOfStrata,takeStrata,returnStrata,saveUnits,undoLists,canUndoLists,startLists}),
    [state,addLayering,changeLayers,undoLayers,redoLayers,layerSteps,renameLayering,copyLayering,takeLayering,returnLayering,dropLayerings,saveRocks,changeMatch,switchMatch,stepMatch,stepsOfMatch,takeMatch,returnMatch,changeStrata,stepStrata,stepsOfStrata,takeStrata,returnStrata,saveUnits,undoLists,canUndoLists,startLists]);
}
