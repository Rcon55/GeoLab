import {logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {JointComponent,JointInput,JointLog,JointResult} from '../adapters/compute/jointLogModel.ts';
import type {LogSource} from '../logs/logSource.ts';
import {defaultScale} from '../logs/trackModel.ts';
import type {Interval,Track,TrackMark} from '../logs/trackModel.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import {clearCurve,curveOptions,readInterval,shorten,typed} from './logInput.ts';
import {cellText,curveReader,makeTable,placeValues} from './logTable.ts';
import type {Translate} from './logTable.ts';
import {compareCore,curveQuantities,rocks} from './porosityModel.ts';
import type {CoreChoice,CoreComparison} from './porosityModel.ts';
import type {AnalysisSource} from '../subsets.ts';
import type {PlotLine} from './modelTables.ts';
import {resistivityCurves} from './saturationModel.ts';
import type {SaturationParameter} from './saturationModel.ts';

const gram=1000,foot=1e-6/.3048,resistance='resistivity_ohm_m';
/** Logs in the order of Core. `factor` goes from the unit on the page to the unit of Core. */
export const jointLogs:Record<JointLog,{label:string;short:string;unit:string;quantity:string;factor:number;color:string}>={
  gammaRay:{label:'Gamma ray',short:'GR',unit:'gAPI',quantity:'gamma_ray_gapi',factor:1,color:'#15803d'},
  density:{label:'Density',short:'RHOB',unit:'g/cm³',quantity:curveQuantities.density,factor:gram,color:'#b4234b'},
  neutron:{label:'Neutron porosity',short:'NPHI',unit:'fraction',quantity:curveQuantities.neutron,factor:1,color:'#1f6fb2'},
  slowness:{label:'Slowness',short:'DT',unit:'µs/ft',quantity:curveQuantities.slowness,factor:foot,color:'#7c3aed'}};
export const jointLogNames=Object.keys(jointLogs) as JointLog[];
type Texts=Readonly<Record<JointLog,string>>;
/** In the order of the page and of Core. */
export const jointComponents:readonly JointComponent[]=['rock','mineral','shale','fluid'];
/** Usual readings of the second mineral. Feldspar is orthoclase by the AAPG Wiki. It holds potassium, so gamma ray takes it for shale. */
export const minerals:Record<string,{label:string;values:Partial<Texts>}>={sandstone:{label:'Quartz',values:{density:rocks.sandstone.density,slowness:rocks.sandstone.slowness}},calcite:{label:'Calcite',values:{density:rocks.limestone.density,slowness:rocks.limestone.slowness}},dolomite:{label:'Dolomite',values:{density:rocks.dolomite.density,slowness:rocks.dolomite.slowness}},
  feldspar:{label:'Potassium feldspar',values:{gammaRay:'220',density:'2.52',slowness:'69'}}};
export const jointCurves=(source:LogSource,log:JointLog)=>curveOptions(source,jointLogs[log].quantity);
/** Independent volumes: rock, shale and pores add up to one. The second mineral is one more. */
export const neededLogs=2;
export const neededFor=(mineral:boolean)=>neededLogs+Number(mineral);
/** How many logs the file lacks for the model. */
export const jointLacks=(source:LogSource)=>Math.max(0,neededLogs-jointLogNames.filter(log=>jointCurves(source,log).length).length);

/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type JointSettings={
  /** Positions in the file. Zero leaves the log out. */curves:Readonly<Record<JointLog,number>>;errors:Texts;properties:Readonly<Record<JointComponent,Texts>>;
  /** The rock has a second mineral. */mineral:boolean;/** Every log is also predicted from the others. */check:boolean;/** Core to compare porosity with. Chosen only by the person. */core?:CoreChoice;
  /** Zero means no saturation. */resistivity:number;water:Readonly<Record<SaturationParameter,string>>;
  /** Saturation above one is not allowed. */limit:boolean;/** A share of resistivity. Only for the limit. */resistivityError:string;
  /** From this misfit a depth is marked. */largeMisfit:string;from:string;to:string;/** The user has checked the values for these curves and this interval. */confirmed:boolean;
};
const none={gammaRay:'',density:'',neutron:'',slowness:''};
/** Starting uncertainties are our estimate, and the page says so. */
export const defaultJoint:JointSettings={curves:{gammaRay:0,density:0,neutron:0,slowness:0},errors:{gammaRay:'10',density:'0.03',neutron:'0.03',slowness:'4'},
  properties:{rock:none,mineral:none,shale:none,/** Fluid gives no gamma rays. */fluid:{...none,gammaRay:'0',neutron:'1'}},
  mineral:false,check:false,resistivity:0,water:{a:'1',m:'2',n:'2',waterResistivity:'',shaleResistivity:''},limit:false,resistivityError:'0.1',largeMisfit:'4',from:'',to:'',confirmed:false};
/** Only single declared curves are taken. */
export const suggestJoint=(source:LogSource):JointSettings=>({...defaultJoint,resistivity:clearCurve(source,resistance),
  curves:Object.fromEntries(jointLogNames.map(log=>[log,clearCurve(source,jointLogs[log].quantity)])) as JointSettings['curves']});
/** Gamma ray of the fluid is not asked for. */
export const asked=(component:JointComponent,log:JointLog)=>component!=='fluid'||log!=='gammaRay';
export const usedComponents=({mineral}:Pick<JointSettings,'mineral'>)=>jointComponents.filter(component=>component!=='mineral'||mineral);
export const chosenLogs=({curves}:JointSettings)=>jointLogNames.filter(log=>curves[log]);
const waterNames:readonly SaturationParameter[]=['a','m','n','waterResistivity','shaleResistivity'];

export type PreparedJoint={input?:JointInput;problem?:string;fingerprint?:string;start:number;count:number;interval?:Interval;range?:Interval};
export function prepareJoint(source:LogSource|undefined,settings:JointSettings):PreparedJoint{
  const empty={start:0,count:0},{curves,errors,properties,resistivity,water,limit}=settings;
  if(!source)return {...empty,problem:'The data of the model are not loaded.'};
  if(jointLacks(source))return {...empty,problem:'The model needs at least two logs of gamma ray, density, neutron and sonic. This file has fewer, or their quantities are not declared.'};
  const used=chosenLogs(settings),read:{log:JointLog;values:Float64Array;factor:number}[]=[];
  for(const log of used){
    const option=jointCurves(source,log).find(({position})=>position===curves[log]);
    if(!option)return {...empty,problem:'Choose the curves of the model.'};
    read.push({log,values:source.logs.curves[option.position-1].values,factor:logUnitFactor(jointLogs[log].quantity,option.unit)!});
  }
  if(used.length<neededFor(settings.mineral))return {...empty,problem:settings.mineral?'Choose at least three logs: two minerals, shale and pores cannot be found from fewer.':'Choose at least two logs: rock, shale and pores cannot be found from fewer.'};
  const components=usedComponents(settings),check=settings.check&&used.length>neededFor(settings.mineral);
  const option=resistivity?resistivityCurves(source).find(({position})=>position===resistivity):undefined;
  if(resistivity&&!option)return {...empty,problem:'Choose the resistivity curve.'};
  const electric=option&&{values:source.logs.curves[option.position-1].values,factor:logUnitFactor(resistance,option.unit)!},limited=!!electric&&limit;
  const rows=readInterval(source.logs.depthsM,[...read.map(({values})=>values),...limited?[electric.values]:[]],settings.from,settings.to),{start,count,interval}=rows;
  if(rows.problem)return rows;
  const slice=({values,factor}:{values:Float64Array;factor:number})=>Array.from(values.subarray(start,start+count),value=>Number.isNaN(value)?null:value*factor);
  const logs:JointInput['logs']={},given:JointInput['properties']={rock:{},...settings.mineral&&{mineral:{}},shale:{},fluid:{}};
  for(const {log,values,factor} of read){
    const error=typed(errors[log]);
    if(error===null||error<=0)return {...rows,problem:'Uncertainties must be positive numbers.'};
    for(const component of components){
      const value=typed(properties[component][log]);
      if(value===null)return {...rows,problem:component==='mineral'?'Enter the properties of the second mineral.':'Enter the properties of rock, shale and fluid.'};
      if(log!=='neutron'&&value<0||(log==='density'||log==='slowness')&&!value)return {...rows,problem:'Density and slowness must be positive, and gamma ray must not be negative.'};
      if(log==='neutron'&&Math.abs(value)>1.5)return {...rows,problem:'Neutron porosity is a fraction: enter 0.3 and not 30.'};
      given[component]![log]=value*jointLogs[log].factor;
    }
    logs[log]={values:slice({values,factor}),uncertainty:error*jointLogs[log].factor};
  }
  if(!logs[used[0]]!.values.some((_,row)=>used.every(log=>logs[log]!.values[row]!==null)))return {...rows,problem:'No depth of the interval has readings of all chosen logs.'};
  const largeMisfit=typed(settings.largeMisfit);
  if(largeMisfit===null||largeMisfit<=0)return {...rows,problem:'The limit of misfit must be a positive number.'};
  let current:JointInput['resistivity'];
  if(electric){
    const parameters:Partial<Record<SaturationParameter,number>>={};
    for(const name of waterNames){
      const value=typed(water[name]);
      if(value===null)return {...rows,problem:name==='waterResistivity'?'Enter the resistivity of water.':name==='shaleResistivity'?'Enter the resistivity of shale.':'Enter a, m and n.'};
      if(value<=0)return {...rows,problem:'The values must be positive.'};
      parameters[name]=value;
    }
    const error=typed(settings.resistivityError);
    if(limited&&(error===null||error<=0))return {...rows,problem:'Uncertainties must be positive numbers.'};
    current={values:slice(electric),parameters:parameters as NonNullable<JointInput['resistivity']>['parameters'],limit:limited,...limited&&{uncertainty:error!}};
  }
  if(!settings.confirmed)return {...rows,problem:'Confirm that the values fit this interval. The calculation starts after that.'};
  const {values:_,...conditions}=current??{values:[]};
  return {...rows,interval,input:{logs,properties:given,largeMisfit,...check&&{check},...current&&{resistivity:current}},
    fingerprint:hash(JSON.stringify(['joint-log-model-1',source.id,source.checksum,used.map(log=>[log,curves[log],logs[log]!.uncertainty]),given,current?[resistivity,conditions]:null,largeMisfit,start,count,...check?['check']:[]]))};
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type JointStored={fingerprint:string;result:JointResult;input:{source:string;start:number;interval:Interval;curves:Partial<Record<JointLog,number>>;/** In units of Core. */uncertainties:Partial<Record<JointLog,number>>;
  properties:JointInput['properties'];largeMisfit:number;resistivity?:Omit<NonNullable<JointInput['resistivity']>,'values'>&{position:number}}};
export function keepJoint({fingerprint,input,start,interval}:PreparedJoint,result:JointResult,source:string,settings:JointSettings):JointStored{
  const {logs,properties,largeMisfit,resistivity}=input!,used=chosenLogs(settings),of=<Value,>(value:(log:JointLog)=>Value)=>Object.fromEntries(used.map(log=>[log,value(log)])) as Partial<Record<JointLog,Value>>;
  const {values:_,...conditions}=resistivity??{values:[]};
  return {fingerprint:fingerprint!,input:{source,start,interval:interval!,curves:of(log=>settings.curves[log]),uncertainties:of(log=>logs[log]!.uncertainty),properties,largeMisfit,
      ...resistivity&&{resistivity:{position:settings.resistivity,...conditions as Omit<typeof resistivity,'values'>}}},
    result:{...result,rock:shorten(result.rock),shaleVolume:shorten(result.shaleVolume),porosity:shorten(result.porosity),mineral:result.mineral&&shorten(result.mineral),...result.checks&&{checks:result.checks.map(check=>({...check,predicted:check.predicted&&shorten(check.predicted)}))},calculated:of(log=>shorten(result.calculated[log]!)),misfit:result.misfit&&shorten(result.misfit),
      ...result.saturation&&{saturation:shorten(result.saturation)},...result.porosityWithoutLimit&&{porosityWithoutLimit:shorten(result.porosityWithoutLimit)}}};
}

const unitText=(log:JointLog)=>log==='neutron'?'':` [${jointLogs[log].unit}]`;
/** Numbers of the fields never change, so charts keep their axes. */
const fields=['Depth [m]',...jointLogNames.map(log=>jointLogs[log].label+unitText(log)),...jointLogNames.map(log=>jointLogs[log].label+', calculated'+unitText(log)),
  'Rock','Shale volume Vsh','Effective porosity φe','Water saturation Sw','Misfit','Large misfit','Second mineral',...jointLogNames.map(log=>jointLogs[log].label+', predicted'+unitText(log))];
/** A row for every depth of the interval. Rows are those of the file, so a selection is seen on its depth tracks. */
export function jointTable(model:string,name:string,source:LogSource,{input:{start,curves,largeMisfit},result}:JointStored,t:Translate):IdentifiedTable{
  const log=localSourceRef(source.id),{misfit,saturation}=result,columns:[number,(index:number)=>string][]=[[0,index=>cellText(source.logs.depthsM[start+index])]];
  jointLogNames.forEach((item,at)=>{
    const {quantity,factor}=jointLogs[item],position=curves[item],calculated=result.calculated[item];
    if(!position||!calculated)return;
    const read=curveReader(source,quantity,position);
    columns.push([1+at,index=>cellText(read(start+index)/factor)],[5+at,index=>{const value=calculated[index];return cellText(value===null?null:value/factor);}]);
  });
  columns.push([9,index=>cellText(result.rock[index])],[10,index=>cellText(result.shaleVolume[index])],[11,index=>cellText(result.porosity[index])]);
  if(saturation)columns.push([12,index=>cellText(saturation[index])]);
  if(misfit)columns.push([13,index=>cellText(misfit[index])],[14,index=>misfit[index]!==null&&misfit[index]>largeMisfit?t('yes'):'']);
  if(result.mineral)columns.push([15,index=>cellText(result.mineral![index])]);
  for(const {log:item,predicted} of result.checks??[])if(predicted)columns.push([16+jointLogNames.indexOf(item),index=>{const value=predicted[index];return cellText(value===null?null:value/jointLogs[item].factor);}]);
  // The number of a field stays, and its place follows the order of reading.
  const place=(field:number)=>field===15?9.5:field>15?field-16+5.5:field;
  columns.sort(([a],[b])=>place(a)-place(b));
  const ordinals=result.rock.map((_,index)=>String(start+index+1));
  return makeTable(modelSourceId(model,'curves'),name,fields,columns.map(([field])=>field),result.rock.map((_,index)=>columns.map(([,value])=>value(index))),ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t);
}

type Made={key:'mineral'|`without-${JointLog}`|'shale'|'porosity'|'rock'|'saturation'|'misfit'|'free'|JointLog;name:string;unit:string;description:string;values:(number|null)[]};
/** Every curve keeps its place, so a chart never shows another one after a change of settings. What is not calculated is empty. New ones go to the end. */
const order:readonly (readonly [Made['key'],string])[]=[['shale','VSH'],['porosity','PHIE'],['rock','VROCK'],['saturation','Sw'],['misfit','MISFIT'],['gammaRay','GR_CALC'],['density','RHOB_CALC'],['neutron','NPHI_CALC'],['slowness','DT_CALC'],['free','PHIE_FREE'],['mineral','VMIN2'],
  ['without-gammaRay','GR_PRED'],['without-density','RHOB_PRED'],['without-neutron','NPHI_PRED'],['without-slowness','DT_PRED']];
/** Calculated curves that the result holds. */
function made(source:LogSource,{input:{curves},result}:JointStored,t:Translate):Made[]{
  return [{key:'shale',name:'VSH',unit:'v/v',description:t('Shale volume, calculated'),values:result.shaleVolume},
    {key:'porosity',name:'PHIE',unit:'v/v',description:t('Effective porosity, calculated'),values:result.porosity},
    {key:'rock',name:'VROCK',unit:'v/v',description:t('Share of rock, calculated'),values:result.rock},
    ...result.mineral?[{key:'mineral' as const,name:'VMIN2',unit:'v/v',description:t('Share of the second mineral, calculated'),values:result.mineral}]:[],
    ...result.saturation?[{key:'saturation' as const,name:'Sw',unit:'v/v',description:t('Water saturation, calculated'),values:result.saturation}]:[],
    ...result.misfit?[{key:'misfit' as const,name:'MISFIT',unit:'',description:t('Misfit of the logs'),values:result.misfit}]:[],
    ...result.porosityWithoutLimit?[{key:'free' as const,name:'PHIE_FREE',unit:'v/v',description:t('Effective porosity without the limit of saturation'),values:result.porosityWithoutLimit}]:[],
    // In the unit of the file, so both curves share one scale.
    ...jointLogNames.flatMap((log):Made[]=>{const at=curves[log],values=result.calculated[log];if(!at||!values)return [];const {unit,name}=source.logs.curves[at-1],factor=logUnitFactor(jointLogs[log].quantity,unit)!;
      return [{key:log,name:name+'_CALC',unit,description:t(jointLogs[log].label)+', '+t('calculated from the volumes'),values:values.map(value=>value===null?null:value/factor)}];}),
    ...(result.checks??[]).flatMap(({log,predicted}):Made[]=>{if(!predicted)return [];const {unit,name}=source.logs.curves[curves[log]!-1],factor=logUnitFactor(jointLogs[log].quantity,unit)!;
      return [{key:`without-${log}`,name:name+'_PRED',unit,description:t(jointLogs[log].label)+', '+t('predicted from the other logs'),values:predicted.map(value=>value===null?null:value/factor)}];})];
}
const places=(source:LogSource,stored:JointStored)=>{const own=new Set(made(source,stored,text=>text).map(({key})=>key));return new Map(order.flatMap(([key],index)=>own.has(key)?[[key,index+1] as const]:[]));};
export const jointLog=(model:string,name:string,source:LogSource,stored:JointStored,t:Translate):LogSource=>{
  const own=new Map(made(source,stored,t).map(curve=>[curve.key,curve])),empty=new Float64Array(source.logs.depthsM.length).fill(NaN),quantities:Record<number,string>={};
  const curves=order.map(([key,name])=>own.get(key)??{key,name,unit:'',description:t('Not calculated with these settings'),values:undefined});
  curves.forEach(({key,values},index)=>{const quantity=!values?undefined:key==='shale'?'shale_volume_fraction':key==='porosity'||key==='free'?'porosity_fraction':key in jointLogs?jointLogs[key as JointLog].quantity:undefined;if(quantity)quantities[index+1]=quantity;});
  return {id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',quantities,spectra:[],images:[],
    logs:{...source.logs,curves:curves.map(({name,unit,description,values},index)=>({position:index+1,name,unit,description,values:values?placeValues(source,stored.input.start,values):empty,shape:[1],origin:'derived'}))}};
};
/** Saturation of one and the limit of misfit. */
export function jointMarks(model:string,source:LogSource,stored:JointStored):TrackMark[]{
  const at=places(source,stored),{interval,largeMisfit}=stored.input;
  return ([['saturation',1],['misfit',largeMisfit]] as const).flatMap(([key,value])=>at.has(key)?[{logId:modelSourceId(model,'log'),position:at.get(key)!,value,interval,color:'#b91c1c',dash:[6,4]}]:[]);
}

export type JointChart={title:string;kind:ChartKind;part:'log'|'curves'|'check'|'without'|'core'|'chain';/** Chain that the volumes stand beside. */chain?:string};
/** Results of a chain of the same file. */
export type JointChain={shale?:string;porosity:string;saturation:string};
/** `check` is a name of a button. Both depth plots read the same curves. */
export const jointCharts:readonly JointChart[]=[{title:'Plot of volumes',kind:'tracks',part:'log'},{title:'Measured and calculated',kind:'tracks',part:'check'},{title:'Each log without itself',kind:'tracks',part:'without'},{title:'Porosity and core',kind:'crossplot',part:'core'},{title:'Table of values',kind:'table',part:'curves'}];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function jointChartSettings(model:string,{kind,part}:JointChart,source:LogSource,stored:JointStored,{core,chain}:{core?:{choice:CoreChoice;factor:number};chain?:JointChain}={}):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind==='crossplot'){
    const field=(index:number)=>({field:fieldRef(localSourceRef(modelSourceId(model,part)),index),name:coreFields[index]}),[x,y]=[field(2),field(3)];
    kept.set('axes',{x:x.field,y:y.field,logX:false,logY:false});kept.set('axisNames',[x,y]);
    kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
  }
  if(kind!=='tracks')return kept;
  const {input}=stored,log=modelSourceId(model,'log'),at=places(source,stored),linear=(left:number,right:number)=>({left,right,log:false});
  const view=(logId:string,position:number,color:string,scale:Track['curves'][number]['scale'])=>({id:crypto.randomUUID(),logId,position,color,scale,unit:null}),own=(key:Made['key'],color:string,scale:Track['curves'][number]['scale'])=>at.has(key)?[view(log,at.get(key)!,color,scale)]:[];
  const track=(curves:Track['curves'],more:Partial<Track>={}):Track=>({id:crypto.randomUUID(),core:[],curves,...more}),other=(id:string|undefined,position:number,color:string,scale:Track['curves'][number]['scale'])=>id===undefined?[]:[view(modelSourceId(id,'log'),position,color,scale)];
  const tracks=part==='check'||part==='without'?jointLogNames.flatMap(item=>{
    const position=input.curves[item];
    if(!position||part==='without'&&!at.has(`without-${item}`))return [];
    const scale=defaultScale({...source,quantities:{...source.quantities,[position]:jointLogs[item].quantity}},position);
    return [track([view(source.id,position,jointLogs[item].color,scale),...own(part==='without'?`without-${item}`:item,'#d97706',scale)])];
  }):chain?[track([...own('shale','#7a5a1f',linear(0,1)),...other(chain.shale,1,'#7c3aed',linear(0,1))]),track([...own('porosity','#0f766e',linear(.5,0)),...other(chain.porosity,2,'#c2410c',linear(.5,0))]),track([...own('saturation','#1f6fb2',linear(1.5,0)),...other(chain.saturation,1,'#a21caf',linear(1.5,0))])]:
    [track([...own('shale','#7a5a1f',linear(0,1)),...own('rock','#6b7280',linear(0,1)),...own('mineral','#7c3aed',linear(0,1))]),
      track([...own('free','#9ca3af',linear(.5,0)),...own('porosity','#0f766e',linear(.5,0))],core&&{core:[{id:crypto.randomUUID(),field:core.choice.field,color:'#c2410c',scale:linear(.5/core.factor,0),unit:null}]}),track(own('saturation','#1f6fb2',linear(1.5,0)))];
  if(core&&part==='log'){const {sourceId,wellField,well}=core.choice;kept.set('link',{sourceId,wellField,well});}
  // The misfit stands on both plots: there it shows which depths to believe.
  kept.set('tracks',[...tracks,track(own('misfit','#be185d',linear(0,input.largeMisfit*3)))].filter(({curves})=>curves.length));
  kept.set('interval',{...input.interval});
  return kept;
}

const coreFields=['Core depth [m]','Log depth [m]','Core porosity [%]','Effective porosity φe [%]','Effective minus core, percentage points'] as const;
/** Core goes to the depths of the file by the match. The model has only effective porosity, so both differences are of it. */
export const jointCore=(core:AnalysisSource,choice:CoreChoice,source:LogSource,{input:{start},result:{porosity}}:JointStored,place:(depth:number)=>number):CoreComparison=>
  compareCore(core,choice,source,{input:{start},result:{total:porosity,effective:porosity}},undefined,place);
/** Rows are those of the core, so a point is selected together with its sample. */
export function jointCoreTable(model:string,name:string,{pairs}:CoreComparison,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  return {table:makeTable(modelSourceId(model,'core'),name,coreFields,coreFields.map((_,index)=>index),pairs.map(({depth,logDepth,core,total})=>[depth,logDepth,core*100,total*100,(total-core)*100].map(cellText)),pairs.map(pair=>pair.ref),pairs.map((_,index)=>String(index+1)),t),
    lines:[{id:'equal',name:t('Exact match'),color:'#6b7280',dash:[],x:2,y:3,points:[[0,0],[100,100]]}]};
}
