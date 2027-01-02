import type {ChainSettings} from './chainModel.ts';
import {leverettForms,fluidSystems,roles} from './leverettModel.ts';
import type {LeverettSettings,ModelResult,Phase} from './leverettModel.ts';

import {bedSource} from './bedInput.ts';
import type {BedRows} from './bedInput.ts';
import {gammaRayCurves,shaleRelations} from './shaleModel.ts';
import type {ShaleSettings,ShaleStored} from './shaleModel.ts';
import {defaultPorosity,methodCurves,porosityCurves,porosityTitles} from './porosityModel.ts';
import type {PorosityCurve,PorosityParameter,PorositySettings,PorosityStored} from './porosityModel.ts';
import {equationTitles,defaultSaturation,parametersOf,readyPorosity,resistivityCurves} from './saturationModel.ts';
import type {SaturationParameter,SaturationSettings,SaturationStored} from './saturationModel.ts';
import {MAX_LIMITS,defaultPermeability,equationTitles as permeabilityTitles,flowKinds} from './permeabilityModel.ts';
import type {PermeabilityRole,PermeabilitySettings,PermeabilityStored} from './permeabilityModel.ts';
import {nmrTitles} from './nmrTitles.ts';
import {defaultNmr,nmrBases,spectrumId} from './nmrModel.ts';
import type {StoredFit} from './nmrCore.ts';
import type {NmrParameter,NmrSettings,NmrStored} from './nmrModel.ts';
import type {PermeabilityLogSettings,PermeabilityLogStored} from './permeabilityLogModel.ts';
import {asked,defaultJoint,jointComponents,jointCurves,jointLogNames,neededFor,usedComponents} from './jointModel.ts';
import type {JointSettings,JointStored} from './jointModel.ts';
import type {JointLog} from '../adapters/compute/jointLogModel.ts';
import {defaultRelative,phasePairs,references,relativeTitles,shapeNames} from './relativeModel.ts';
import type {EndChoice,LetName,PhasePair,Reference,RelativeRole,RelativeSettings,RelativeStored} from './relativeModel.ts';
import type {EndName,RelativeEquation} from '../adapters/compute/relativePermeability.ts';
import type {SaturationEquation} from '../adapters/compute/waterSaturation.ts';
import type {PorosityMethod} from '../adapters/compute/logPorosity.ts';
import {quantityOf} from '../../../../src/geolab/units/dictionary.ts';
import {keyModel,maxEntries,maxNumber} from '../calculator/calculatorModel.ts';
import type {CalculatorInput,CalculatorResult,CalculatorSettings} from '../calculator/calculatorModel.ts';
import type {LogSource} from '../logs/logSource.ts';

const fail=():never=>{throw new Error('The project file is damaged.');};
const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:fail();
const string=(value:unknown,limit=65536):string=>typeof value==='string'&&value.length<=limit?value:fail();
const flag=(value:unknown):boolean=>typeof value==='boolean'?value:fail();
const phase=(value:unknown):Phase=>value==='wetting'||value==='nonwetting'?value:fail();
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:fail();
const numbers=(value:unknown,length:number,empty=false)=>{const items=list(value);if(items.length!==length||!items.every(item=>Number.isFinite(item)||empty&&item===null))fail();};
const form=(value:unknown)=>leverettForms.find(item=>item===value)??fail();

