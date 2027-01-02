import {unitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef} from '../../../../src/geolab/identity.ts';
import type {RowRef} from '../../../../src/geolab/identity.ts';
import type {LeverettForm} from '../adapters/compute/leverett.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import russian from '../ru.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {leverettForms} from './leverettModel.ts';
import type {ModelResult} from './leverettModel.ts';

export const formTitles:Record<LeverettForm,string>={power:'Power law',threshold:'With entry threshold',smooth:'Smooth',piecewise:'Piecewise'};
/** Lines differ by color and by dashes. */
export const formStyles:Record<LeverettForm,{color:string;dash:number[]}>={power:{color:'#b4480f',dash:[8,5]},threshold:{color:'#1d5fbf',dash:[]},
  smooth:{color:'#7a3fb0',dash:[2,4]},piecewise:{color:'#047857',dash:[9,4,2,4]}};
/** A line over the points of a crossplot, in the units of its columns. */
export type PlotLine={id:string;name:string;color:string;dash:readonly number[];/** The points of this name have the color of the line, so the legend does not repeat it. */series?:string;/** Columns of the axes. */x:number;y:number;points:readonly (readonly [number,number])[]};
/** Tables of a result: a row for every step, for every step of every form, and for every sample. */
export type ModelPart='steps'|'forms'|'samples';
type Translate=(text:string)=>string;
/** Numbers of the fields never change, so charts keep their axes. */
const stepFields=['Sample','Porosity [%]','Permeability [mD]','Capillary pressure [kPa]','Wetting phase saturation [%]','J-function'];
const formFields=['Sample','Form of the curve','Porosity [%]','Permeability [mD]','J-function','Measured saturation [%]','Calculated saturation [%]','Residual, percentage points'];
const sampleFields=['Sample','Steps','Porosity [%]','Permeability [mD]'];
const units:Record<string,{quantity:string;unit:string}>={'Porosity [%]':{quantity:'porosity_fraction',unit:'%'},'Permeability [mD]':{quantity:'absolute_permeability_m2',unit:'mD'},
  'Capillary pressure [kPa]':{quantity:'capillary_pressure_pa',unit:'kPa'}};
const MD=unitFactor('absolute_permeability_m2','mD')!;
const text=(value:number)=>String(Number(value.toPrecision(10)));

/** Sample of every used step. Core keeps the steps of a sample together. */
function samplesOf({result}:ModelResult){return result.samples.flatMap(sample=>Array.from({length:sample.steps},()=>sample));}

