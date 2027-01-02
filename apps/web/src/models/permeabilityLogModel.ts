import {baseQuantity} from '../../../../src/geolab/units/dictionary.ts';
import {localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {CurveInput,CurveResult,PermeabilityClass,PermeabilityEquation} from '../adapters/compute/corePermeability.ts';
import {unitFactor} from '../explorerData.ts';
import {coreFields} from '../logs/coreOverlay.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';
import type {LogSource} from '../logs/logSource.ts';
import type {Interval,Track} from '../logs/trackModel.ts';
import type {AnalysisSource} from '../subsets.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import {readInterval,shorten} from './logInput.ts';
import {cellText,makeTable,placeValues} from './logTable.ts';
import type {Translate} from './logTable.ts';
import {inputModel,modelCurve} from './porosityModel.ts';
import type {ModelSupply,PreparedPorosity} from './porosityModel.ts';
import {inputCurve} from './saturationModel.ts';

const MD=unitFactor('absolute_permeability_m2','mD')!;
/** A class is named by its limits in metres, so moved limits never turn it into another rock. */
export type ClassLimits={from:number|null;to:number|null};
/** Everything the user sets on the page. Depths are kept as they were typed. */
export type PermeabilityLogSettings={
  /** `model:<id>` of a permeability model for core. Empty means not chosen. */core:string;class:ClassLimits|null;
  /** `curve:<position>` or `model:<id>`. Empty means not chosen. */porosity:string;/** Which porosity of a model to take. */pores:'effective'|'total';
  from:string;to:string;/** The user has checked that the interval is rock of this class. */confirmed:boolean;
  /** Core of the well for the depth plot. Chosen only by the person. */well?:CoreLink;
};
export const defaultPermeabilityLog:PermeabilityLogSettings={core:'',class:null,porosity:'',pores:'effective',from:'',to:'',confirmed:false};
/** Only what is clear is filled: a single model for core and a single porosity model of this file. The class is always chosen by the person. */
export const suggestPermeabilityLog=(cores:readonly string[],porosities:readonly string[]):PermeabilityLogSettings=>({...defaultPermeabilityLog,core:cores.length===1?'model:'+cores[0]:'',porosity:porosities.length===1?'model:'+porosities[0]:''});

/** The classes of a complete and current model for core, or the reason why there are none. */
export type ClassSupply=(model:string)=>{equation:PermeabilityEquation;classes:readonly PermeabilityClass[]}|{problem:string};
export const findClass=(classes:readonly PermeabilityClass[],wanted:ClassLimits|null)=>wanted?classes.findIndex(({from,to,mean})=>mean!==null&&from===wanted.from&&to===wanted.to):-1;

export type PreparedPermeabilityLog=Omit<PreparedPorosity,'input'>&{input?:CurveInput;/** Number of the class from zero. */number?:number};
export function preparePermeabilityLog(source:LogSource|undefined,settings:PermeabilityLogSettings,supply:ModelSupply,classesOf:ClassSupply):PreparedPermeabilityLog{
  const none={start:0,count:0},core=inputModel(settings.core);
  if(!source)return {...none,problem:'The data of the model are not loaded.'};
  const given=core===undefined?{problem:'Choose the permeability model for core.'}:classesOf(core),pores=inputCurve(source,settings.porosity,settings.pores,supply);
  const rows:PreparedPermeabilityLog='problem' in pores?none:readInterval(source.logs.depthsM,[pores.values],settings.from,settings.to);
  if('problem' in given)return {...rows,problem:given.problem};
  const number=findClass(given.classes,settings.class);
  if(number<0)return {...rows,problem:settings.class?'The core model has no such class any more. Choose the class again.':'Choose the class of the rock.'};
  if('problem' in pores)return {...rows,problem:pores.problem};
  if(rows.problem)return rows;
  const {start,count}=rows,porosity=Array.from(pores.values.subarray(start,start+count),value=>Number.isNaN(value)?null:value),{mean,porosity:range}=given.classes[number],{equation}=given;
  if(!porosity.some(value=>value!==null))return {...rows,problem:'There are no readings in the interval.'};
  if(!settings.confirmed)return {...rows,problem:'Confirm that the interval is rock of this class. The calculation starts after that.'};
  return {...rows,number,input:{equation,mean:mean!,classPorosity:range!,porosity},
    fingerprint:hash(JSON.stringify(['permeability-log',source.id,source.checksum,equation,settings.class,mean,range,pores.fingerprint,start,count]))};
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type PermeabilityLogStored={fingerprint:string;result:CurveResult;input:{source:string;start:number;interval:Interval;
  /** Settings that named the sources. */core:string;porosity:string;pores:'effective'|'total';number:number;class:ClassLimits;mean:number;classPorosity:[number,number];porosityValues:(number|null)[]}};
export const keepPermeabilityLog=({fingerprint,input,start,interval,number}:PreparedPermeabilityLog,result:CurveResult,source:string,{core,porosity,pores,class:limits}:PermeabilityLogSettings):PermeabilityLogStored=>({fingerprint:fingerprint!,
  input:{source,start,interval:interval!,core,porosity,pores,number:number!,class:limits!,mean:input!.mean,classPorosity:input!.classPorosity,porosityValues:shorten(input!.porosity)},
  result:{...result,permeability:shorten(result.permeability)}});
const outside=(value:number|null,[low,high]:readonly [number,number])=>value===null||value>=low&&value<=high?'':value<low?'below':'above';

const names=['Depth [m]','Porosity [%]','Permeability [mD]','Porosity outside the class'] as const;
/** A row for every depth of the interval. Rows are those of the file, so a selection is seen on its depth tracks. */
export function permeabilityLogTable(model:string,name:string,source:LogSource,{input,result}:PermeabilityLogStored,t:Translate):IdentifiedTable{
  const {start,porosityValues}=input,log=localSourceRef(source.id),range=limitsOf(input),ordinals=result.permeability.map((_,index)=>String(start+index+1));
  return makeTable(modelSourceId(model,'curves'),name,names,[0,1,2,3],result.permeability.map((value,index)=>{
    const porosity=porosityValues[index],side=value===null?'':outside(porosity,range);
    return [cellText(source.logs.depthsM[start+index]),cellText(porosity===null?null:porosity*100),cellText(value===null?null:value/MD),side&&t(side)];
  }),ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t);
}
/** Kept porosity has seven digits, and the ends of a class are rounded alike. */
const limitsOf=({classPorosity}:PermeabilityLogStored['input'])=>shorten(classPorosity) as [number,number];
/** The second curve repeats the first one where porosity is outside the class. */
export function permeabilityLog(model:string,name:string,source:LogSource,{input,result}:PermeabilityLogStored,t:Translate):LogSource{
  const range=limitsOf(input),values=result.permeability.map(value=>value===null?null:value/MD);
  const curve=(position:number,name:string,description:string,numbers:readonly (number|null)[])=>({position,name,unit:'mD',description:t(description),values:placeValues(source,input.start,numbers),shape:[1],origin:'derived' as const});
  return {id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',quantities:{},spectra:[],images:[],
    logs:{...source.logs,curves:[curve(1,'PERM','Permeability, calculated',values),curve(2,'PERM_OUT','Permeability outside the porosity of the class, calculated',values.map((value,index)=>outside(input.porosityValues[index],range)?value:null))]}};
}

/** Permeability and porosity of core with a depth and a declared unit. */
export function coreOverlay(source:AnalysisSource|undefined,preferred:Readonly<Record<'porosity'|'permeability',string>>){
  const fields=source&&coreFields(source)?.values,find=(quantity:string,own:string)=>{
    const known=fields?.flatMap(field=>{const factor=baseQuantity(field.quantity)===quantity?unitFactor(quantity,field.unit??''):undefined;return factor===undefined?[]:[{field:field.ref,factor}];})??[];
    return known.find(item=>item.field===own)??known[0];
  };
  const permeability=find('absolute_permeability_m2',preferred.permeability);
  return permeability&&{permeability,porosity:find('porosity_fraction',preferred.porosity)};
}
export type PermeabilityLogChart={title:string;kind:ChartKind;part:'curves'|'log'};
export const permeabilityLogCharts:readonly PermeabilityLogChart[]=[{title:'Depth plot',kind:'tracks',part:'log'},{title:'Table of values',kind:'table',part:'curves'}];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function permeabilityLogChartSettings(model:string,{kind}:PermeabilityLogChart,source:LogSource,{input,result}:PermeabilityLogStored,core?:{link:CoreLink;overlay:NonNullable<ReturnType<typeof coreOverlay>>}):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind!=='tracks')return kept;
  const id=()=>crypto.randomUUID(),view=(logId:string,position:number,color:string,scale:Track['curves'][number]['scale'])=>({id:id(),logId,position,color,scale,unit:null});
  const log=modelSourceId(model,'log'),porosityModel=inputModel(input.porosity),{p10,p90}=result.summary,low=10**(Math.floor(Math.log10(p10/MD))-1),high=10**(Math.ceil(Math.log10(p90/MD))+1);
  const percent=porosityModel===undefined&&source.logs.curves[Number(input.porosity.slice('curve:'.length))-1].unit.trim()==='%',pores={left:percent?50:.5,right:0,log:false};
  const overlay=core?.overlay;
  kept.set('tracks',[
    {id:id(),core:overlay?.porosity?[{id:id(),field:overlay.porosity.field,color:'#c2410c',scale:{left:.5/overlay.porosity.factor,right:0,log:false},unit:null}]:[],
      curves:[porosityModel===undefined?view(source.id,Number(input.porosity.slice('curve:'.length)),'#0f766e',pores):{...view('',1,'#0f766e',pores),...modelCurve(input.porosity,input.pores==='effective'?2:1)}]},
    {id:id(),core:overlay?[{id:id(),field:overlay.permeability.field,color:'#c2410c',scale:{left:low*MD/overlay.permeability.factor,right:high*MD/overlay.permeability.factor,log:true},unit:null}]:[],
      curves:[view(log,1,'#1f6fb2',{left:low,right:high,log:true}),view(log,2,'#b91c1c',{left:low,right:high,log:true})]},
  ] satisfies Track[]);
  kept.set('interval',{...input.interval});
  if(core)kept.set('link',core.link);
  return kept;
}