/** Settings of a model from a project file. */
export function readModel(value:unknown):LeverettSettings{
  const item=record(value),chosen=record(item.roles),{system,knots}=item;
  if(system!==''&&!Object.hasOwn(fluidSystems,string(system))||!Number.isInteger(knots)||Number(knots)<3||Number(knots)>8)fail();
  return {roles:Object.fromEntries(roles.map(role=>[role,role==='well'&&chosen[role]===undefined?'':string(chosen[role])])) as LeverettSettings['roles'],branch:string(item.branch),system:system as LeverettSettings['system'],
    tension:string(item.tension,100),angle:string(item.angle,100),angleThrough:phase(item.angleThrough),phase:phase(item.phase),confirmed:flag(item.confirmed),
    forms:[...new Set(list(item.forms).map(form))],fitLower:flag(item.fitLower),lower:string(item.lower,100),knots:knots as number};
}
/** Checks what charts and the page read, so a damaged result never reaches them. */
export function readResult(value:unknown):ModelResult{
  const {fingerprint,result:stored,refs}=record(value),result=record(stored),names=list(refs).map(item=>string(item)),count=names.length;
  let steps=0;
  for(const item of list(result.samples)){
    const sample=record(item);
    string(sample.sample);numbers([sample.porosity,sample.permeability,sample.pressurePerJ,sample.steps],4);
    if(!Number.isInteger(sample.steps)||Number(sample.steps)<0)fail();
    steps+=Number(sample.steps);
  }
  if(steps!==count)fail();
  numbers(result.J,count);numbers(result.saturation,count);
  record(result.excludedStepCounts);string(result.version);
  for(const item of list(result.excludedSamples))string(record(item).reason);
  if(!list(result.forms).length)fail();
  for(const item of list(result.forms)){
    const fitted=record(item),errors=record(fitted.errors),parameters=record(fitted.parameters);
    if(form(fitted.form)==='piecewise')for(const knot of list(parameters.knots)){const {J,S,samples}=record(knot);numbers([J,S,samples],3);}
    else numbers(Object.values(parameters),Object.keys(parameters).length);
    record(fitted.flags);numbers(fitted.predicted,count,true);
    for(const point of list(fitted.line))numbers(point,2);
    numbers([errors.mae,errors.rmse,errors.bias],3,true);
    for(const sample of list(errors.samples)){const {sample:name,rmse,bias}=record(sample);string(name);numbers([rmse,bias],2);}
  }
  if(result.prediction!==undefined){
    const {by,groups,commonSteps,refused,forms}=record(result.prediction),drawn=list(result.forms).map(item=>record(item).form);
    if(by!=='sample'&&by!=='well'||list(forms).length!==drawn.length)fail();
    numbers([groups,commonSteps],2);
    for(const item of list(refused))string(record(item).group);
    for(const [index,item] of list(forms).entries()){
      const checked=record(item);
      if(checked.form!==drawn[index])fail();
      numbers(checked.predicted,count,true);numbers([checked.outside],1);
      for(const errors of [record(checked.errors),record(checked.fitErrors)]){
        numbers([errors.mae,errors.rmse,errors.bias],3,true);
        for(const sample of list(errors.samples)){const {sample:name,rmse}=record(sample);string(name);numbers([rmse],1);}
      }
    }
  }
  return {fingerprint:string(fingerprint,100),refs:names,result:result as unknown as ModelResult['result']};
}

/** A division that is gone stays named, and the page asks for another source. */
const divisionOf=(beds:unknown)=>beds===undefined?{}:{beds:string(beds,200)};
/** The rows of a result: depths of the file, or the beds it was made from. */
function rowsOf(input:Record<string,unknown>,file:LogSource):LogSource{
  if(input.beds===undefined)return file;
  const {layering,rows,curves,skipped}=record(input.beds),beds=list(rows);
  string(layering,200);position(skipped);
  let last=-Infinity;
  for(const item of beds){
    const {id,name,rock,top,base}=record(item);
    string(id,200);string(name);if(rock!==null)string(rock,200);
    numbers([top,base],2);
    if(Number(top)<last||Number(base)<=Number(top))fail();
    last=Number(base);
  }
  for(const item of list(curves)){
    const {position:at,values,manual}=record(item);
    numbers(values,beds.length,true);
    if(position(at)<1||Number(at)>file.logs.curves.length||list(manual).some(row=>position(row)>=beds.length))fail();
  }
  return bedSource(file,input.beds as BedRows);
}

export function readShale(value:unknown):ShaleSettings{
  const {curve,from,to,clean,shale,relation,confirmed,beds}=record(value);
  if(!Number.isInteger(curve)||Number(curve)<0)fail();
  return {curve:curve as number,from:string(from,100),to:string(to,100),clean:string(clean,100),shale:string(shale,100),
    relation:shaleRelations.find(item=>item===relation)??fail(),confirmed:flag(confirmed),...divisionOf(beds)};
}
/** The rows of a result must exist in its file. A result of a file that is not used any more is dropped. */
export function readShaleResult(value:unknown,file:LogSource|undefined):ShaleStored|undefined{
  const {fingerprint,result:stored,input:from}=record(value),result=record(stored),input=record(from),interval=record(input.interval),summary=record(result.summary),values=list(result.shaleVolume);
  if(!file||string(input.source)!==file.id)return undefined;
  const source=rowsOf(input,file);
  numbers([input.curve,input.start,input.clean,input.shale,interval.from,interval.to,result.used,result.belowClean,result.aboveShale,summary.p10,summary.median,summary.p90],12);
  numbers(values,values.length,true);
  const start=Number(input.start);
  if(!gammaRayCurves(source).some(option=>option.position===input.curve)||!Number.isInteger(start)||start<0||start+values.length>source.logs.depthsM.length
    ||!shaleRelations.some(item=>item===result.relation))fail();
  numbers(Object.values(record(result.excludedCounts)),Object.keys(record(result.excludedCounts)).length);string(result.version);
  return {fingerprint:string(fingerprint,100),input:input as unknown as ShaleStored['input'],result:result as unknown as ShaleStored['result']};
}

