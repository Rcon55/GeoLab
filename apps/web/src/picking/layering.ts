import type {CSSProperties} from 'react';
import {noLayers} from '../../../../src/geolab/log_picking.ts';
import type {Layers} from '../../../../src/geolab/log_picking.ts';
import {noReadings} from './readings.ts';
import type {Division} from './readings.ts';
import type {DepthMatch} from './matching.ts';
import {initialUnits} from './stratigraphy.ts';
import type {Strata,Unit} from './stratigraphy.ts';

/** One way to divide a log into beds. A log can have several. */
export type Layering=Division&{id:string;/** Belongs to the default name and is never given again. */number:number;
  /** Given by the user and shown as it is. Empty means the default name, which follows the language. */name:string;
  /** Log file whose depths the boundaries use. */logId:string};
export const patterns={dots:'Dots',dashdots:'Dots and dashes',lines:'Lines',dashes:'Short dashes',bricks:'Bricks',slanted:'Slanted bricks',marl:'Bricks with dashes',solid:'Plain',crosses:'Crosses',grid:'Grid'} as const;
export type Pattern=keyof typeof patterns;
export type Rock={id:string;/** Short code of a company. Absent when there is none. */code?:string;/** Empty for a rock of the initial list, which has a translated name. */name:string;color:string;pattern:Pattern};
export type Interpretation={layerings:readonly Layering[];rocks:readonly Rock[];/** Last number given to a default name. */last:number;/** One for a log file. */matches:readonly DepthMatch[];
  /** Horizons of the project from young to old. */units:readonly Unit[];/** Their tops, one object for a log file. */strata:readonly Strata[]};

const initialNames:Readonly<Record<string,string>>={sandstone:'Sandstone',siltstone:'Siltstone',mudstone:'Mudstone',clay:'Clay',limestone:'Limestone',dolomite:'Dolomite',marl:'Marl',coal:'Coal',anhydrite:'Anhydrite',salt:'Salt'};
const initial=(id:string,color:string,pattern:Pattern):Rock=>({id,name:'',color,pattern});
export const initialRocks:readonly Rock[]=[initial('sandstone','#f4d976','dots'),initial('siltstone','#dcc59a','dashdots'),initial('mudstone','#a9b3a2','lines'),initial('clay','#b9a58c','dashes'),
  initial('limestone','#9ccbe4','bricks'),initial('dolomite','#c3b3e3','slanted'),initial('marl','#b7dcc8','marl'),initial('coal','#3b3b40','solid'),initial('anhydrite','#f0b8c8','crosses'),initial('salt','#eef0c9','grid')];
export const noInterpretation:Interpretation={layerings:[],rocks:initialRocks,last:0,matches:[],units:initialUnits,strata:[]};
export const isInitialRock=(id:string)=>Object.hasOwn(initialNames,id);
type Translate=(key:string)=>string;
export const rockName=({id,name}:Pick<Rock,'id'|'name'>,t:Translate)=>name||t(initialNames[id]??'Rock');
/** The name with the code of the rock before it. */
export const rockLabel=(rock:Rock,t:Translate)=>[rock.code,rockName(rock,t)].filter(Boolean).join(' ');
export const layeringName=({name,number}:Pick<Layering,'name'|'number'>,t:Translate)=>name||t('Beds')+' '+number;
/** The rock list goes to the file when beds can use it or it was changed. */
export const keepsRocks=({layerings,rocks}:Interpretation)=>layerings.length>0||JSON.stringify(rocks)!==JSON.stringify(initialRocks);

const line=(d:string)=>`<path d='${d}'/>`,dot=(x:number,y:number)=>`<circle cx='${x}' cy='${y}' r='1' fill='INK' stroke='none'/>`;
const marks:Record<Pattern,[width:number,height:number,body:string]>={
  dots:[10,10,dot(2.5,2.5)+dot(7.5,7.5)],
  dashdots:[16,12,dot(3,3)+line('M8 3h6')+dot(11,9)+line('M0 9h6')],
  lines:[16,6,line('M0 3h16')],
  dashes:[14,10,line('M1 2.5h6M8 7.5h6')],
  bricks:[18,14,line('M0 .5h18M0 7.5h18M4.5 .5v7M13.5 7.5v7')],
  slanted:[18,14,line('M0 .5h18M0 7.5h18M6 .5l-3 7M15 7.5l-3 7')],
  marl:[18,18,line('M0 .5h18M0 9.5h18M4.5 .5v9M13.5 9.5v9M9 5h5M2 14h6')],
  solid:[8,8,''],
  crosses:[14,14,line('M1 3.5h5M3.5 1v5M8 10.5h5M10.5 8v5')],
  grid:[12,12,line('M0 .5h12M.5 0v12')],
};
/** A fill that differs in its marks and not only in color. Rocks keep their colors in both themes. */
export function rockStyle({color,pattern}:Pick<Rock,'color'|'pattern'>):CSSProperties{
  const [width,height,body]=marks[pattern],value=parseInt(color.slice(1),16),light=(value>>16)*.3+(value>>8&255)*.59+(value&255)*.11>110;
  const ink=light?'#26303a':'#f4f6f8';
  return {backgroundColor:color,backgroundImage:`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' stroke='${ink}' stroke-width='1' fill='none'>${body.replaceAll('INK',ink)}</svg>`)}")`};
}

