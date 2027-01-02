import {calculateCurves,commonPlaces,isInputName,languageVersion,readFormula} from '../../../../src/geolab/curve_formula.ts';
import type {Beds,Formula} from '../../../../src/geolab/curve_formula.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import {applyRule,displayUnits,logUnit,unitConversion,unitLabel,usualQuantity} from '../../../../src/geolab/units/dictionary.ts';
import type {UnitRule} from '../../../../src/geolab/units/dictionary.ts';
import {curveView,maxTracks,trackColors} from '../logs/trackModel.ts';
import type {Track} from '../logs/trackModel.ts';
import type {LogSource} from '../logs/logSource.ts';
import {cellText} from '../models/logTable.ts';
import type {NewColumn} from '../picking/readings.ts';
import type {Translate} from '../models/logTable.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import type {ChartKind} from '../workspace/screens.ts';

/** A name of the formula that takes a curve. */
export type CalculatorInput={name:string;/** Belongs to its column in tables and is never given again. */number:number;
  /** `curve:` and the position in the file, or `model:`, the model and the position among its curves. Empty until it is chosen. */source:string;
  /** Unit of the formula. Empty takes the numbers as they are. */unit:string};
/** A line of the formula. It keeps its number while it is renamed, so tracks and other calculations follow it. */
export type CalculatorResult={name:string;number:number;/** Empty when the author did not declare it. */quantity:string;unit:string};
export type CalculatorSettings={language:string;text:string;inputs:readonly CalculatorInput[];results:readonly CalculatorResult[];/** Last number that was given. */last:number;
  /** Division whose readings are calculated instead of depths. */beds?:string;/** Division that the functions of a bed read. Only for depths. */division?:string};
export const emptyCalculator:CalculatorSettings={language:languageVersion,text:'',inputs:[],results:[],last:0};
/** More than a formula of 200 lines can name. */
export const maxEntries=1000;
/** Every number is a place for a curve. */
export const maxNumber=100_000;

/** A curve that an input can take. */
export type InputCurve={key:string;name:string;/** As the curve keeps it: show it with `unitLabel`. */unit:string;/** Declared, or the one that says how to convert the unit. */quantity:string;declared:boolean;/** Name of the model that calculated the curve. */model?:string};
export type CalculatorCurves={/** In the order of the file, then of models. */options:readonly InputCurve[];/** Curves that would close a circle, with the names of its members. */circular:ReadonlyMap<string,string>};
/** What stands behind a chosen source. */
export type Supplied={curve?:InputCurve;values?:Float64Array;/** The source is going to be calculated again. */outdated?:boolean;/** Why there are no values. */problem?:string;
  /** Depths after matching, when they are not those of the file. */places?:Float64Array;/** Column that the division lacks. */unread?:NewColumn;/** Beds whose value a person chose. */manual?:readonly number[]};

/** Shares and permeability have one unit for several quantities, and the numbers convert alike. */
const alike=['porosity_fraction','absolute_permeability_m2'];
const measureOf=(quantity:string|undefined,unit:string)=>quantity&&logUnit(quantity,unit)!==undefined?quantity:usualQuantity(unit)??alike.find(item=>logUnit(item,unit)!==undefined)??'';
export const curveKey=(position:number)=>'curve:'+position,modelKey=(model:string,position:number)=>'model:'+model+':'+position;
/** Model of an input, or undefined for a curve of the file. */
export const keyModel=(key:string)=>/^model:(.+):\d+$/.exec(key)?.[1];
export const describeCurve=(key:string,name:string,unit:string,quantity:string|undefined,model?:string):InputCurve=>({key,name,unit,quantity:measureOf(quantity,unit),declared:!!quantity,...model!==undefined&&{model}});
/** Curves that stand on the depths of the file. Columns of array tools do not. */
export const inputCurves=(log:LogSource,depths:number,keyOf:(position:number)=>string,model?:string):InputCurve[]=>log.logs.curves.flatMap(({position,name,unit,values})=>
  values.length===depths&&name?[describeCurve(keyOf(position),name,unit,log.quantities[position],model)]:[]);