const fields=<Key extends string,Value>(start:Readonly<Record<Key,Value>>,item:unknown,read:(value:unknown)=>Value)=>{
  const given=record(item);
  return Object.fromEntries(Object.keys(start).map(key=>[key,read(given[key])])) as Record<Key,Value>;
};
const position=(value:unknown)=>Number.isInteger(value)&&Number(value)>=0?value as number:fail();
/** The input model may be gone: the page then asks for another one. */
const modelSource=(value:unknown)=>/^$|^none$|^curve:\d+$|^model:./.test(string(value,200))?value as string:fail();
export function readChain(value:unknown):ChainSettings{
  const {shale,porosity,saturation,origin}=record(value),from=origin===undefined?undefined:record(origin);
  return {shale:string(shale,200),porosity:string(porosity,200),saturation:string(saturation,200),...from&&{origin:{chain:string(from.chain),file:string(from.file)}}};
}
const coreChoice=(value:unknown)=>{const choice=value===undefined?undefined:record(value);return choice&&{core:{sourceId:string(choice.sourceId),wellField:string(choice.wellField),well:string(choice.well),field:string(choice.field)}};};
export function readPorosity(value:unknown):PorositySettings{
  const {method,curves,shale,from,to,values,confirmed,core,beds}=record(value),empty=defaultPorosity('density');
  if(!Object.hasOwn(porosityTitles,string(method)))fail();
  return {method:method as PorosityMethod,curves:fields<PorosityCurve,number>(empty.curves,curves,position),shale:modelSource(shale),from:string(from,100),to:string(to,100),
    values:fields<PorosityParameter,string>(empty.values,values,item=>string(item,100)),confirmed:flag(confirmed),...divisionOf(beds),
    ...coreChoice(core)};
}
/** A chain can change the method, and the result of the former one waits as outdated. */
export function readPorosityResult(value:unknown,file:LogSource|undefined):PorosityStored|undefined{
  const {fingerprint,result:stored,input:from}=record(value),result=record(stored),input=record(from),interval=record(input.interval),curves=record(input.curves),used=record(result.used),counts=record(result.excludedCounts),summary=record(result.summary);
  if(!file||string(input.source)!==file.id)return undefined;
  const source=rowsOf(input,file);
  const start=position(input.start),{length}=list(result.total),method=Object.hasOwn(porosityTitles,string(result.method))?result.method as PorosityMethod:fail(),needed=methodCurves[method];
  if(Object.keys(curves).length!==needed.length||!needed.every(curve=>porosityCurves(source,curve).some(option=>option.position===curves[curve]))||start+length>source.logs.depthsM.length)fail();
  numbers(result.total,length,true);numbers(result.effective,length,true);
  if(input.shaleVolume!==undefined)numbers(input.shaleVolume,length,true);
  if((input.shaleVolume!==undefined)!==(modelSource(input.shale)!=='none')||input.shale==='')fail();
  numbers([interval.from,interval.to,used.total,used.effective],4);
  for(const key of ['total','effective']){
    const reasons=record(counts[key]),shares=summary[key]===null?undefined:record(summary[key]);
    numbers(Object.values(reasons),Object.keys(reasons).length);
    if(shares)numbers([shares.p10,shares.median,shares.p90],3);
  }
  const parameters=record(input.parameters);
  numbers(Object.values(parameters),Object.keys(parameters).length);string(result.version);flag(result.shaleCorrected);
  return {fingerprint:string(fingerprint,100),input:input as unknown as PorosityStored['input'],result:result as unknown as PorosityStored['result']};
}

