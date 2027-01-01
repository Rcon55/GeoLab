import {agreement,coreRun,coreRuns,matchedDepth,sourceDepth} from '../../../../src/geolab/log_picking.ts';
import type {Agreement,Tie} from '../../../../src/geolab/log_picking.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';

/** A curve of a file or of a model, by its position. */
export type CurveRef={logId:string;position:number};
/** Curves that keep their places to each other, as curves of one tool do. They share ties. */
export type MatchSet={id:string;curves:readonly CurveRef[];ties:readonly Tie[]};
/** A recovered interval starts at its first sample and has one shift, m, positive down. */
export type CoreRun={id:string;from:number;shift:number};
export type CoreMatch=CoreLink&{runs:readonly CoreRun[]};
/** How curves and core of one well stand against the depths of its log file. */
export type DepthMatch={id:string;/** File whose depths are the scale. */logId:string;/** Switched off, it is kept and not applied. */on:boolean;reference:CurveRef|null;
  /** A curve without a set stands alone at the depths of its file. */sets:readonly MatchSet[];cores:readonly CoreMatch[]};
export const emptyMatch=(id:string,logId:string):DepthMatch=>({id,logId,on:true,reference:null,sets:[],cores:[]});
/** Longer breaks between samples divide core, m. A start that a person can correct. */
export const coreGap=5;
const noTies:readonly Tie[]=[];

export const sameCurve=(a:CurveRef|null|undefined,b:CurveRef|null|undefined)=>!!a&&!!b&&a.logId===b.logId&&a.position===b.position;
const plain=({logId,position}:CurveRef):CurveRef=>({logId,position});
export const curveKey=({logId,position}:CurveRef)=>position+':'+logId;
const has=(set:MatchSet,curve:CurveRef)=>set.curves.some(item=>sameCurve(item,curve));
/** The set of a curve. A curve that was never touched is a set of its own. */
export const setOf=(match:DepthMatch|undefined,curve:CurveRef):MatchSet=>match?.sets.find(set=>has(set,curve))??{id:'',curves:[plain(curve)],ties:noTies};
/** A set that says nothing is not kept. */
const tidy=(sets:readonly MatchSet[])=>sets.filter(set=>set.curves.length>1||set.curves.length===1&&set.ties.length>0);
export const isReference=(match:DepthMatch|undefined,set:MatchSet)=>!!match?.reference&&has(set,match.reference);

export function changeTies(match:DepthMatch,curve:CurveRef,change:(ties:readonly Tie[])=>readonly Tie[],id:string):DepthMatch{
  const set=setOf(match,curve),next={...set,id:set.id||id,ties:change(set.ties)};
  return {...match,sets:tidy(set.id?match.sets.map(item=>item===set?next:item):[...match.sets,next])};
}
/** Curves whose own ties would be replaced. */
export const losesTies=(match:DepthMatch|undefined,target:CurveRef,added:readonly CurveRef[])=>added.filter(curve=>!has(setOf(match,target),curve)&&moves(setOf(match,curve).ties));
/** Added curves leave their sets and take the ties of the chosen one. The reference stays where it is. */
export function linkCurves(match:DepthMatch,target:CurveRef,added:readonly CurveRef[],id:string):DepthMatch{
  const set=setOf(match,target),fresh=added.filter((curve,index)=>!has(set,curve)&&!isReference(match,setOf(match,curve))&&added.findIndex(item=>sameCurve(item,curve))===index).map(plain);
  if(!fresh.length)return match;
  const joined={...set,id:set.id||id,curves:[...set.curves,...fresh]};
  const left=match.sets.filter(item=>item!==set).map(item=>({...item,curves:item.curves.filter(curve=>!fresh.some(one=>sameCurve(one,curve)))}));
  return {...match,sets:tidy([...left,joined])};
}
/** The curve stays where it is, with ties of its own. */
export function unlinkCurve(match:DepthMatch,curve:CurveRef,id:string):DepthMatch{
  const set=setOf(match,curve);
  if(set.curves.length<2)return match;
  return {...match,sets:tidy([...match.sets.map(item=>item===set?{...set,curves:set.curves.filter(one=>!sameCurve(one,curve))}:item),{id,curves:[plain(curve)],ties:set.ties.map((tie,index)=>({...tie,id:id+'-'+(index+1)}))}])};
}