/** Beds without rocks that are not in the list any more. Undo can bring back such a bed. */
export function withKnownRocks<T extends Layers>(layers:T,rocks:readonly Rock[]):T{
  const known=new Set(rocks.map(rock=>rock.id)),lost=layers.beds.some(({rock})=>rock!==null&&!known.has(rock));
  return lost?{...layers,beds:layers.beds.map(bed=>bed.rock!==null&&!known.has(bed.rock)?{...bed,rock:null}:bed)}:layers;
}
/** Gives beds another rock of the list. Null leaves them without a rock. */
export function moveRocks<T extends Pick<Layers,'beds'>>(layers:T,moves:ReadonlyMap<string,string|null>):T{
  const touched=(rock:string|null):rock is string=>rock!==null&&moves.has(rock);
  return layers.beds.some(({rock})=>touched(rock))?{...layers,beds:layers.beds.map(bed=>touched(bed.rock)?{...bed,rock:moves.get(bed.rock)!}:bed)}:layers;
}
export const usedRocks=(layerings:readonly Layering[])=>new Set(layerings.flatMap(({beds})=>beds.flatMap(({rock})=>rock??[])));

/** Former and undone states of one object. Dragging counts as one step. */
export type Steps<T=Division>={past:readonly T[];future:readonly T[]};
export const noSteps:Steps<never>={past:[],future:[]};
const maxSteps=100;
/** Steps of a kind of objects. `keep` takes the part of an object that they return. */
export const stepsOf=<T>(keep:(now:T)=>T)=>({
  add:({past}:Steps<T>,before:T):Steps<T>=>({past:[...past,keep(before)].slice(-maxSteps),future:[]}),
  back({past,future}:Steps<T>,now:T):{steps:Steps<T>;layers:T}|undefined{
    const layers=past.at(-1);
    return layers&&{layers,steps:{past:past.slice(0,-1),future:[...future,keep(now)]}};
  },
  forward({past,future}:Steps<T>,now:T):{steps:Steps<T>;layers:T}|undefined{
    const layers=future.at(-1);
    return layers&&{layers,steps:{past:[...past,keep(now)],future:future.slice(0,-1)}};
  },
});
export const {add:addStep,back:stepBack,forward:stepForward}=stepsOf<Division>(({boundaries,beds,readings})=>({boundaries,beds,readings}));
export const createLayering=(state:Interpretation,start:{id:string;logId:string;name?:string}&Partial<Division>):Interpretation=>
  ({...state,last:state.last+1,layerings:[...state.layerings,{name:'',...noLayers,readings:noReadings,...start,number:state.last+1}]});

/** Place of a dragged boundary. With `target` it merges when it is released. */
export type DragPlace={depth:number;target?:string};
/**
 * A boundary stays between its neighbours. Closer than `reach` to one of them it stands on it.
 * A snapped place that is not clear of the neighbours gives way to the place of the pointer.
 */
export function dragPlace({boundaries}:Layers,id:string,pointer:number,snap:(depth:number)=>number,reach:number,step:number):DragPlace{
  const at=boundaries.findIndex(item=>item.id===id),above=boundaries[at-1],below=boundaries[at+1];
  const near=[above&&{away:pointer-above.depth,item:above},below&&{away:below.depth-pointer,item:below}].filter(item=>item&&item.away<=reach).sort((a,b)=>a!.away-b!.away)[0];
  if(near)return {depth:near.item.depth,target:near.item.id};
  const clear=(depth:number)=>(!above||depth-above.depth>=step)&&(!below||below.depth-depth>=step);
  const snapped=roundDepth(snap(pointer));
  return {depth:clear(snapped)?snapped:roundDepth(pointer)};
}
/** Depth for a new boundary. Null when another one is closer than a depth step. */
export function newPlace({boundaries}:Layers,pointer:number,snap:(depth:number)=>number,step:number){
  const free=(depth:number)=>boundaries.every(item=>Math.abs(item.depth-depth)>=step);
  return [snap(pointer),pointer].map(roundDepth).find(free)??null;
}
/** A tenth of a millimetre is finer than any log and hides the noise of binary fractions. */
export const roundDepth=(depth:number)=>Number(depth.toFixed(4));
/** Mean distance between depths of a file. */
export const depthStep=(depths:ArrayLike<number>)=>depths.length>1?Math.abs(depths[depths.length-1]-depths[0])/(depths.length-1):.1;
/** Beds from one to another, in the order of depth. */
export function bedRange({beds}:Layers,from:string,to:string){
  const ends=[from,to].map(id=>beds.findIndex(bed=>bed.id===id)).sort((a,b)=>a-b);
  return ends[0]<0?[to]:beds.slice(ends[0],ends[1]+1).map(bed=>bed.id);
}