const typedText=(value:unknown)=>string(value,100);
export function readSaturation(value:unknown):SaturationSettings{
  const {equation,resistivity,porosity,shale,from,to,values,water,confirmed,beds}=record(value);
  if(!Object.hasOwn(equationTitles,string(equation)))fail();
  return {equation:equation as SaturationEquation,resistivity:position(resistivity),porosity:modelSource(porosity),shale:modelSource(shale),from:typedText(from),to:typedText(to),
    values:fields<SaturationParameter,string>(defaultSaturation.values,values,typedText),water:fields(defaultSaturation.water,water,typedText),confirmed:flag(confirmed),...divisionOf(beds)};
}
export function readSaturationResult(value:unknown,file:LogSource|undefined):SaturationStored|undefined{
  const {fingerprint,result:stored,input:from}=record(value),result=record(stored),input=record(from),interval=record(input.interval),summary=record(result.summary),parameters=record(input.parameters),reasons=record(result.excludedCounts);
  if(!file||string(input.source)!==file.id)return undefined;
  const source=rowsOf(input,file);
  const start=position(input.start),{length}=list(result.saturation),equation=string(result.equation),shaly=equation==='simandoux';
  if(!Object.hasOwn(equationTitles,equation)||!resistivityCurves(source).some(option=>option.position===input.resistivity)||start+length>source.logs.depthsM.length||(input.shaleVolume!==undefined)!==shaly)fail();
  numbers(result.saturation,length,true);numbers(input.porosityValues,length,true);
  if(shaly)numbers(input.shaleVolume,length,true);
  if([modelSource(input.porosity),modelSource(input.shale)].includes('')||(input.shale==='none')===shaly)fail();
  numbers([interval.from,interval.to,result.used,result.aboveOne,summary.p10,summary.median,summary.p90,...parametersOf(equation as SaturationEquation).map(name=>parameters[name])],7+parametersOf(equation as SaturationEquation).length);
  numbers(Object.values(reasons),Object.keys(reasons).length);string(result.version);
  return {fingerprint:string(fingerprint,100),input:input as unknown as SaturationStored['input'],result:result as unknown as SaturationStored['result']};
}

export function readPermeability(value:unknown):PermeabilitySettings{
  const {equation,flow,roles,condition,limits,confirmed,subsets}=record(value),made=list(subsets).map(item=>string(item,200));
  // Files of the first release have no kind of permeability.
  const kind=flow===undefined?'':string(flow);
  if(!Object.hasOwn(permeabilityTitles,string(equation))||kind&&!Object.hasOwn(flowKinds,kind)||made.length>MAX_LIMITS+1)fail();
  return {equation:equation as PermeabilitySettings['equation'],flow:kind as PermeabilitySettings['flow'],roles:fields<PermeabilityRole,string>(defaultPermeability.roles,roles,item=>string(item)),condition:string(condition),limits:string(limits,1000),confirmed:flag(confirmed),subsets:made};
}
export function readPermeabilityResult(value:unknown,equation:PermeabilitySettings['equation']):PermeabilityStored{
  const {fingerprint,result:stored,refs,depths}=record(value),result=record(stored),names=list(refs).map(item=>string(item)),classes=list(result.classes),samples=list(result.samples);
  const scatter=(value:unknown)=>{if(value!==null){const {deviation,factor}=record(value);numbers([deviation,factor],2);}},line=(value:unknown)=>{for(const point of list(value))numbers(point,2);};
  if(samples.length!==names.length||classes.length<2||classes.length>MAX_LIMITS+1)fail();
  if((result.equation??'fzi')!==equation||result.permeabilityKind!=null&&!Object.hasOwn(flowKinds,string(result.permeabilityKind)))fail();
  numbers(depths,names.length,true);
  for(const item of samples){
    const sample=record(item);
    string(sample.sample);if(sample.well!==null)string(sample.well);
    numbers([sample.row,sample.porosity,sample.permeability,sample.value,sample.calculated],5);
    if(equation==='fzi')numbers([sample.rqi,sample.normalizedPorosity],2);
    if(position(sample.class)>=classes.length||record(classes[sample.class as number]).mean===null)fail();
  }
  for(const [index,item] of classes.entries()){
    const {from,to,count,few,mean,scatter:own,porosity,line:points}=record(item);
    position(count);flag(few);scatter(own);line(points);
    numbers([...index?[from]:[],...index<classes.length-1?[to]:[]],Number(index>0)+Number(index<classes.length-1));
    if(index===0&&from!==null||index===classes.length-1&&to!==null||(mean===null)!==(porosity===null))fail();
    if(mean!==null){numbers([mean],1);numbers(porosity,2);}
  }
  scatter(result.scatter);position(result.repeats);string(result.version);
  if(result.straight!==null){const straight=record(result.straight);numbers([straight.a,straight.b],2);scatter(straight.scatter);line(straight.line);}
  const reasons=record(result.excludedCounts);
  numbers(Object.values(reasons),Object.keys(reasons).length);
  return {fingerprint:string(fingerprint,100),refs:names,depths:depths as PermeabilityStored['depths'],result:result as unknown as PermeabilityStored['result']};
}

