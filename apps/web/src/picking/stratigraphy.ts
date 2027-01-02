import {checkTops,horizonAt,lineage} from '../../../../src/geolab/log_picking.ts';
import type {Bed,Layers,Parents,Top} from '../../../../src/geolab/log_picking.ts';

/** A horizon of the project. The list goes from young to old and is one for all wells. */
export type Unit={id:string;/** Short sign, such as T₃. */index:string;/** Empty for a unit of the initial list, which has a translated name. */name:string;color:string;note:string;/** Id of the unit that holds this one. Nested units follow it in the list. */parent?:string};
/** Tops of one log file, on its own depths. */
export type Strata={id:string;logId:string;tops:readonly Top[];/** Of the lowest unit. Null while nobody knows it. */base:number|null};

// Colors of the International Chronostratigraphic Chart (CGMW). Periods with several epochs have no units of their own here: the list began without nesting, and projects refer to it.
const chart:readonly [id:string,index:string,name:string,color:string][]=[
  ['quaternary','Q','Quaternary','#f9f97f'],['neogene','N','Neogene','#ffe619'],['paleogene','Pg','Paleogene','#fd9a52'],
  ['upper-cretaceous','K₂','Upper Cretaceous','#a6d84a'],['lower-cretaceous','K₁','Lower Cretaceous','#8ccd57'],
  ['upper-jurassic','J₃','Upper Jurassic','#b3e3ee'],['middle-jurassic','J₂','Middle Jurassic','#80cfd8'],['lower-jurassic','J₁','Lower Jurassic','#42aed0'],
  ['upper-triassic','T₃','Upper Triassic','#bd8cc3'],['middle-triassic','T₂','Middle Triassic','#b168b1'],['lower-triassic','T₁','Lower Triassic','#983999'],
  ['lopingian','P₃','Upper Permian (Lopingian)','#fba794'],['guadalupian','P₂','Middle Permian (Guadalupian)','#fb745c'],['cisuralian','P₁','Lower Permian (Cisuralian)','#ef5845'],
  ['pennsylvanian','C₂','Upper Carboniferous (Pennsylvanian)','#99c2b5'],['mississippian','C₁','Lower Carboniferous (Mississippian)','#678f66'],
  ['upper-devonian','D₃','Upper Devonian','#f1e19d'],['middle-devonian','D₂','Middle Devonian','#f1c868'],['lower-devonian','D₁','Lower Devonian','#e5ac4d'],
  ['silurian','S','Silurian','#b3e1b6'],['upper-ordovician','O₃','Upper Ordovician','#7fca93'],['middle-ordovician','O₂','Middle Ordovician','#4db47e'],['lower-ordovician','O₁','Lower Ordovician','#1a9d6f'],
  ['cambrian','Є','Cambrian','#7fa056'],['proterozoic','PR','Proterozoic','#f73563'],['archean','AR','Archean','#f0047f'],
];
const initialNames=new Map(chart.map(([id,,name])=>[id,name]));
export const initialUnits:readonly Unit[]=chart.map(([id,index,,color])=>({id,index,name:'',color,note:''}));
export const isInitialUnit=(id:string)=>initialNames.has(id);
type Translate=(key:string)=>string;
export const unitName=({id,name}:Pick<Unit,'id'|'name'>,t:Translate)=>name||t(initialNames.get(id)??'Horizon');
export const unitLabel=(unit:Unit,t:Translate)=>[unit.index,unitName(unit,t)].filter(Boolean).join(' ');

/** Unit by the units inside it. */
export const parentsOf=(units:readonly Unit[]):Parents=>new Map(units.flatMap(({id,parent})=>parent?[[id,parent] as const]:[]));
/** Puts every nested unit after its parent and keeps the order of neighbours. A unit whose parent is not here leaves it. */
export function arrangeUnits(units:readonly Unit[]):readonly Unit[]{
  const known=new Set(units.map(({id})=>id)),held=new Map<string|undefined,Unit[]>();
  for(const unit of units){
    const parent=unit.parent&&known.has(unit.parent)?unit.parent:undefined,{parent:_,...own}=unit;
    held.set(parent,[...held.get(parent)??[],parent?unit:own]);
  }
  const inside=(parent?:string):Unit[]=>(held.get(parent)??[]).flatMap(unit=>[unit,...inside(unit.id)]);
  const arranged=inside();
  if(arranged.length!==units.length)throw new Error('Units hold each other in a circle.');
  return arranged;
}
/** Units with how many others hold each of them. */
export function levelsOf(units:readonly Unit[]):ReadonlyMap<string,number>{
  const parents=parentsOf(units);
  return new Map(units.map(({id})=>[id,lineage(id,parents).length-1]));
}
export const nestUnit=(units:readonly Unit[],id:string,parent:string)=>arrangeUnits(units.map(unit=>{if(unit.id!==id)return unit;const {parent:_,...own}=unit;return parent?{...own,parent}:own;}));
const beside=(units:readonly Unit[],unit:Unit)=>units.filter(({parent})=>parent===unit.parent);
/** The neighbour with the same parent, younger for -1 and older for 1. */
export function neighbourOf(units:readonly Unit[],id:string,by:-1|1){
  const unit=units.find(item=>item.id===id)!,items=beside(units,unit);
  return items[items.indexOf(unit)+by];
}
/** A unit passes its neighbour together with everything inside both. */
export function swapUnits(units:readonly Unit[],id:string,by:-1|1){
  const unit=units.find(item=>item.id===id)!,other=neighbourOf(units,id,by);
  return other?arrangeUnits(units.map(item=>item===unit?other:item===other?unit:item)):units;
}
/** What the unit held goes to the parent of that unit. */
export function dropUnit(units:readonly Unit[],id:string){
  const gone=units.find(item=>item.id===id);
  return arrangeUnits(units.flatMap(unit=>{if(unit===gone)return [];if(unit.parent!==id)return [unit];const {parent:_,...own}=unit;return [gone?.parent?{...own,parent:gone.parent}:own];}));
}