/** Any sample stands at another depth than in the file. */
export const moves=(ties:readonly Tie[])=>ties.some(tie=>tie.depth!==tie.source);
/** Ties that act now. */
export const tiesOf=(match:DepthMatch|undefined,curve:CurveRef):readonly Tie[]=>match?.on?setOf(match,curve).ties:noTies;
/** Smallest and largest shift of a curve. Shifts between ties lie between those of the ties. */
export function shiftRange(shifts:readonly number[]){
  return shifts.length?{least:Math.min(...shifts),most:Math.max(...shifts)}:undefined;
}
export const tieShift=(tie:Tie)=>tie.depth-tie.source;

// Ties never change in place, so depths of one file are moved once for all the curves of a set.
const moved=new WeakMap<Float64Array,WeakMap<readonly Tie[],Float64Array>>();
/** Depths of a file after matching. Values are not calculated again for other depths. */
export function matchedDepths(depths:Float64Array,ties:readonly Tie[]){
  if(!moves(ties))return depths;
  let kept=moved.get(depths);
  if(!kept)moved.set(depths,kept=new WeakMap());
  let found=kept.get(ties);
  if(!found)kept.set(ties,found=depths.map(depth=>matchedDepth(ties,depth)));
  return found;
}
/** The part of a match that lies within a bed: depths of the file at its boundaries and every tie between them. Empty where nothing is moved. */
export function matchWithin(ties:readonly Tie[],top:number,base:number):number[]{
  const inside=ties.filter(tie=>tie.depth>top&&tie.depth<base).flatMap(({source,depth})=>[source,depth]),from=sourceDepth(ties,top),to=sourceDepth(ties,base);
  return from===top&&to===base&&inside.every((value,index)=>index%2===0||value===inside[index-1])?[]:[from,...inside,to];
}

const sameCore=(a:CoreLink,b:CoreLink)=>a.sourceId===b.sourceId&&a.wellField===b.wellField&&a.well===b.well;
export const startRuns=(depths:readonly number[]):CoreRun[]=>coreRuns(depths,coreGap).map((from,index)=>({id:'run-'+(index+1),from,shift:0}));
export const runsOf=(match:DepthMatch|undefined,link:CoreLink)=>match?.cores.find(core=>sameCore(core,link))?.runs;
export const runAt=(runs:readonly CoreRun[],depth:number):CoreRun|undefined=>runs[coreRun(runs.map(run=>run.from),depth)];
export function changeRuns(match:DepthMatch,{sourceId,wellField,well}:CoreLink,runs:readonly CoreRun[]):DepthMatch{
  const link={sourceId,wellField,well},others=match.cores.filter(core=>!sameCore(core,link));
  return {...match,cores:[...others,{...link,runs}]};
}
/** Shift of a sample. Zero while the match is off. */
export const coreShift=(match:DepthMatch|undefined,link:CoreLink,depth:number)=>match?.on?runAt(runsOf(match,link)??[],depth)?.shift??0:0;
/** The lower part starts at its first sample and keeps the shift. Undefined when one of the parts would be empty. */
export function splitRun(runs:readonly CoreRun[],depths:readonly number[],at:number,id:string):CoreRun[]|undefined{
  const run=runAt(runs,at),own=depths.filter(depth=>runAt(runs,depth)===run),below=own.filter(depth=>depth>at);
  if(!run||!below.length||below.length===own.length)return undefined;
  const index=runs.indexOf(run);
  return [...runs.slice(0,index+1),{id,from:Math.min(...below),shift:run.shift},...runs.slice(index+1)];
}
/** An interval joins the one above it and takes its shift. */
export const joinRun=(runs:readonly CoreRun[],id:string)=>runs.filter((run,index)=>!index||run.id!==id);

export type Compared={depths:Float64Array;values:Float64Array;/** Values over decades are compared by their logarithms. */log:boolean};
export const comparable=({values,log}:Pick<Compared,'values'|'log'>)=>log?values.map(value=>value>0?Math.log10(value):NaN):values;
/** Similarity with the reference in an interval. */
export function similarity(reference:Compared,places:Float64Array,values:Float64Array,interval:{from:number;to:number},reach:number):Agreement{
  const kept=[...places.keys()].filter(index=>places[index]>=interval.from&&places[index]<=interval.to);
  return agreement(reference.depths,reference.values,kept.map(index=>places[index]),kept.map(index=>values[index]),reach);
}
/** A match that says nothing is not an object yet. */
export const keepsMatch=({reference,sets,cores}:DepthMatch)=>!!reference||sets.length>0||cores.length>0;
/** Something of the well stands at other depths than in the files. */
export const movesAnything=(match:DepthMatch|undefined)=>!!match&&(match.sets.some(set=>moves(set.ties))||match.cores.some(core=>core.runs.some(run=>run.shift!==0)));
