import {curveUnit,suggestCurve} from '../dictionary/set.ts';
import type {DictionarySet,Suggestion} from '../dictionary/set.ts';
import {suggestLogQuantity} from '../../../../src/geolab/well_logs.ts';
import {dictionary} from '../../../../src/geolab/units/dictionary.ts';
import type {LogCurve,LogSet} from '../../../../src/geolab/well_logs.ts';
import type {BedRows} from '../models/bedInput.ts';
import type {ImageParts} from './imageModel.ts';
import type {LogSpectrum} from '../../../../src/geolab/log_spectra.ts';

/** Quantities confirmed by the person, by curve position. Other curves keep only the unit of the file. */
export type LogQuantities=Readonly<Record<number,string>>;
export type LogSource={id:string;name:string;fileName:string;checksum:string;logs:LogSet;quantities:LogQuantities;
  /** Built by the person from columns of this file. */
  spectra:readonly SourceSpectrum[];
  /** Borehole images of this well. Their files stay on disk. */
  images:readonly ImageSource[];
  /** Rows are beds and not depths: readings of one division. Only models read such a source. */beds?:BedRows;/** Name of the chain of models that made these curves. */chain?:string};
export type ImageSource={id:string;name:string;fileName:string;parts:ImageParts};
export type SourceSpectrum=LogSpectrum&{id:string};
export type CurveSummary={curve:LogCurve;count:number;from:number;to:number;min:number;max:number};

/** Counts samples and finds the interval that holds them. An empty curve has a zero count. */
export function summarizeCurve(curve:LogCurve,depths:Float64Array):CurveSummary{
  let count=0,first=-1,last=-1,min=Infinity,max=-Infinity;
  for(let index=0;index<curve.values.length;index++){
    const value=curve.values[index];
    if(Number.isNaN(value))continue;
    if(first<0)first=index;
    last=index;count++;
    if(value<min)min=value;
    if(value>max)max=value;
  }
  const ends=count?[depths[first],depths[last]]:[NaN,NaN];
  return {curve,count,from:Math.min(...ends),to:Math.max(...ends),min:count?min:NaN,max:count?max:NaN};
}

export const curveSuggestions=(logs:LogSet,set?:DictionarySet):Record<number,Suggestion>=>Object.fromEntries(logs.curves.flatMap(({position,name,unit})=>{
  const suggestion=suggestCurve(set,name,unit);
  return suggestion?[[position,suggestion]]:[];
}));
export const suggestedQuantities=(logs:LogSet,set?:DictionarySet):Record<number,string>=>Object.fromEntries(Object.entries(curveSuggestions(logs,set)).flatMap(([position,{quantity}])=>quantity?[[position,quantity]]:[]));
/** Quantities that can be declared for a unit. Empty when the unit is not known. */
export const quantitiesFor=(unit:string,known:readonly string[]=Object.keys(dictionary),set?:DictionarySet)=>known.filter(quantity=>curveUnit(set,quantity,unit)!==undefined);

/** Boundaries as typed. One number less than usual leaves the first bin open below. */
export function readEdges(text:string,bins:number):(number|null)[]|null{
  const edges=text.split(/[\s;]+/).filter(Boolean).map(item=>Number(item.replace(',','.')));
  if(!edges.length)return null;
  return edges.length===bins?[null,...edges]:edges;
}

/** A well known only by its image. It has a depth range and no curves. */
export function imageWell(image:ImageSource):Omit<LogSource,'id'|'name'>{
  const {manifest,depths:[depths]}=image.parts;
  return {fileName:image.fileName,checksum:manifest.source.sha256??'',quantities:{},spectra:[],images:[image],
    logs:{version:'',well:manifest.well,depthName:'',depthUnit:'m',depthKind:'unknown',direction:'down',curves:[],depthsM:Float64Array.of(depths[0],depths[depths.length-1])}};
}

/** Several files of one well stay distinguishable. */
export function uniqueName(name:string,used:Iterable<string>){
  const names=new Set(used);
  let result=name;
  for(let suffix=2;names.has(result);suffix++)result=name+' ('+suffix+')';
  return result;
}
