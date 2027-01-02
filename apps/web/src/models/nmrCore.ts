import {baseQuantity} from '../../../../src/geolab/units/dictionary.ts';
import {unitFactor} from '../explorerData.ts';
import type {NmrFit} from '../adapters/compute/nmrPermeability.ts';
import {coreFields,corePoints} from '../logs/coreOverlay.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';
import type {AnalysisSource} from '../subsets.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {cellText,makeTable} from './logTable.ts';
import type {Translate} from './logTable.ts';
import type {PlotLine} from './modelTables.ts';

const MD=unitFactor('absolute_permeability_m2','mD')!;
/** What the user sets to fit the coefficient. The window, m, is kept as it was typed. */
export type CoreFitSettings={field:string;window:string};
export const defaultWindow='0.5';
/** Where the coefficient in use came from, and what stood there before. It holds only while the numbers stay the same. */
export type FittedCoefficient={before:string;value:string;m:string;n:string;/** Name of the core at that time. */core:string;pairs:number};

export const corePermeabilities=(source:AnalysisSource|undefined)=>source&&coreFields(source)?.values.flatMap(field=>{
  const factor=baseQuantity(field.quantity)==='absolute_permeability_m2'?unitFactor('absolute_permeability_m2',field.unit??''):undefined;
  return factor===undefined?[]:[{...field,factor}];
})||[];

/** A sample at its own depth and at the depth of the log file that it belongs to. Permeability in m². */
export type NmrSample={ref:string;depth:number;logDepth:number;core:number};
export type NmrCore={source:string;field:string;samples:NmrSample[];/** Rows without one depth and one value. */unread:number};
export function readNmrCore(source:AnalysisSource|undefined,link:CoreLink|undefined,fit:CoreFitSettings|undefined,/** Depth of the log file by the depth of core. */place:(depth:number)=>number=depth=>depth):NmrCore|undefined{
  const field=link&&fit&&corePermeabilities(source).find(item=>item.ref===fit.field);
  if(!field)return undefined;
  const {points,missing,repeated}=corePoints(source!,link,field.ref);
  return {source:source!.id,field:field.ref,samples:points.map(({ref,depth,value})=>({ref,depth,logDepth:place(depth),core:value*field.factor})),unread:missing+repeated};
}

export type NmrPair=NmrSample&{/** Logarithmic mean in the window, m². */calculated:number;/** Depths in the window. */count:number};
/** The fit goes with the result, so charts of an opened project need no Python. */
export type StoredFit=Omit<NmrFit,'pairs'>&Pick<NmrCore,'source'|'field'|'unread'>&{pairs:NmrPair[]};
export const keepFit=({pairs,...fit}:NmrFit,{samples,...core}:NmrCore):StoredFit=>({...fit,...core,pairs:pairs.map(({sample,calculated,depths})=>({...samples[sample],calculated,count:depths}))});
/** The number that «Apply» writes. More digits would promise more than core can give. */
export const fittedText=(value:number)=>String(Number(value.toPrecision(3)));

const names=['Core depth [m]','Log depth [m]','Core permeability [mD]','Calculated permeability [mD]','Calculated divided by core','Depths in the window'] as const;
export const nmrCoreFields=names;
/** Rows are those of the core, so a point is selected together with its sample. */
export function nmrCoreTable(model:string,name:string,{pairs}:StoredFit,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  let low=Infinity,high=0;
  for(const {core,calculated} of pairs){low=Math.min(low,core,calculated);high=Math.max(high,core,calculated);}
  return {table:makeTable(modelSourceId(model,'core'),name,names,names.map((_,index)=>index),pairs.map(({depth,logDepth,core,calculated,count})=>[depth,logDepth,core/MD,calculated/MD,calculated/core,count].map(cellText)),pairs.map(pair=>pair.ref),pairs.map((_,index)=>String(index+1)),t),
    lines:pairs.length?[{id:'equal',name:t('Exact match'),color:'#6b7280',dash:[],x:2,y:3,points:[[low/MD,low/MD],[high/MD,high/MD]]}]:[]};
}
