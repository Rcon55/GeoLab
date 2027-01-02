import {useEffect,useRef,useSyncExternalStore} from 'react';
import {calculatePermeabilityCurve} from '../adapters/compute/corePermeability';
import {calculateLogPorosity} from '../adapters/compute/logPorosity';
import type {ModelOutcome} from '../adapters/compute/pythonModel';
import {calculateNmrPermeability} from '../adapters/compute/nmrPermeability';
import {calculateShaleVolume} from '../adapters/compute/shaleVolume';
import {calculateWaterSaturation} from '../adapters/compute/waterSaturation';
import {useSession} from '../workspace/dataSession';
import {useCalculation} from './ModelFrame';
import {keepNmr} from './nmrModel';
import {keepPorosity} from './porosityModel';
import {keepPermeabilityLog} from './permeabilityLogModel';
import {keepSaturation} from './saturationModel';
import {keepShale} from './shaleModel';
import {calculateJointLogModel} from '../adapters/compute/jointLogModel';
import {keepJoint} from './jointModel';
import {useModelContext} from './useModels';
import type {LogModelState,StoredResult} from './useModels';

/** Models whose page is on screen. A page shows its own calculation, so nothing else starts it. */
const pages=new Map<string,number>(),/** Models that the page of a chain on screen calculates. */chained=new Map<string,number>(),listeners=new Set<()=>void>();
const count=(id:string,change:number,where=pages)=>{const next=(where.get(id)??0)+change;if(next)where.set(id,next);else where.delete(id);listeners.forEach(listen=>listen());};
const subscribe=(listen:()=>void)=>{listeners.add(listen);return ()=>{listeners.delete(listen);};};

const kept=<Result,>(reply:ModelOutcome<Result>,keep:(result:Result)=>StoredResult):ModelOutcome<StoredResult>=>reply.status==='success'?{status:'success',result:keep(reply.result)}:reply;
async function calculate(state:LogModelState,signal:AbortSignal):Promise<ModelOutcome<StoredResult>>{
  const source=state.source!.id,{beds}=state.source!;
  /** The beds go with the result, because readings can change after it. */
  const held=<Stored extends {input:object}>(stored:Stored):Stored=>beds?{...stored,input:{...stored.input,beds}}:stored;
  if(state.kind==='shale')return kept(await calculateShaleVolume(state.prepared.input!,signal),result=>held(keepShale(state.prepared,result,source,state.settings.curve)));
  if(state.kind==='saturation')return kept(await calculateWaterSaturation(state.prepared.input!,signal),result=>held(keepSaturation(state.prepared,result,source,state.settings)));
  if(state.kind==='permeabilityLog')return kept(await calculatePermeabilityCurve(state.prepared.input!,signal),result=>keepPermeabilityLog(state.prepared,result,source,state.settings));
  if(state.kind==='nmrPermeability')return kept(await calculateNmrPermeability(state.prepared.input!,signal),result=>keepNmr(state.prepared,result,state.source!,state.settings));
  if(state.kind==='joint')return kept(await calculateJointLogModel(state.prepared.input!,signal),result=>keepJoint(state.prepared,result,source,state.settings));
  return kept(await calculateLogPorosity(state.prepared.input!,signal),result=>held(keepPorosity(state.prepared,result,source,state.settings)));
}
function useRun(id:string,state:LogModelState|undefined,wanted:boolean){
  const session=useSession(),fingerprint=state?.prepared.fingerprint??'';
  return useCalculation<StoredResult>({visible:wanted,fingerprint,current:!!fingerprint&&state?.stored?.fingerprint===fingerprint,
    run:signal=>calculate(state!,signal),keep:result=>session.saveResult(id,result)});
}
/** The calculation of the page that shows this model. */
export function usePageCalculation(id:string,visible:boolean){
  useEffect(()=>{if(!visible)return;count(id,1);return ()=>count(id,-1);},[id,visible]);
  return useRun(id,useModelContext().logModelOf(id),visible);
}
/** A model on the page of its chain. Its own page calculates it when both are on screen. */
export function useStepCalculation(id:string,visible:boolean){
  const shown=useSyncExternalStore(subscribe,()=>pages.has(id));
  useEffect(()=>{if(!visible)return;count(id,1,chained);return ()=>count(id,-1,chained);},[id,visible]);
  return useRun(id,useModelContext().logModelOf(id),visible&&!shown);
}
/** Follows a changed input model while the page of this one is closed. An opened project starts nothing on its own. */
function Follower({id}:{id:string}){
  const state=useModelContext().logModelOf(id),shown=useSyncExternalStore(subscribe,()=>pages.has(id)||chained.has(id));
  const opened=useRef(state?.prepared.fingerprint);
  useRun(id,state,!shown&&!!state?.outdated&&state.prepared.fingerprint!==opened.current);
  return null;
}
export function LogModelFollowers(){
  const {logModelOf}=useModelContext();
  return <>{useSession().charts.items.filter(chart=>logModelOf(chart.id)).map(chart=><Follower key={chart.id} id={chart.id}/>)}</>;
}