/** Units in which a formula can read the curve. Empty when the unit is not known. */
export const inputUnits=({quantity,unit}:Pick<InputCurve,'quantity'|'unit'>)=>{
  const own=quantity&&logUnit(quantity,unit);
  return own?[...new Set([own,...displayUnits(quantity)])]:[];
};
export const ruleOf=({quantity,unit}:Pick<InputCurve,'quantity'|'unit'>,wanted:string):UnitRule|undefined=>{
  const own=quantity&&logUnit(quantity,unit);
  return own&&wanted?unitConversion(quantity,own,wanted):undefined;
};

/** Names of curves that a formula cannot hold as they are. */
export function formulaName(name:string){
  const plain=name.trim().replace(/[^0-9A-Za-zА-Яа-яЁё_]+/g,'_').replace(/^(?=[0-9])/,'_');
  return isInputName(plain)?plain:isInputName(plain+'_')?plain+'_':'x';
}
const latin:Record<string,string>={а:'a',в:'b',е:'e',ё:'e',к:'k',м:'m',н:'h',о:'o',р:'p',с:'c',т:'t',у:'y',х:'x'};
/** Equal for names that look the same: letters of two alphabets and of two cases. */
const look=(name:string)=>[...formulaName(name).toLowerCase()].map(letter=>latin[letter]??letter).join('');
/** The only curve with this name. Several ones are for the person to choose from. */
export function namedCurve(name:string,options:readonly InputCurve[]){
  const found=options.filter(option=>option.name===name||formulaName(option.name)===name);
  return found.length===1?found[0]:undefined;
}
/** The only curve whose name differs in case or in letters of another alphabet. */
export function similarCurve(name:string,options:readonly InputCurve[]){
  const own=look(name),found=options.some(option=>formulaName(option.name)===name)?[]:options.filter(option=>look(option.name)===own);
  return found.length===1?found[0]:undefined;
}