const classLimits=(value:unknown)=>{
  const {from,to}=record(value),given=[from,to].filter(item=>item!==null);
  numbers(given,given.length);
  return given.length?{from:from as number|null,to:to as number|null}:fail();
};
const coreWell=(value:unknown)=>{const link=value===undefined?undefined:record(value);return link&&{well:{sourceId:string(link.sourceId),wellField:string(link.wellField),well:string(link.well)}};};
const porosityKind=(value:unknown)=>value==='effective'||value==='total'?value:fail();
/** A text is kept as it was typed, whatever it says. A curve of the file that does not exist is an error of the project, a deleted model is not. */
export function readCalculator(value:unknown,source:LogSource|undefined):CalculatorSettings{
  const {language,text,inputs,results,last,beds,division}=record(value),end=position(last),numbered=(item:unknown)=>{const number=position(item);return number>0&&number<=end?number:fail();},unique=(items:readonly unknown[])=>{if(new Set(items).size!==items.length)fail();};
  if(!source)fail();
  const read={language:string(language,100),text:string(text),last:end,inputs:list(inputs).map((item):CalculatorInput=>{
    const {name,number,source:key,unit}=record(item),from=string(key,200),curve=/^curve:(\d+)$/.exec(from);
    if(curve?!source!.logs.curves.some(({position,values})=>position===Number(curve[1])&&values.length===source!.logs.depthsM.length):from&&keyModel(from)===undefined)fail();
    return {name:string(name),number:numbered(number),source:from,unit:string(unit,100)};
  }),results:list(results).map((item):CalculatorResult=>{const {name,number,quantity,unit}=record(item),kind=string(quantity,200);if(kind&&!quantityOf(kind))fail();return {name:string(name),number:numbered(number),quantity:kind,unit:string(unit,100)};}),...divisionOf(beds),...division!==undefined&&{division:string(division,200)}};
  if(end>maxNumber||[read.inputs,read.results].some(items=>items.length>maxEntries))fail();
  unique(read.inputs.map(({name})=>name));unique(read.results.map(({name})=>name));unique([...read.inputs,...read.results].map(({number})=>number));
  return read;
}
export function readPermeabilityLog(value:unknown):PermeabilityLogSettings{
  const {core,class:limits,porosity,pores,from,to,confirmed,well}=record(value);
  return {core:modelSource(core),class:limits===null?null:classLimits(limits),porosity:modelSource(porosity),pores:porosityKind(pores),from:typedText(from),to:typedText(to),confirmed:flag(confirmed),
    ...coreWell(well)};
}
export function readPermeabilityLogResult(value:unknown,source:LogSource|undefined):PermeabilityLogStored|undefined{
  const {fingerprint,result:stored,input:from}=record(value),result=record(stored),input=record(from),interval=record(input.interval),summary=record(result.summary),reasons=record(result.excludedCounts);
  if(string(input.source)!==source?.id)return undefined;
  const start=position(input.start),{length}=list(result.permeability),porosity=modelSource(input.porosity),curve=/^curve:(\d+)$/.exec(porosity);
  if(!Object.hasOwn(permeabilityTitles,string(result.equation))||start+length>source.logs.depthsM.length||curve&&!readyPorosity(source).some(option=>option.position===Number(curve[1]))||!porosity||porosity==='none'||position(input.number)>MAX_LIMITS)fail();
  numbers(result.permeability,length,true);numbers(input.porosityValues,length,true);numbers(input.classPorosity,2);classLimits(input.class);porosityKind(input.pores);modelSource(input.core);
  numbers([interval.from,interval.to,input.mean,result.used,result.belowClass,result.aboveClass,summary.p10,summary.median,summary.p90],9);
  // The depth plot takes its logarithmic scale from these.
  if(![summary.p10,summary.p90].every(item=>Number(item)>0))fail();
  numbers(Object.values(reasons),Object.keys(reasons).length);string(result.version);
  return {fingerprint:string(fingerprint,100),input:input as unknown as PermeabilityLogStored['input'],result:result as unknown as PermeabilityLogStored['result']};
}