export const emptyStrata=(id:string,logId:string):Strata=>({id,logId,tops:[],base:null});
export const keepsStrata=({tops,base}:Strata)=>tops.length>0||base!==null;
/** The list goes to the file when tops use it or it was changed. */
export const keepsUnits=(units:readonly Unit[],strata:readonly Strata[])=>strata.some(keepsStrata)||JSON.stringify(units)!==JSON.stringify(initialUnits);

/** Puts the top of a unit, or moves the one that it has. */
export function putTop(strata:Strata,unit:string,depth:number):Strata{
  const now=strata.tops.find(item=>item.unit===unit);
  if(now?.depth===depth)return strata;
  const tops=now?strata.tops.map(item=>item===now?{...item,depth}:item):[...strata.tops,{unit,depth,sure:true}];
  checkTops(tops,strata.base);
  return {...strata,tops};
}
export function dropTop(strata:Strata,unit:string):Strata{
  const tops=strata.tops.filter(item=>item.unit!==unit);
  // A base without any top belongs to nothing.
  return tops.length===strata.tops.length?strata:{...strata,tops,base:tops.length?strata.base:null};
}
export const setSure=(strata:Strata,unit:string,sure:boolean):Strata=>strata.tops.some(item=>item.unit===unit&&item.sure!==sure)?{...strata,tops:strata.tops.map(item=>item.unit===unit?{...item,sure}:item)}:strata;
export function setBase(strata:Strata,base:number|null):Strata{
  if(strata.base===base)return strata;
  checkTops(strata.tops,base);
  return {...strata,base};
}
/** Tops without units that are not in the list any more. Undo can bring back such a top. */
export function withKnownUnits(strata:Strata,units:readonly Unit[]):Strata{
  const known=new Set(units.map(({id})=>id));
  return strata.tops.filter(({unit})=>!known.has(unit)).reduce((left,{unit})=>dropTop(left,unit),strata);
}

/** Gives tops to other units of the list. Null removes them. A well with both units keeps its strata, so the caller asks first. */
export function moveTops(strata:Strata,moves:ReadonlyMap<string,string|null>):Strata{
  if(!strata.tops.some(({unit})=>moves.has(unit)))return strata;
  const tops=strata.tops.flatMap(top=>{const unit=moves.get(top.unit);return unit===undefined?[top]:unit===null?[]:[{...top,unit}];});
  checkTops(tops,strata.base);
  return {...strata,tops,base:tops.length?strata.base:null};
}

const boundaryReach=1;
/** Depth of a top near the pointer: a bed boundary within a metre, otherwise the steep place of the curve. Null when other tops stand in every such place. */
export function topPlace({boundaries}:Layers,{tops,base}:Strata,unit:string,pointer:number,snap:(depth:number)=>number):number|null{
  const near=boundaries.map(({depth})=>({depth,away:Math.abs(depth-pointer)})).filter(({away})=>away<=boundaryReach).sort((a,b)=>a.away-b.away)[0];
  const free=(depth:number)=>(base===null||depth<base)&&tops.every(item=>item.unit===unit||item.depth!==depth);
  return [near?near.depth:snap(pointer),pointer].map(depth=>Number(depth.toFixed(4))).find(free)??null;
}

/** Units that a bed reaches, from its top down. Null stands for the part above the first top or below the base. */
export function unitsOfBed({boundaries}:Layers,index:number,{tops,base}:Strata):(string|null)[]{
  const top=boundaries[index].depth,end=boundaries[index+1].depth;
  const inside=[...tops.map(({depth})=>depth),...base===null?[]:[base]].filter(depth=>depth>top&&depth<end).sort((a,b)=>a-b);
  return [top,...inside].map(depth=>horizonAt(tops,depth,base));
}
/** Text for tables. A bed that a top cuts names both units. */
export const bedHorizon=(layers:Layers&{beds:readonly Bed[]},index:number,strata:Strata,units:readonly Unit[],t:Translate)=>{
  const found=unitsOfBed(layers,index,strata);
  return found.every(id=>id===null)?'':found.map(id=>{const unit=units.find(item=>item.id===id);return unit?unitLabel(unit,t):'—';}).join(' / ');
};
/** Horizons that the table of a well shows: everything between the youngest and the oldest marked one, with what holds them. */
export function shownUnits(units:readonly Unit[],{tops}:Strata,also:string){
  const parents=parentsOf(units),named=new Set([...tops.map(({unit})=>unit),also].flatMap(id=>lineage(id,parents))),places=units.flatMap(({id},index)=>named.has(id)?[index]:[]);
  return places.length?units.slice(Math.min(...places),Math.max(...places)+1):[];
}
