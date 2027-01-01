import {checkTops,horizonAt} from '../../../../src/geolab/log_picking.ts';
import type {Bed,Layers,Top} from '../../../../src/geolab/log_picking.ts';

/** A horizon of the project. The list goes from young to old and is one for all wells. */
export type Unit={id:string;/** Short sign, such as T₃. */index:string;/** Empty for a unit of the initial list, which has a translated name. */name:string;color:string;note:string};
/** Tops of one log file, on its own depths. */
export type Strata={id:string;logId:string;tops:readonly Top[];/** Of the lowest unit. Null while nobody knows it. */base:number|null};

// Colors of the International Chronostratigraphic Chart (CGMW). Permian, Carboniferous and the like have no units of their own here, because ranks are not nested.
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
/** Horizons that the table of a well shows: everything between the youngest and the oldest marked one. */
export function shownUnits(units:readonly Unit[],{tops}:Strata,also:string){
  const places=units.flatMap(({id},index)=>id===also||tops.some(({unit})=>unit===id)?[index]:[]);
  return places.length?units.slice(Math.min(...places),Math.max(...places)+1):[];
}
