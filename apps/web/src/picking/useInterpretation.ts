import {useCallback,useMemo,useRef,useState} from 'react';
import type {Layers} from '../../../../src/geolab/log_picking.ts';
import {addStep,createLayering,noSteps,stepBack,stepForward,stepsOf,withKnownRocks} from './layering';
import type {Interpretation,Layering,Rock,Steps} from './layering';
import {emptyMatch} from './matching';
import type {DepthMatch} from './matching';
import {keepManual} from './readings';
import type {Division,Readings} from './readings';

const matchStep=stepsOf<DepthMatch>(match=>match);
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
    const {layerings,matches}=latest.current;
    if([...layerings,...matches].some(item=>item.logId===logId))set({...latest.current,layerings:layerings.filter(item=>item.logId!==logId),matches:matches.filter(item=>item.logId!==logId)});
  },[set]);
  const saveRocks=useCallback((rocks:readonly Rock[])=>set({...latest.current,rocks}),[set]);
  const putMatch=useCallback((match:DepthMatch)=>{const {matches}=latest.current;set({...latest.current,matches:matches.some(item=>item.logId===match.logId)?matches.map(item=>item.logId===match.logId?match:item):[...matches,match]});},[set]);
  const matchSteps=useRef(new Map<string,Steps<DepthMatch>>()).current;
  const matchOf=(logId:string)=>latest.current.matches.find(item=>item.logId===logId)??emptyMatch('match-'+crypto.randomUUID(),logId);
  /** One step for undo. The first change makes the object. */
  const changeMatch=useCallback((logId:string,change:(match:DepthMatch)=>DepthMatch)=>{
    const before=matchOf(logId),after=change(before);
    if(after===before)return;
    matchSteps.set(before.id,matchStep.add(matchSteps.get(before.id)??noSteps,before));
    putMatch(after);
  },[putMatch,matchSteps]);
  /** Switching a match off is a way to look and not a step. */
  const switchMatch=useCallback((logId:string,on:boolean)=>putMatch({...matchOf(logId),on}),[putMatch]);
  const stepMatch=useCallback((logId:string,way:'back'|'forward')=>{
    const now=matchOf(logId),next=matchStep[way](matchSteps.get(now.id)??noSteps,now);
    if(!next)return false;
    matchSteps.set(now.id,next.steps);
    putMatch({...next.layers,on:now.on});
    return true;
  },[putMatch,matchSteps]);
  const stepsOfMatch=useCallback((id:string):Steps<DepthMatch>=>matchSteps.get(id)??noSteps,[matchSteps]);
  const takeMatch=useCallback((logId:string)=>{
    const match=latest.current.matches.find(item=>item.logId===logId);
    if(match)set({...latest.current,matches:latest.current.matches.filter(item=>item!==match)});
    return match;
  },[set]);
  /** What was made after the deletion stays one step back. */
  const returnMatch=useCallback((match:DepthMatch)=>{
    if(latest.current.matches.some(item=>item.logId===match.logId))changeMatch(match.logId,now=>({...match,id:now.id}));else putMatch(match);
  },[changeMatch,putMatch]);
  const layerSteps=useCallback((id:string)=>steps.get(id)??noSteps,[steps]);
  return useMemo(()=>({interpretation:state,addLayering,changeLayers,undoLayers,redoLayers,layerSteps,renameLayering,copyLayering,takeLayering,returnLayering,dropLayerings,saveRocks,changeMatch,switchMatch,stepMatch,stepsOfMatch,takeMatch,returnMatch}),
    [state,addLayering,changeLayers,undoLayers,redoLayers,layerSteps,renameLayering,copyLayering,takeLayering,returnLayering,dropLayerings,saveRocks,changeMatch,switchMatch,stepMatch,stepsOfMatch,takeMatch,returnMatch]);
}