const coreFit=(value:unknown)=>{const fit=value===undefined?undefined:record(value);return fit&&{fit:{field:string(fit.field),window:typedText(fit.window)}};};
const coreOrigin=(value:unknown)=>{const from=value===undefined?undefined:record(value);return from&&{fitted:{before:typedText(from.before),value:typedText(from.value),m:typedText(from.m),n:typedText(from.n),core:string(from.core),pairs:position(from.pairs)}};};
/** Points of the chart against core stand on logarithmic axes, so every value must be positive. */
function readFit(value:unknown):StoredFit{
  const fit=record(value),pairs=list(fit.pairs).map(record),positive=(numbers:unknown[])=>numbers.every(item=>Number.isFinite(item)&&Number(item)>0)||fail(),enough=fit.coefficient!==null;
  for(const {ref,depth,logDepth,core,calculated,count} of pairs){string(ref);numbers([depth,logDepth],2);positive([core,calculated,count]);}
  positive([fit.window]);
  if(enough)positive([fit.coefficient,fit.scatter]);else if(fit.scatter!==null||fit.correlation!==null)fail();
  if(fit.correlation!==null&&!(Math.abs(Number(fit.correlation))<=1)||enough!==(position(fit.places)>=5)||Number(fit.places)>pairs.length)fail();
  position(fit.unread);flag(fit.weak);string(fit.version);string(fit.source);string(fit.field);
  const reasons=record(fit.excludedCounts);numbers(Object.values(reasons),Object.keys(reasons).length);
  return fit as unknown as StoredFit;
}
const nmrSource=(value:unknown)=>{const input=string(value);return !input||input==='curves'||spectrumId(input)?input:fail();};
export function readNmr(value:unknown):NmrSettings{
  const {equation,input,porosity,bound,relaxation,basis,values,from,to,confirmed,well,fit,fitted}=record(value);
  if(!Object.hasOwn(nmrTitles,string(equation))||basis!==''&&!Object.hasOwn(nmrBases,string(basis)))fail();
  return {equation:equation as NmrSettings['equation'],input:nmrSource(input),porosity:position(porosity),bound:position(bound),relaxation:position(relaxation??0),basis:basis as NmrSettings['basis'],
    values:/** Files of the first version have no boundary. */fields<NmrParameter,string>(defaultNmr.values,{firstEdge:'',...record(values)},typedText),from:typedText(from),to:typedText(to),confirmed:flag(confirmed),...coreWell(well),...coreFit(fit),...coreOrigin(fitted)};
}
export function readNmrResult(value:unknown,source:LogSource|undefined):NmrStored|undefined{
  const {fingerprint,result:stored,input:from,fit}=record(value),result=record(stored),input=record(from),interval=record(input.interval),parameters=record(input.parameters),reasons=record(result.excludedCounts),sdr=result.equation==='sdr',means=record(sdr?result.means:result.fluids);
  if(string(input.source)!==source?.id)return undefined;
  const start=position(input.start),{length}=list(result.permeability),spectrum=spectrumId(nmrSource(input.from))!==undefined,positions=list(input.positions).map(position);
  if(!Object.hasOwn(nmrTitles,string(result.equation))||!Object.hasOwn(nmrBases,string(result.basis))||!input.from||start+length>source.logs.depthsM.length||positions.length<2||!positions.every(item=>item>0&&item<=source.logs.curves.length))fail();
  for(const series of [result.permeability,result.porosity,...sdr?[result.relaxation]:[result.bound,result.free]])numbers(series,length,true);
  numbers([interval.from,interval.to,parameters.coefficient,parameters.m,parameters.n,result.used],6);
  const summary=record(result.summary);
  for(const shares of [summary,...(sdr?['porosity','relaxation']:['bound','free']).map(name=>record(means[name]))])numbers([shares.p10,shares.median,shares.p90],3);
  // The depth plot takes its logarithmic scale from these.
  if(![summary.p10,summary.p90].every(item=>Number(item)>0))fail();
  if(sdr){
    if(spectrum&&result.basis!=='total'||!spectrum&&input.firstEdge!==undefined||input.cutoff!==undefined||input.clayCutoff!==undefined)fail();
    if(input.firstEdge!==undefined)numbers([input.firstEdge],1);
  }else if(spectrum){
    numbers([input.cutoff],1);
    if((input.clayCutoff!==undefined)!==(result.basis==='effective'))fail();
    if(input.clayCutoff!==undefined)numbers([input.clayCutoff],1);
    for(const bin of [result.dividedBin,result.dividedClayBin])if(bin!==null&&position(bin)>=positions.length)fail();
  }else if(input.cutoff!==undefined||input.clayCutoff!==undefined)fail();
  numbers(Object.values(reasons),Object.keys(reasons).length);string(result.version);
  return {fingerprint:string(fingerprint,100),...fit!==undefined&&{fit:readFit(fit)},input:input as unknown as NmrStored['input'],result:result as unknown as NmrStored['result']};
}

