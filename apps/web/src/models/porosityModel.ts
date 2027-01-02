import {baseQuantity,logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {PorosityInput,PorosityMethod,PorosityResult} from '../adapters/compute/logPorosity.ts';
import {unitFactor} from '../explorerData.ts';
import {coreFields,corePoints} from '../logs/coreOverlay.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';
import type {LogSource} from '../logs/logSource.ts';
import {defaultScale,nearestSample} from '../logs/trackModel.ts';
import type {Interval,Track} from '../logs/trackModel.ts';
import type {AnalysisSource} from '../subsets.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import {bedAt} from './bedInput.ts';
import type {BedRows} from './bedInput.ts';
import {clearCurve,curveOptions,readInterval,shorten,typed} from './logInput.ts';
import type {CurveOption} from './logInput.ts';
import {cellText,curveReader,makeTable,placeValues} from './logTable.ts';
import type {Translate} from './logTable.ts';
import type {PlotLine} from './modelTables.ts';

export const porosityTitles:Record<PorosityMethod,string>={density:'Density porosity',density_neutron:'Density and neutron porosity',sonic:'Sonic porosity'};
export type PorosityCurve='density'|'slowness'|'neutron';
export const methodCurves:Record<PorosityMethod,readonly PorosityCurve[]>={density:['density'],density_neutron:['density','neutron'],sonic:['slowness']};
export const curveQuantities:Record<PorosityCurve,string>={density:'bulk_density_kg_m3',slowness:'slowness_s_m',neutron:'neutron_porosity_fraction'};
export type PorosityParameter='matrixDensity'|'fluidDensity'|'shaleDensity'|'matrixSlowness'|'fluidSlowness'|'shaleSlowness'|'shaleNeutron'|'compaction';
const gram=1000,foot=1e-6/.3048;
/** Factor from the unit on the page to the unit of Core. */
const factors:Record<PorosityParameter,number>={matrixDensity:gram,fluidDensity:gram,shaleDensity:gram,matrixSlowness:foot,fluidSlowness:foot,shaleSlowness:foot,shaleNeutron:1,compaction:1};
/** Usual values. They only fill the fields. */
export const rocks:Record<string,{label:string;density:string;slowness:string}>={sandstone:{label:'Sandstone',density:'2.65',slowness:'55.5'},limestone:{label:'Limestone',density:'2.71',slowness:'47.5'},dolomite:{label:'Dolomite',density:'2.87',slowness:'43.5'}};
export const fluids:Record<string,{label:string;density:string;slowness:string}>={fresh:{label:'Fresh water',density:'1.0',slowness:'189'},salt:{label:'Salt water',density:'1.1',slowness:'185'}};

/** Core of this well for the comparison. Chosen only by the person. */
export type CoreChoice=CoreLink&{field:string};
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type PorositySettings={
  method:PorosityMethod;/** Positions of the curves in the file. Zero means not chosen. */curves:Readonly<Record<PorosityCurve,number>>;
  /** `none`, `curve:<position>` or `model:<id>`. Empty means not chosen. */shale:string;
  from:string;to:string;values:Readonly<Record<PorosityParameter,string>>;
  /** The user has checked the values for these curves and this interval. */confirmed:boolean;core?:CoreChoice;/** Division whose readings are used instead of the curves. */beds?:string;
};
export const parametersOf=(method:PorosityMethod,shaly:boolean):PorosityParameter[]=>[
  ...method==='sonic'?['matrixSlowness','fluidSlowness','compaction'] as const:['matrixDensity','fluidDensity'] as const,
  ...!shaly?[]:method==='sonic'?['shaleSlowness'] as const:method==='density'?['shaleDensity'] as const:['shaleDensity','shaleNeutron'] as const];
const none={density:0,slowness:0,neutron:0};
export const defaultPorosity=(method:PorosityMethod):PorositySettings=>({method,curves:none,shale:'',from:'',to:'',
  values:{matrixDensity:'',fluidDensity:'',shaleDensity:'',matrixSlowness:'',fluidSlowness:'',shaleSlowness:'',shaleNeutron:'',compaction:'1'},confirmed:false});
export const porosityCurves=(source:LogSource,curve:PorosityCurve):CurveOption[]=>curveOptions(source,curveQuantities[curve]);
export const shaleCurves=(source:LogSource):CurveOption[]=>curveOptions(source,'shale_volume_fraction');
/** Only what is clear is filled: a single declared curve and a single model of this file. */
export function suggestPorosity(method:PorosityMethod,source:LogSource,shaleModels:readonly string[]):PorositySettings{
  return {...defaultPorosity(method),curves:{...none,...Object.fromEntries(methodCurves[method].map(curve=>[curve,clearCurve(source,curveQuantities[curve])]))},
    shale:shaleModels.length===1?'model:'+shaleModels[0]:''};
}
/** The model or the calculation by own formulas that a setting names. */
export const inputModel=(setting:string)=>setting.startsWith('model:')?setting.slice('model:'.length).replace(/:\d+$/,''):undefined;
/** Number of the line of a calculation: `model:<id>:<number>`. Other models have none. */
export const inputLine=(setting:string)=>{const found=/^model:.+:(\d+)$/.exec(setting);return found?Number(found[1]):undefined;};
/** Curve of another model on a track. A line of a calculation is shown as a fraction, whatever its unit is. */
export const modelCurve=(setting:string,/** Position among the curves of a model. */position:number)=>({logId:modelSourceId(inputModel(setting)!,'log'),position:inputLine(setting)??position,unit:inputLine(setting)===undefined?null:'fraction'});

/** The result of another model or a line of a calculation: fractions on the depths of the file, or the reason why there are none. */
export type ModelSupply=(model:string,what:'total'|'effective'|'shale',line?:number)=>{fingerprint:string;values:Float64Array}|{problem:string};
export type PreparedPorosity={input?:PorosityInput;problem?:string;fingerprint?:string;start:number;count:number;interval?:Interval;range?:Interval};
export function preparePorosity(source:LogSource|undefined,settings:PorositySettings,supply:ModelSupply):PreparedPorosity{
  const empty={start:0,count:0},{method,curves,shale}=settings;
  if(!source)return {...empty,problem:'The data of the model are not loaded.'};
  const used=methodCurves[method],read:Partial<Record<PorosityCurve,{values:Float64Array;factor:number}>>={};
  for(const curve of used){
    const options=porosityCurves(source,curve),option=options.find(({position})=>position===curves[curve]);
    if(!option)return {...empty,problem:options.length?'Choose the curves of the model.':curve==='density'?'This file has no density curve.':curve==='slowness'?'This file has no sonic curve.':'This file has no neutron curve with a declared quantity.'};
    read[curve]={values:source.logs.curves[option.position-1].values,factor:logUnitFactor(curveQuantities[curve],option.unit)!};
  }
  const rows=readInterval(source.logs.depthsM,used.map(curve=>read[curve]!.values),settings.from,settings.to,source.beds?.rows),{start,count,interval}=rows;
  if(rows.problem)return rows;
  const slice=({values,factor}:{values:Float64Array;factor:number})=>Array.from(values.subarray(start,start+count),value=>Number.isNaN(value)?null:value*factor);
  const readings=Object.fromEntries(used.map(curve=>[curve,slice(read[curve]!)])) as Partial<Record<PorosityCurve,(number|null)[]>>;
  if(!used.every(curve=>readings[curve]!.some(value=>value!==null)))return {...rows,problem:'There are no readings in the interval.'};
  let volumes:(number|null)[]|undefined,origin='none';
  if(!shale)return {...rows,problem:'Choose where shale volume comes from.'};
  const model=inputModel(shale);
  if(model!==undefined){
    const supplied=supply(model,'shale',inputLine(shale));
    if('problem' in supplied)return {...rows,problem:supplied.problem};
    volumes=slice({values:supplied.values,factor:1});origin=supplied.fingerprint;
  }else if(shale!=='none'){
    const option=shaleCurves(source).find(({position})=>'curve:'+position===shale);
    if(!option)return {...rows,problem:'Choose where shale volume comes from.'};
    volumes=slice({values:source.logs.curves[option.position-1].values,factor:logUnitFactor('shale_volume_fraction',option.unit)!});origin=shale;
  }
  if(volumes&&!volumes.some(value=>value!==null))return {...rows,problem:'Shale volume has no values in this interval.'};
  const names=parametersOf(method,!!volumes),parameters:Partial<Record<PorosityParameter,number>>={};
  for(const name of names){
    const value=typed(settings.values[name]);
    if(value===null)return {...rows,problem:'Enter the properties of the rock.'};
    parameters[name]=value*factors[name];
  }
  const {matrixDensity,fluidDensity,matrixSlowness,fluidSlowness,shaleDensity=1,shaleSlowness=1,shaleNeutron=0,compaction=1}=parameters;
  if(matrixDensity!==undefined&&!(fluidDensity!>0&&matrixDensity>fluidDensity!))return {...rows,problem:'Matrix density must be above fluid density.'};
  if(matrixSlowness!==undefined&&!(matrixSlowness>0&&fluidSlowness!>matrixSlowness))return {...rows,problem:'Fluid slowness must be above matrix slowness.'};
  if(!(shaleDensity>0&&shaleSlowness>0))return {...rows,problem:'Values of shale must be positive.'};
  if(shaleNeutron<0||shaleNeutron>1)return {...rows,problem:'Neutron porosity of shale must be from 0 to 1.'};
  if(compaction<1)return {...rows,problem:'Compaction factor must be 1 or more.'};
  if(!settings.confirmed)return {...rows,problem:'Confirm that the values fit this interval. The calculation starts after that.'};
  return {...rows,interval,input:{method,...readings,...volumes&&{shaleVolume:volumes},parameters},
    fingerprint:hash(JSON.stringify(['log-porosity-1',source.id,source.checksum,method,used.map(curve=>curves[curve]),origin,start,count,names.map(name=>parameters[name])]))};
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type PorosityStored={fingerprint:string;result:PorosityResult;input:{source:string;start:number;interval:Interval;curves:Partial<Record<PorosityCurve,number>>;
  parameters:PorosityInput['parameters'];/** The setting that named the source of shale volume. */shale:string;shaleVolume?:(number|null)[];/** What was read when the rows are beds. */beds?:BedRows}};
export const keepPorosity=({fingerprint,input,start,interval}:PreparedPorosity,result:PorosityResult,source:string,{method,curves,shale}:PorositySettings):PorosityStored=>({fingerprint:fingerprint!,
  input:{source,start,interval:interval!,curves:Object.fromEntries(methodCurves[method].map(curve=>[curve,curves[curve]])),parameters:input!.parameters,shale,...input!.shaleVolume&&{shaleVolume:shorten(input!.shaleVolume)}},
  result:{...result,total:shorten(result.total),effective:shorten(result.effective)}});

/** Numbers of the fields never change, so charts keep their axes. */
const fields=['Depth [m]','Density [g/cm³]','Slowness [µs/ft]','Neutron porosity','Shale volume Vsh','Total porosity φt','Effective porosity φe'] as const;
const coreTableFields=['Core depth [m]','Log depth [m]','Core porosity [%]','Total porosity φt [%]','Effective porosity φe [%]','Total minus core, percentage points'] as const;
/** A row for every depth of the interval. */
export function porosityTable(model:string,name:string,source:LogSource,{input,result}:PorosityStored,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  const id=modelSourceId(model,'curves'),log=localSourceRef(source.id),{curves,start,shaleVolume,parameters}=input;
  const read=(curve:PorosityCurve,divide:number)=>{const at=curves[curve]&&curveReader(source,curveQuantities[curve],curves[curve]!);return at?(index:number)=>at(start+index)/divide:undefined;};
  const columns:[number,((index:number)=>number|null)|undefined][]=[[0,index=>source.logs.depthsM[start+index]],[1,read('density',gram)],[2,read('slowness',foot)],[3,read('neutron',1)],
    [4,shaleVolume&&(index=>shaleVolume[index])],[5,index=>result.total[index]],[6,index=>result.effective[index]]];
  const shown=columns.filter(([,value])=>value),ordinals=result.total.map((_,index)=>String(start+index+1));
  const {matrixDensity,fluidDensity}=parameters,place=(field:number)=>shown.findIndex(([index])=>index===field);
  return {table:makeTable(id,name,fields,shown.map(([index])=>index),result.total.map((_,index)=>shown.map(([,value])=>cellText(value!(index)))),ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t),
    // Clean rock with water lies on the line from the matrix to the fluid.
    lines:curves.neutron&&matrixDensity!==undefined&&fluidDensity!==undefined?[{id:'clean',name:t('Clean rock with water'),color:'#6b7280',dash:[],x:place(3),y:place(1),points:[[0,matrixDensity/gram],[1,fluidDensity/gram]]}]:[]};
}
/** Calculated curves stand on the depths of the file. They are never listed among its data. */
export function porosityLog(model:string,name:string,source:LogSource,{input,result}:PorosityStored,t:Translate):LogSource{
  return {id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',quantities:{1:'porosity_fraction',2:'porosity_fraction'},spectra:[],images:[],
    logs:{...source.logs,curves:[{position:1,name:'PHIT',unit:'v/v',description:t('Total porosity, calculated'),values:placeValues(source,input.start,result.total),shape:[1],origin:'derived'},
      {position:2,name:'PHIE',unit:'v/v',description:t('Effective porosity, calculated'),values:placeValues(source,input.start,result.effective),shape:[1],origin:'derived'}]}};
}

export type CorePair={ref:string;/** Row of the source. */row:number;depth:number;logDepth:number;core:number;total:number;effective:number|null};
export type CoreComparison={pairs:CorePair[];/** Deeper or shallower than the interval of the model. */outside:number;/** The model has no porosity at the nearest depth. */empty:number;/** Rows of core without a depth, a value or with several of them. */unread:number;
  /** Of total porosity minus core, as a fraction. */median?:number;mae?:number};
/** Fields of core with a declared porosity. Others have no unit that could be compared. */
export const corePorosities=(source:AnalysisSource)=>coreFields(source)?.values.flatMap(field=>{
  const factor=baseQuantity(field.quantity)==='porosity_fraction'?unitFactor('porosity_fraction',field.unit??''):undefined;
  return factor===undefined?[]:[{...field,factor}];
})??[];
/** Every core point with the nearest depth of the log, no farther than one step, or with its bed. Nothing is averaged. */
export function compareCore(source:AnalysisSource,choice:CoreChoice,log:LogSource,{input:{start},result}:{input:{start:number};result:Pick<PorosityResult,'total'|'effective'>},/** Shift of core by the depth match. Beds stand on matched depths. */shift:(depth:number)=>number=()=>0,/** Depth of the file for a depth of core. */place:(depth:number)=>number=depth=>depth):CoreComparison{
  const field=corePorosities(source).find(item=>item.ref===choice.field),depths=log.logs.depthsM,pairs:CorePair[]=[];
  if(!field)return {pairs,outside:0,empty:0,unread:0};
  const {points,missing,repeated}=corePoints(source,choice,choice.field);
  let outside=0,empty=0;
  for(const {ref,depth,value} of points){
    if(log.beds){
      const at=bedAt(log.beds,depth+shift(depth)),row=at-start;
      if(at<0||row<0||row>=result.total.length)outside++;
      else if(result.total[row]===null)empty++;
      else pairs.push({ref,row:at,depth,logDepth:depths[at],core:value*field.factor,total:result.total[row],effective:result.effective[row]});
      continue;
    }
    const placed=place(depth),at=nearestSample(depths,placed),step=Math.max(at>0?Math.abs(depths[at]-depths[at-1]):0,at+1<depths.length?Math.abs(depths[at+1]-depths[at]):0),row=at-start;
    if(row<0||row>=result.total.length||Math.abs(depths[at]-placed)>step+1e-9){outside++;continue;}
    const total=result.total[row];
    if(total===null)empty++;
    else pairs.push({ref,row:at,depth,logDepth:depths[at],core:value*field.factor,total,effective:result.effective[row]});
  }
  const errors=pairs.map(pair=>pair.total-pair.core).sort((a,b)=>a-b),middle=errors.length/2;
  return {pairs,outside,empty,unread:missing+repeated,...errors.length>0&&{median:(errors[Math.ceil(middle)-1]+errors[Math.floor(middle)])/2,mae:errors.reduce((sum,error)=>sum+Math.abs(error),0)/errors.length}};
}
/** Rows are those of the core, so a point is selected together with its sample. */
export function coreTable(model:string,name:string,{pairs}:CoreComparison,t:Translate,byBeds=false):{table:IdentifiedTable;lines:PlotLine[]}{
  const percent=(value:number|null)=>value===null?null:value*100;
  return {table:makeTable(modelSourceId(model,'core'),name,byBeds?coreTableFields.map((field,index)=>index===1?'Middle of the bed [m]':field):coreTableFields,coreTableFields.map((_,index)=>index),
      pairs.map(({depth,logDepth,core,total,effective})=>[depth,logDepth,percent(core),percent(total),percent(effective),percent(total-core)].map(cellText)),pairs.map(pair=>pair.ref),pairs.map((_,index)=>String(index+1)),t),
    lines:[{id:'equal',name:t('Exact match'),color:'#6b7280',dash:[],x:2,y:3,points:[[0,0],[100,100]]},{id:'equal-effective',name:t('Exact match'),color:'#6b7280',dash:[],x:2,y:4,points:[[0,0],[100,100]]}]};
}

export type PorosityChart={title:string;kind:ChartKind;part:'curves'|'log'|'core'};
export const porosityCharts=(method:PorosityMethod):readonly PorosityChart[]=>[
  {title:'Depth plot',kind:'tracks',part:'log'},
  ...method==='density_neutron'?[{title:'Density and neutron',kind:'crossplot',part:'curves'} as const]:[],
  {title:'Porosity and core',kind:'crossplot',part:'core'},
  {title:'Table of values',kind:'table',part:'curves'},
];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function porosityChartSettings(model:string,{kind,part}:PorosityChart,source:LogSource,{input}:PorosityStored,core?:{choice:CoreChoice;factor:number}):KeptSettings{
  const kept:KeptSettings=new Map(),names=part==='core'?coreTableFields:fields;
  const field=(index:number)=>({field:fieldRef(localSourceRef(modelSourceId(model,part)),index),name:names[index]});
  if(kind==='tracks'){
    const view=(logId:string,position:number,color:string,scale:Track['curves'][number]['scale'])=>({id:crypto.randomUUID(),logId,position,color,scale,unit:null});
    const track=(curves:Track['curves'],more:Partial<Track>={}):Track=>({id:crypto.randomUUID(),core:[],curves,...more});
    const colors:Record<PorosityCurve,string>={density:'#b4234b',neutron:'#1f6fb2',slowness:'#7c3aed'},log=modelSourceId(model,'log'),{shale}=input;
    const scale=(position:number)=>defaultScale({...source,quantities:{...source.quantities,...Object.fromEntries(Object.entries(input.curves).map(([curve,at])=>[at,curveQuantities[curve as PorosityCurve]]))}},position);
    kept.set('tracks',[
      track(Object.entries(input.curves).map(([curve,position])=>view(source.id,position,colors[curve as PorosityCurve],scale(position)))),
      ...shale==='none'?[]:[track([inputModel(shale)!==undefined?{...view('',1,'#7a5a1f',{left:0,right:1,log:false}),...modelCurve(shale,1)}:view(source.id,Number(shale.slice('curve:'.length)),'#7a5a1f',defaultScale(source,Number(shale.slice('curve:'.length))))])],
      track([view(log,1,'#6b7280',{left:.5,right:0,log:false}),view(log,2,'#0f766e',{left:.5,right:0,log:false})],
        core&&{core:[{id:crypto.randomUUID(),field:core.choice.field,color:'#c2410c',scale:{left:.5/core.factor,right:0,log:false},unit:null}]})]);
    kept.set('interval',{...input.interval});
    if(core){const {sourceId,wellField,well}=core.choice;kept.set('link',{sourceId,wellField,well});}
  }else if(kind==='crossplot'){
    const [x,y]=part==='core'?[field(2),field(3)]:[field(3),field(1)];
    kept.set('axes',{x:x.field,y:y.field,logX:false,logY:false});
    kept.set('axisNames',[x,y]);
    kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
    if(part==='curves'){
      kept.set('inverseY',true);
      if(input.shaleVolume)kept.set('table:colorField',field(4));
    }
  }
  return kept;
}