export function modelTable(model:string,name:string,part:ModelPart,stored:ModelResult,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  const {result,refs}=stored,id=modelSourceId(model,part),source=localSourceRef(id),forms=result.forms;
  const table=(fields:readonly string[],numbers:readonly number[],rows:string[][],rowRefs:readonly string[]):IdentifiedTable=>({id,name,decimal:'.',
    // The unit stands outside the message, and one message can name two columns.
    table:{headers:fields.map(field=>field.replace(/^[^[]+/,part=>t(part.trim())+(field.includes('[')?' ':''))),rows},
    units:Object.fromEntries(fields.flatMap((field,index)=>units[field]?[[index,units[field]]]:[])),
    identity:{source,rows:rowRefs as RowRef[],fields:numbers.map(number=>fieldRef(source,number)),ordinals:rows.map((_,index)=>String(index+1)),checksum:null,parsing:{}}});
  const all=(fields:readonly string[])=>fields.map((_,index)=>index);
  const line=(form:LeverettForm,id:string,x:number,y:number,points:PlotLine['points']):PlotLine=>({id,name:t(formTitles[form]),...formStyles[form],x,y,points});
  if(part==='samples'){
    const predicted=result.prediction?.forms.map(form=>({form:form.form,errors:new Map(form.errors.samples.map(item=>[item.sample,item.rmse]))}))??[];
    const errors=forms.map(form=>new Map(form.errors.samples.map(item=>[item.sample,item])));
    let step=0;
    const first=result.samples.map(sample=>{const ref=refs[step];step+=sample.steps;return ref;});
    return {lines:[],table:table([...sampleFields,...forms.flatMap(({form})=>[t(formTitles[form])+': RMSE',t(formTitles[form])+': '+t('bias')]),...predicted.map(({form})=>t(formTitles[form])+': '+t('prediction RMSE'))],
      [...all(sampleFields),...forms.flatMap(({form})=>[0,1].map(offset=>sampleFields.length+leverettForms.indexOf(form)*2+offset)),...predicted.map(({form})=>sampleFields.length+leverettForms.length*2+leverettForms.indexOf(form))],
      result.samples.map(({sample,steps,porosity,permeability})=>[sample,String(steps),text(porosity*100),text(permeability/MD),
        ...errors.flatMap(found=>{const item=found.get(sample);return item?[(item.rmse*100).toFixed(2),(item.bias*100).toFixed(2)]:['',''];}),...predicted.map(form=>{const value=form.errors.get(sample);return value===undefined?'':(value*100).toFixed(2);})]),first)};
  }
  const samples=samplesOf(stored);
  if(part==='steps'){
    const shown=forms[0];
    return {table:table(stepFields,all(stepFields),samples.map(({sample,porosity,permeability,pressurePerJ},index)=>
      [sample,text(porosity*100),text(permeability/MD),text(result.J[index]*pressurePerJ/1000),text(result.saturation[index]*100),text(result.J[index])]),refs),
    lines:[...forms.map(({form,line:points})=>line(form,'line:'+form,4,5,points.map(([j,s])=>[s*100,j]))),
      // A line for every sample and every form would hide the points, so the first chosen form is drawn.
      ...result.samples.map(({sample,pressurePerJ})=>line(shown.form,'curve:'+sample,4,3,shown.line.map(([j,s])=>[s*100,j*pressurePerJ/1000])))]};
  }
  const rows:string[][]=[],rowRefs:string[]=[];
  for(const {form,predicted} of forms)for(const [index,{sample,porosity,permeability}] of samples.entries()){
    const value=predicted[index],measured=result.saturation[index];
    rows.push([sample,t(formTitles[form]),text(porosity*100),text(permeability/MD),text(result.J[index]),text(measured*100),
      value===null?'':text(value*100),value===null?'':text((value-measured)*100)]);
    rowRefs.push(refs[index]);
  }
  const k=result.samples.map(sample=>sample.permeability/MD),gray={color:'#6b7280',dash:[]};
  return {table:table(formFields,all(formFields),rows,rowRefs),lines:[{id:'equal',name:t('Exact match'),...gray,x:5,y:6,points:[[0,0],[100,100]]},
    {id:'zero',name:t('Exact match'),...gray,x:3,y:7,points:[[Math.min(...k)/2,0],[Math.max(...k)*2,0]]}]};
}

export type ModelChart={title:string;kind:ChartKind;part:ModelPart;x?:number;y?:number;logX?:boolean;logY?:boolean;byForm?:boolean};
export const leverettCharts:readonly ModelChart[]=[
  {title:'J and saturation',kind:'crossplot',part:'steps',x:4,y:5,logY:true},
  {title:'Pressure and saturation',kind:'crossplot',part:'steps',x:4,y:3,logY:true},
  {title:'Calculated and measured',kind:'crossplot',part:'forms',x:5,y:6,byForm:true},
  {title:'Residuals and permeability',kind:'crossplot',part:'forms',x:3,y:7,logX:true,byForm:true},
  {title:'Errors by sample',kind:'table',part:'samples'},
];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function chartSettings(model:string,{part,x,y,logX=false,logY=false,byForm}:ModelChart):KeptSettings{
  const kept:KeptSettings=new Map();
  if(x===undefined||y===undefined)return kept;
  const source=localSourceRef(modelSourceId(model,part)),names=part==='steps'?stepFields:formFields;
  const field=(index:number)=>({field:fieldRef(source,index),name:names[index]});
  kept.set('axes',{x:field(x).field,y:field(y).field,logX,logY});
  kept.set('axisNames',[field(x),field(y)]);
  kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
  if(byForm){
    kept.set('table:group',field(1));
    // Colors stay when the language is switched.
    kept.set('seriesStyles',leverettForms.flatMap(form=>[formTitles[form],russian[formTitles[form]]].map(name=>[JSON.stringify([1,name]),{color:formStyles[form].color,label:name}])));
  }
  return kept;
}