const oneOf=(known:object,value:unknown)=>value===''||Object.hasOwn(known,string(value))?value:fail();
const weightsOf=(value:unknown)=>value==='log'||value==='linear'?value:fail();
const relativeEquation=(value:unknown)=>Object.hasOwn(relativeTitles,string(value))?value as RelativeEquation:fail();
export function readRelative(value:unknown):RelativeSettings{
  const {equation,input,pair,reference,axis,roles,ends,weights,n1,n2,shapes,common,confirmed}=record(value);
  if(input!=='data'&&input!=='typed'||axis!==''&&axis!==1&&axis!==2)fail();
  return {equation:relativeEquation(equation),input:input as RelativeSettings['input'],pair:oneOf(phasePairs,pair) as PhasePair|'',reference:oneOf(references,reference) as Reference|'',axis:axis as RelativeSettings['axis'],
    roles:fields<RelativeRole,string>(defaultRelative.roles,roles,item=>string(item)),ends:fields<EndName,EndChoice>(defaultRelative.ends,ends,item=>{const {from,value}=record(item);return {from:string(from),value:typedText(value)};}),
    weights:weightsOf(weights),n1:typedText(n1),n2:typedText(n2),shapes:/** Files of the first version know only Corey. */shapes===undefined?defaultRelative.shapes:fields<LetName,string>(defaultRelative.shapes,shapes,typedText),common:/** The same. */common!==undefined&&flag(common),confirmed:flag(confirmed)};
}
export function readRelativeResult(value:unknown):RelativeStored{
  const {fingerprint,pair,reference,weights,result:stored,refs}=record(value),result=record(stored),names=list(refs).map(item=>string(item)),curves=list(result.curves).map(record),points=list(result.points).map(record);
  const shapes=shapeNames[relativeEquation(result.equation)],isLet=result.equation==='let',pairOf=(value:unknown)=>{const {log,linear}=record(value);numbers([log,linear],2);};
  string(result.version);oneOf(references,reference);weightsOf(weights);
  if(!pair||!oneOf(phasePairs,pair)||points.length!==names.length||!curves.some(curve=>curve.shape!==null))fail();
  for(const curve of curves){
    if(curve.phase!==1&&curve.phase!==2)fail();
    if(points.length){
      string(curve.sample);for(const name of [curve.experiment,curve.branch,curve.reason])if(name!==null)string(name);
      for(const count of [curve.points,curve.zeros,curve.aboveOne,curve.wrongWay])position(count);
      list(curve.bound).map(item=>string(item));numbers(curve.shifted,2,true);
    }
    for(const point of list(curve.line))numbers(point,2);
    numbers([curve.s1r,curve.s2r,curve.end],3,true);
    if(curve.shape===null){if(typeof curve.reason!=='string')fail();continue;}
    const shape=record(curve.shape);
    numbers([...shapes.map(name=>shape[name]),curve.s1r,curve.s2r,curve.end],shapes.length+3);
    if(!points.length)continue;
    pairOf(curve.errors);
    // Results of the first version have no errors with the number of parameters.
    if(isLet||curve.adjusted!==undefined)pairOf(curve.adjusted);
    if(curve.loose!==undefined)list(curve.loose).map(item=>string(item));
    if(!isLet)continue;
    const rival=record(curve.rival);
    pairOf(rival.errors);pairOf(rival.adjusted);numbers([record(rival.shape).n,rival.chance],2);flag(rival.clear);
    for(const point of list(rival.line))numbers(point,2);
  }
  for(const point of points){
    position(point.row);numbers([point.s1,point.share,point.kr],3);numbers([point.calculated],1,true);flag(point.fitted);
    if(result.common!==undefined)numbers([point.common,point.predicted],2,true);
    if(position(point.curve)>=curves.length||curves[point.curve as number].phase!==point.phase)fail();
  }
  for(const group of result.common===undefined?[]:list(result.common).map(record)){
    if(group.phase!==1&&group.phase!==2||group.branch!==null&&typeof group.branch!=='string')fail();
    for(const count of [group.samples,group.experiments,group.points])position(count);
    if(group.shape===null){string(group.reason);continue;}
    const fit=(value:unknown)=>{const shape=record(value);numbers(shapes.map(name=>shape[name]),shapes.length);};
    fit(group.shape);pairOf(group.errors);pairOf(group.own);pairOf(group.check);
    for(const names of [group.bound,group.loose])list(names).map(item=>string(item));
    for(const held of list(group.held).map(record)){string(held.sample);fit(held.shape);pairOf(held.errors);}
    for(const point of list(group.line))numbers(point,2);
  }
  const reasons=record(result.excludedCounts);
  numbers(Object.values(reasons),Object.keys(reasons).length);
  return {fingerprint:string(fingerprint,100),pair:pair as PhasePair,reference:reference as Reference|'',weights:weightsOf(weights),refs:names,result:result as unknown as RelativeStored['result']};
}