/** A new source keeps the unit of the formula when the curve can be read in it. */
export const chooseSource=(input:CalculatorInput,curve:InputCurve|undefined):CalculatorInput=>{
  const units=curve?inputUnits(curve):[];
  return {...input,source:curve?.key??'',unit:units.includes(input.unit)||curve&&ruleOf(curve,input.unit)?input.unit:units[0]??''};
};
const parsed=new Map<string,Formula>();
/** Reads a text once while it is in use. */
export function formulaOf(text:string):Formula{
  const known=parsed.get(text)??readFormula(text);
  parsed.delete(text);parsed.set(text,known);
  if(parsed.size>64)parsed.delete(parsed.keys().next().value!);
  return known;
}
/** Sources that the text really uses. */
export const usedSources=({text,inputs}:CalculatorSettings)=>{const names=formulaOf(text).inputs;return [...new Set(inputs.filter(({name,source})=>source&&names.includes(name)).map(({source})=>source))];};
/** Models that the calculation reads. */
export const calculatorModels=(settings:CalculatorSettings)=>[...new Set(usedSources(settings).flatMap(key=>keyModel(key)??[]))];
type Named={name:string};
/** Keeps entries by name. A name that gives way to one new name was renamed. */
function follow<Entry extends Named>(entries:readonly Entry[],before:readonly string[],now:readonly string[],make:(name:string)=>Entry):Entry[]{
  const known=new Set(entries.map(({name})=>name)),gone=before.filter(name=>!now.includes(name)),fresh=now.filter(name=>!known.has(name)),renamed=gone.length===1&&fresh.length===1&&known.has(gone[0]);
  return renamed?entries.map(entry=>entry.name===gone[0]?{...entry,name:fresh[0]}:entry):[...entries,...fresh.map(make)];
}
/** Names of lines, broken ones too. */
const lineNames=({lines,errors}:Formula,text:string)=>{
  const rows=text.split('\n'),found=new Map(lines.map(({name,line})=>[line,name]));
  for(const {line,code} of errors){const name=code==='repeated'||code==='reserved'?undefined:/^\s*([^\s=]+)\s*=(?!=)/.exec(rows[line-1]??'')?.[1];if(name&&isInputName(name))found.set(line,name);}
  return [...found].sort(([a],[b])=>a-b).map(([,name])=>name);
};
/** Takes a new text. Lines and inputs keep what was chosen for them, and a clear new input gets its curve. */
export function changeText(settings:CalculatorSettings,text:string,{options,circular}:CalculatorCurves):CalculatorSettings{
  const before=formulaOf(settings.text),now=formulaOf(text),free=options.filter(({key})=>!circular.has(key));
  const words=new Set(text.replace(/#.*/g,'').match(/[0-9A-Za-zА-Яа-яЁё_]+/g));
  let {last}=settings;
  const results=follow(settings.results,lineNames(before,settings.text),lineNames(now,text),name=>({name,number:++last,quantity:'',unit:''}));
  const inputs=[...settings.inputs,...now.inputs.filter(name=>!settings.inputs.some(input=>input.name===name)).map(name=>({name,number:++last,source:'',unit:''}))]
    .map(input=>now.inputs.includes(input.name)&&(!input.source||circular.has(input.source))?chooseSource(input,namedCurve(input.name,free)):input)
    // A line with a mistake names no inputs for a while, but their words still stand in it.
    .filter(input=>words.has(input.name));
  return {...settings,text,inputs:inputs.slice(-maxEntries),results:results.slice(-maxEntries),last};
}
/** Puts a curve into the text and binds its name. `at` is the place of the cursor after it. */
export function insertCurve(settings:CalculatorSettings,text:string,from:number,to:number,curve:InputCurve,curves:CalculatorCurves){
  const lines=new Set(lineNames(formulaOf(text),text)),base=formulaName(curve.name),free=(name:string)=>!lines.has(name)&&settings.inputs.every(input=>input.name!==name||input.source===curve.key||!input.source);
  let name=base;
  for(let suffix=2;!free(name);suffix++)name=base+'_'+suffix;
  const next=text.slice(0,from)+name+text.slice(to),{inputs,last,...rest}=changeText(settings,next,curves),known=inputs.find(input=>input.name===name);
  return {at:from+name.length,settings:{...rest,last:known?last:last+1,inputs:known?inputs.map(input=>input===known?chooseSource(input,curve):input):[...inputs,chooseSource({name,number:last+1,source:'',unit:''},curve)]}};
}
/** A line without mistakes calls a function of a bed. */
export const readsBeds=(text:string)=>formulaOf(text).lines.some(({beds})=>beds);
/** Another file: curves are found by the names they had, models and beds belong to the former file. */
export const moveCalculator=({beds:_,division:__,...settings}:CalculatorSettings,from:readonly InputCurve[],to:readonly InputCurve[]):CalculatorSettings=>({...settings,inputs:settings.inputs.map(input=>{
  const name=keyModel(input.source)===undefined?from.find(({key})=>key===input.source)?.name:undefined;
  return chooseSource(input,name===undefined?namedCurve(input.name,to):namedCurve(name,to));
})});

export type CalculatorInputState=CalculatorInput&Supplied&{/** Numbers without a known unit. */plain:boolean};
export type CalculatorLine=CalculatorResult&{line:number;values:Float64Array;missing:number;failed:number;/** Depths without a value that lie in no bed. */outside:number;/** The line itself has a function of a bed. */bedded:boolean;count:number;min:number;max:number};
export type Calculation={formula:Formula;inputs:readonly CalculatorInputState[];/** Calculated lines in the order of the text. */lines:readonly CalculatorLine[];/** Lines that wait for an input, with the names of inputs. */waiting:readonly {name:string;line:number;inputs:readonly string[]}[];
  /** Lines that have their inputs and still cannot be calculated. */stopped:readonly {name:string;line:number;problem:string;names:readonly string[]}[];/** An input is going to change. */outdated:boolean};

export function calculate(depths:Float64Array,{text,inputs,results,beds:rows}:CalculatorSettings,supply:(source:string)=>Supplied,/** Beds of the chosen division. Depths that a match has moved come with the inputs. */division?:Omit<Beds,'moved'>):Calculation{
  const formula=formulaOf(text),states=formula.inputs.map((name):CalculatorInputState=>{
    const input=inputs.find(item=>item.name===name)??{name,number:0,source:'',unit:''},{values,...found}=input.source?supply(input.source):{} as Supplied,{curve}=found,rule=curve&&ruleOf(curve,input.unit);
    return {...input,...found,plain:!!curve&&!curve.quantity,values:values&&rule&&(rule.factor!==1||rule.offset)?values.map(value=>applyRule(value,rule)):values};
  });
  const given=new Map(states.flatMap(({name,values})=>values?[[name,values]]:[]));
  const beds=division&&{...division,moved:new Map(states.flatMap(({name,places})=>places?[[name,places]]:[]))};
  const lines=calculateCurves(formula,given,depths,beds).map((found):CalculatorLine=>{
    const own=results.find(({name})=>name===found.name)??{name:found.name,number:0,quantity:'',unit:''};
    let count=0,min=Infinity,max=-Infinity;
    for(const value of found.values)if(!Number.isNaN(value)){count++;if(value<min)min=value;if(value>max)max=value;}
    const {line,beds:bedded}=formula.lines.find(({name})=>name===found.name)!;
    return {...found,...own,line,bedded,count,min,max};
  });
  const waiting=formula.lines.flatMap(({name,line,inputs})=>{const wanted=inputs.filter(input=>!given.has(input));return wanted.length?[{name,line,inputs:wanted}]:[];});
  const done=new Set(lines.map(({name})=>name)),stopped=formula.lines.flatMap(item=>{
    const {name,line,inputs,steps}=item;
    if(done.has(name)||waiting.some(other=>other.name===name))return [];
    const behind=steps.flatMap(step=>step[0]==='name'&&formula.lines.some(other=>other.name===step[1])&&!done.has(step[1])?[step[1]]:[]);
    return [{name,line,names:behind.length?[...new Set(behind)]:inputs,problem:behind.length?'{name} waits for: {names}.':rows!==undefined?'{name} is not calculated: functions of a bed read its samples, and here a bed already has one value.':
      !beds?'{name} is not calculated: choose the division into beds for functions of a bed.':!commonPlaces(item,depths,beds)?'{name} is not calculated: the depth match moves {names} differently, so one depth of the file means several depths of the section.':'{name} is not calculated.'}];
  });
  return {formula,inputs:states,lines,waiting,stopped,outdated:states.some(state=>!!state.outdated)};
}

/** Spellings that LAS files and their readers know. */
const spellings:Record<string,string>={'g/cm³':'g/cm3','kg/m³':'kg/m3','Ω·m':'ohm.m','°':'deg'};
export const resultUnit=(quantity:string,unit:string)=>quantity&&logUnit(quantity,unit)===undefined?spellings[unit]??unit:unit;
/** Units that a curve of a log can keep with this quantity. */
export const resultUnits=(quantity:string)=>displayUnits(quantity).filter(unit=>logUnit(quantity,resultUnit(quantity,unit))!==undefined);
/** Says whether values were averaged before or after the formula. */
export const orders={readings:'readings of beds first, then the formula',depths:'the formula by depth first, then one value for a bed'} as const;
/** Results as curves of the well, in the rows of their inputs. A line that is not calculated now keeps its place, so nothing else takes its number. */
export function calculatorLog(model:string,name:string,source:LogSource,{results,last,text,beds}:CalculatorSettings,{lines}:Calculation,t:Translate):LogSource{
  const nothing=new Float64Array(source.logs.depthsM.length).fill(NaN),rows=text.split('\n');
  const curves=Array.from({length:last},(_,index)=>{
    const position=index+1,line=lines.find(item=>item.number===position),own=results.find(item=>item.number===position);
    return {position,name:own?.name??'',unit:own?resultUnit(own.quantity,own.unit):'',description:line?rows[line.line-1].split('#')[0].trim().slice(0,200)+(beds!==undefined?' · '+t(orders.readings):line.bedded?' · '+t(orders.depths):''):'',values:line?.values??nothing,shape:[1],origin:'derived' as const};
  });
  return {id:'model:'+model+':log',name,fileName:source.fileName,checksum:'',spectra:[],images:[],logs:{...source.logs,curves},
    quantities:Object.fromEntries(results.flatMap(({number,quantity,unit})=>quantity&&logUnit(quantity,resultUnit(quantity,unit))!==undefined?[[number,quantity]]:[]))};
}

/** Fields of beds stand beyond all numbers of lines and inputs. */
export const bedFields=maxNumber+1,handField=maxNumber+6;
type Column={name:string;number:number;values?:Float64Array;unit:string;quantity:string};
/** Columns of the table after the depth. A line with a mistake keeps an empty one, so charts do not lose their axes while it is typed. */
const columnsOf=(settings:CalculatorSettings,{formula,inputs,lines}:Calculation):Column[]=>[...settings.inputs.filter(({source})=>source).map(({name,number,unit})=>{const own=inputs.find(item=>item.name===name);return {name,number,values:own?.values,unit:unit||own?.curve?.unit||'',quantity:unit&&own?.curve?.quantity||''};}),
  ...lineNames(formula,settings.text).flatMap(name=>lines.find(line=>line.name===name)??settings.results.find(result=>result.name===name)??[])];
/** Depths with a value of any input or line, or all beds. Rows are those of the file, so a selection is seen on its depth tracks. */
export function calculatorTable(model:string,name:string,source:LogSource,settings:CalculatorSettings,calculation:Calculation,t:Translate):IdentifiedTable{
  const id='model:'+model+':curves',own=localSourceRef(id),log=localSourceRef(source.id),columns=columnsOf(settings,calculation),{depthsM}=source.logs,ordinals:string[]=[],rows:string[][]=[],{beds}=source;
  const byHand=beds?calculation.inputs.filter(({manual})=>manual?.length):[];
  for(let index=0;index<depthsM.length;index++){
    if(!beds&&columns.every(({values})=>!values||Number.isNaN(values[index])))continue;
    ordinals.push(String(index+1));
    rows.push([cellText(depthsM[index]),...columns.map(({values})=>values?cellText(values[index]):''),...byHand.length?[byHand.filter(({manual})=>manual!.includes(index)).map(({name})=>name).join(', ')]:[]]);
  }
  return {id,name,decimal:'.',table:{headers:[t('Depth')+' [m]',...columns.map(({name,unit})=>name+(unit?' ['+unitLabel(unit)+']':'')),...byHand.length?[t('Set by hand')]:[]],rows},
    units:{0:{quantity:'depth_m',unit:'m'},...Object.fromEntries(columns.flatMap(({quantity,unit},index)=>quantity?[[index+1,{quantity,unit}]]:[]))},
    identity:{source:own,rows:ordinals.map(ordinal=>rowRef(log,ordinal)),fields:[0,...columns.map(({number})=>number),...byHand.length?[handField]:[]].map(number=>fieldRef(own,number)),ordinals,checksum:null,parsing:{}}};
}

export type CalculatorChart={title:string;kind:ChartKind;part:'curves'|'log'};
export const calculatorCharts:readonly CalculatorChart[]=[{title:'Depth plot',kind:'tracks',part:'log'},{title:'Table of values',kind:'table',part:'curves'},{title:'Crossplot',kind:'crossplot',part:'curves'},{title:'Histogram',kind:'histogram',part:'curves'}];
/** Round numbers around the values, so that the ends of a narrow track can be read. */
function roundScale({left,right,log}:Track['curves'][number]['scale']){
  const step=10**(Math.floor(Math.log10(right-left))-1),near=(value:number)=>Number(value.toPrecision(10));
  return {left:near(Math.floor(left/step)*step),right:near(Math.ceil(right/step)*step),log};
}
/** More tracks leave no room for their titles. Others are added in the settings of the chart. */
const firstTracks=Math.min(6,maxTracks);
/** Inputs first, then lines on tracks of their own. */
export function calculatorChartSettings({kind}:CalculatorChart,log:LogSource,{lines,inputs}:Calculation,find:(key:string)=>{log:LogSource;position:number}|undefined):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind!=='tracks')return kept;
  const track=(source:LogSource,position:number,index:number):Track=>({id:crypto.randomUUID(),core:[],curves:[curveView(source,position,trackColors[index%trackColors.length])].map(view=>source.quantities[position]||view.scale.left>=view.scale.right?view:{...view,scale:roundScale(view.scale)})});
  const shown=lines.filter(({count})=>count).slice(0,firstTracks),before=[...new Set(inputs.map(({source})=>source))].flatMap(key=>find(key)??[]).slice(0,Math.max(0,Math.min(3,firstTracks-shown.length)));
  kept.set('tracks',[...before.map(({log,position},index)=>track(log,position,index)),...shown.map(({number},index)=>track(log,number,before.length+index))]);
  return kept;
}
