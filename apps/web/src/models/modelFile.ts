import {leverettForms,fluidSystems,roles} from './leverettModel.ts';
import type {LeverettSettings,ModelResult,Phase} from './leverettModel.ts';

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