export function readJoint(value:unknown):JointSettings{
  const {curves,errors,properties,mineral,check,core,resistivity,water,limit,resistivityError,largeMisfit,from,to,confirmed}=record(value),given=record(properties),texts=(start:Readonly<Record<JointLog,string>>,item:unknown)=>fields<JointLog,string>(start,item,typedText);
  return {curves:fields<JointLog,number>(defaultJoint.curves,curves,position),errors:texts(defaultJoint.errors,errors),properties:Object.fromEntries(jointComponents.map(component=>[component,/** Files of the first version know one rock. */component==='mineral'&&given.mineral===undefined?defaultJoint.properties.mineral:texts(defaultJoint.properties[component],given[component])])) as JointSettings['properties'],mineral:mineral!==undefined&&flag(mineral),check:check!==undefined&&flag(check),...coreChoice(core),
    resistivity:position(resistivity),water:fields<SaturationParameter,string>(defaultJoint.water,water,typedText),limit:flag(limit),resistivityError:typedText(resistivityError),largeMisfit:typedText(largeMisfit),from:typedText(from),to:typedText(to),confirmed:flag(confirmed)};
}
export function readJointResult(value:unknown,source:LogSource|undefined):JointStored|undefined{
  const {fingerprint,result:stored,input:from}=record(value),result=record(stored),input=record(from),interval=record(input.interval),summary=record(result.summary),curves=record(input.curves),calculated=record(result.calculated),errors=record(result.errors),uncertainties=record(input.uncertainties),properties=record(input.properties);
  if(string(input.source)!==source?.id)return undefined;
  const start=position(input.start),{length}=list(result.rock),used=jointLogNames.filter(log=>curves[log]!==undefined),two=properties.mineral!==undefined,spare=used.length>neededFor(two),positive=(values:unknown[])=>values.every(item=>Number.isFinite(item)&&Number(item)>0)||fail();
  if(used.length<neededFor(two)||two!==(result.mineral!=null)||Object.keys(curves).length!==used.length||start+length>source.logs.depthsM.length||!used.every(log=>jointCurves(source,log).some(option=>option.position===curves[log])))fail();
  for(const series of [result.rock,result.shaleVolume,result.porosity,...used.map(log=>calculated[log])])numbers(series,length,true);
  positive([input.largeMisfit,...used.map(log=>uncertainties[log])]);
  numbers([interval.from,interval.to,result.used,result.boundary,record(result.uncertainties).shaleVolume,record(result.uncertainties).porosity,...used.map(log=>errors[log])],6+used.length);
  for(const component of usedComponents({mineral:two})){const own=record(properties[component]);numbers(used.filter(log=>asked(component,log)).map(log=>own[log]),used.filter(log=>asked(component,log)).length);}
  const shares=(value:unknown)=>{const {p10,median,p90}=record(value);numbers([p10,median,p90],3);};
  shares(summary.shaleVolume);shares(summary.porosity);
  if(spare){numbers(result.misfit,length,true);numbers([result.largeMisfit],1);shares(summary.misfit);if(!used.some(log=>log===result.worst))fail();}
  else if(result.misfit!==null||result.largeMisfit!==null||result.worst!==null)fail();
  if(two){numbers(result.mineral,length,true);numbers([record(result.uncertainties).mineral],1);shares(summary.mineral);}
  for(const item of result.checks===undefined?[]:spare?list(result.checks).map(record):fail()){
    if(!used.some(log=>log===item.log))fail();
    if(item.predicted===null)continue;
    numbers(item.predicted,length,true);position(item.used);if(item.difference!==null)shares(item.difference);
  }
  const electric=input.resistivity===undefined?undefined:record(input.resistivity);
  if((result.saturation!==undefined)!==!!electric)fail();
  if(electric){
    const parameters=record(electric.parameters),limited=flag(electric.limit);
    if(!resistivityCurves(source).some(option=>option.position===electric.position))fail();
    positive([...Object.keys(defaultJoint.water).map(name=>parameters[name]),...limited?[electric.uncertainty]:[]]);
    numbers(result.saturation,length,true);numbers([result.aboveOne],1);if(summary.saturation!==null)shares(summary.saturation);
    const waterless=record(result.saturationExcludedCounts);numbers(Object.values(waterless),Object.keys(waterless).length);
    if(limited!==(result.porosityWithoutLimit!==undefined))fail();
    if(limited){numbers(result.porosityWithoutLimit,length,true);numbers([result.limited],1);shares(summary.porosityWithoutLimit);}
  }
  const reasons=record(result.excludedCounts);
  numbers(Object.values(reasons),Object.keys(reasons).length);string(result.version);
  return {fingerprint:string(fingerprint,100),input:input as unknown as JointStored['input'],result:{...result,mineral:result.mineral??null} as unknown as JointStored['result']};
}
