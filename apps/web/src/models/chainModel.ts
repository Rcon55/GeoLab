import type {LogSource} from '../logs/logSource.ts';
import type {PorosityMethod} from '../adapters/compute/logPorosity.ts';
import type {PlotLine} from './modelTables.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {changeChart,copyChart,createChart,findChart} from '../workspace/screens.ts';
import type {ChartObject,Charts} from '../workspace/screens.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import {rowRef,localSourceRef} from '../../../../src/geolab/identity.ts';
import {logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {modelSourceId} from '../workspace/screens.ts';
import {typed} from './logInput.ts';
import {cellText,makeTable} from './logTable.ts';
import type {Translate} from './logTable.ts';
import {inputLine,inputModel,methodCurves,parametersOf as porosityParameters,porosityCurves,suggestPorosity} from './porosityModel.ts';
import type {PorositySettings} from './porosityModel.ts';
import {parametersOf as saturationParameters,resistivityCurves,saturationTracks,suggestSaturation} from './saturationModel.ts';
import type {Chain,SaturationSettings,SaturationStored} from './saturationModel.ts';
import type {Track} from '../logs/trackModel.ts';
import {gammaRayCurves,suggestShale} from './shaleModel.ts';
import type {ShaleSettings} from './shaleModel.ts';

/** Models of a chain, in the order of calculation. Their settings and results stay their own. */
export type ChainSettings={shale:string;porosity:string;saturation:string;/** Where the first numbers came from, when the chain was applied to another file. */origin?:ChainOrigin};
export type ChainOrigin={/** Names as they were then. */chain:string;file:string};
export const chainSteps=['shale','porosity','saturation'] as const;
export type ChainStep=typeof chainSteps[number];
/** What every model of a chain reads. It changes in all of them at once, so it is never different. */
export type CommonInput={from:string;to:string;beds?:string};
const reference=(id:string)=>'model:'+id;

/** The chain that holds this model. */
export const chainOf=(charts:Charts,model:string)=>charts.items.find(({chain})=>!!chain&&chainSteps.some(step=>chain[step]===model));
export const chainMembers=({chain}:Pick<ChartObject,'chain'>)=>chain?chainSteps.map(step=>chain[step]):[];
export const chainInput=(charts:Charts,chain:ChainSettings):CommonInput=>{const {from,to,beds}=findChart(charts,chain.saturation)!.saturation!;return {from,to,...beds!==undefined&&{beds}};};

const patchStep=(charts:Charts,chain:ChainSettings,step:ChainStep,patch:Partial<ShaleSettings&PorositySettings&SaturationSettings>)=>
  changeChart(charts,chain[step],{[step]:{...findChart(charts,chain[step])![step],...patch}});
/** Other readings can belong to another rock, so every step is confirmed again. */
export const changeCommon=(charts:Charts,chain:ChainSettings,patch:Partial<Record<'from'|'to'|'beds',string|undefined>>)=>
  chainSteps.reduce((next,step)=>patchStep(next,chain,step,{...patch as Partial<CommonInput>,confirmed:false}),charts);
export const confirmStep=(charts:Charts,chain:ChainSettings,step:ChainStep,confirmed:boolean)=>patchStep(charts,chain,step,{confirmed});
export const chooseRelation=(charts:Charts,chain:ChainSettings,relation:ShaleSettings['relation'])=>patchStep(charts,chain,'shale',{relation});
export const chooseEquation=(charts:Charts,chain:ChainSettings,equation:SaturationSettings['equation'])=>patchStep(charts,chain,'saturation',{equation,confirmed:false});
/** Curves and numbers that the other method also reads stay. */
export function chooseMethod(charts:Charts,chain:ChainSettings,source:LogSource|undefined,method:PorosityMethod){
  const now=findChart(charts,chain.porosity)!.porosity!,found=source?suggestPorosity(method,source,[]).curves:now.curves;
  return patchStep(charts,chain,'porosity',{method,confirmed:false,curves:{density:now.curves.density||found.density,slowness:now.curves.slowness||found.slowness,neutron:now.curves.neutron||found.neutron}});
}
/** Without the step porosity has no correction for shale. Simandoux then asks for another source: the equation is a choice of the person. */
export function includeShale(charts:Charts,chain:ChainSettings,use:boolean){
  const own=reference(chain.shale),{shale}=findChart(charts,chain.saturation)!.saturation!;
  return patchStep(patchStep(charts,chain,'porosity',{shale:use?own:'none'}),chain,'saturation',{shale:use?own:shale===own?'':shale});
}
export const usesShale=(charts:Charts,chain:ChainSettings)=>{
  const own=reference(chain.shale),{equation,shale}=findChart(charts,chain.saturation)!.saturation!;
  return findChart(charts,chain.porosity)!.porosity!.shale===own||equation==='simandoux'&&shale===own;
};

/** Curves that the file lacks. Fewer is a better file for the chain. */
export const chainLacks=(source:LogSource)=>[gammaRayCurves(source),[...porosityCurves(source,'density'),...porosityCurves(source,'slowness')],resistivityCurves(source)].filter(options=>!options.length).length;
/** Density first. Sonic only when the file has no density. */
export const firstMethod=(source:LogSource):PorosityMethod=>!porosityCurves(source,'density').length&&porosityCurves(source,'slowness').length?'sonic':'density';
type Parts={shale:ShaleSettings;porosity:PorositySettings;saturation:SaturationSettings};
/** Only what is clear is filled, as on the pages of the models. */
export function suggestChain(source:LogSource,{shale,porosity}:Pick<ChainSettings,'shale'|'porosity'>,method=firstMethod(source)):Parts{
  return {shale:suggestShale(source),porosity:suggestPorosity(method,source,[shale]),saturation:suggestSaturation(source,[porosity],[shale])};
}
/** Another file has other curves and depths. Methods and numbers stay as a start. */
export function changeFile(charts:Charts,id:string,source:LogSource):Charts{
  const chain=findChart(charts,id)!.chain!,now=chainSteps.map(step=>findChart(charts,chain[step])!),[shale,porosity,saturation]=[now[0].shale!,now[1].porosity!,now[2].saturation!];
  const next=suggestChain(source,chain,porosity.method),used=porosity.shale===reference(chain.shale);
  const parts:Parts={shale:{...next.shale,relation:shale.relation,clean:shale.clean,shale:shale.shale},porosity:{...next.porosity,values:porosity.values,shale:used?next.porosity.shale:'none'},
    saturation:{...next.saturation,equation:saturation.equation,values:saturation.values,shale:used?next.saturation.shale:''}};
  return chainSteps.reduce((items,step)=>changeChart(items,chain[step],{sourceId:source.id,[step]:parts[step]}),changeChart(charts,id,{sourceId:source.id}));
}

/** New models with the same settings, connected to each other instead of to the original ones. */
export function copyChain(charts:Charts,id:string,ids:{id:string}&Pick<ChainSettings,ChainStep>,rename:(name:string)=>string):Charts{
  const {chain,name}=findChart(charts,id)!,swap=relinked(chain!,ids),copied=(next:Charts,from:string,to:string,name:string)=>copyChart(next,from,{id:to,name:name&&rename(name)});
  let next=chainSteps.reduce((items,step)=>copied(items,chain![step],ids[step],findChart(charts,chain![step])!.name),copied(charts,id,ids.id,name));
  const {porosity}=findChart(next,ids.porosity)!,{saturation}=findChart(next,ids.saturation)!;
  next=changeChart(changeChart(next,ids.porosity,{porosity:{...porosity!,shale:swap(porosity!.shale)}}),ids.saturation,{saturation:{...saturation!,porosity:swap(saturation!.porosity),shale:swap(saturation!.shale)}});
  const {shale,porosity:pores,saturation:water}=ids;
  return changeChart(next,ids.id,{chain:{shale,porosity:pores,saturation:water,...chain!.origin&&{origin:chain!.origin}}});
}
/** Leads a setting that names a model of one chain to the same step of another. */
export const relinked=(from:Pick<ChainSettings,ChainStep>,to:Pick<ChainSettings,ChainStep>)=>(source:string)=>{const step=chainSteps.find(step=>source===reference(from[step]));return step?reference(to[step]):source;};
/** A ready result names the models it was made from. */
export function relinkResult<Stored extends {input:object}>(stored:Stored,swap:(source:string)=>string):Stored{
  const input=Object.fromEntries(Object.entries(stored.input).map(([key,value])=>[key,(key==='shale'||key==='porosity')&&typeof value==='string'?swap(value):value]));
  return {...stored,input};
}
/** The same methods and numbers on another file. Nothing is confirmed. */
export function applyChain(charts:Charts,id:string,ids:{id:string}&Pick<ChainSettings,ChainStep>,source:LogSource,origin:ChainOrigin):Charts{
  const next=changeFile(copyChain(charts,id,ids,()=>''),ids.id,source);
  return changeChart(next,ids.id,{chain:{...findChart(next,ids.id)!.chain!,origin}});
}

export type ChainCheck={title:'Curves'|'Lines of gamma ray'|'Formation water'|'Shale'|'Rock and fluid';/** Curves by quantity, or numbers by setting. */items:{key:string;value:string}[]};
/** What another well can change, in the order of importance. Confirmed steps are left out. */
export function chainChecks(charts:Charts,chain:ChainSettings,source:LogSource|undefined):ChainCheck[]{
  const [shale,porosity,saturation]=[findChart(charts,chain.shale)!.shale!,findChart(charts,chain.porosity)!.porosity!,findChart(charts,chain.saturation)!.saturation!],open={shale:usesShale(charts,chain)&&!shale.confirmed,porosity:!porosity.confirmed,saturation:!saturation.confirmed};
  const curve=(key:string,position:number|undefined)=>({key,value:position?source?.logs.curves[position-1]?.name??'':''}),numbers=(step:ChainStep,keys?:readonly string[],except=false)=>open[step]?stepNumbers(charts,chain,step).filter(({key})=>!keys||keys.includes(key)!==except):[];
  const ofShale=['shaleDensity','shaleSlowness','shaleNeutron','shaleResistivity'];
  const checks:ChainCheck[]=[{title:'Curves',items:[...open.shale?[curve('gammaRay',shale.curve)]:[],...open.porosity?methodCurves[porosity.method].map(name=>curve(name,porosity.curves[name])):[],...open.saturation?[curve('resistivity',saturation.resistivity)]:[]]},
    {title:'Lines of gamma ray',items:numbers('shale')},{title:'Formation water',items:numbers('saturation',['waterResistivity'])},{title:'Shale',items:[...numbers('porosity',ofShale),...numbers('saturation',ofShale)]},
    {title:'Rock and fluid',items:[...numbers('porosity',ofShale,true),...numbers('saturation',[...ofShale,'waterResistivity'],true)]}];
  return checks.filter(({items})=>items.length);
}

type Joined=CommonInput&{/** Models that already have it. */models:string[]};
export type JoinPlan={problem:string}|{/** Undefined when nothing takes shale volume from a model. */shale?:string;porosity:string;/** More than one when the models differ. */inputs:Joined[]};
/** Models that this saturation is connected to. Undefined when there is nothing to join. */
export function joinPlan(charts:Charts,id:string):JoinPlan|undefined{
  const chart=findChart(charts,id),own=chart?.saturation,porosity=own&&inputModel(own.porosity),pores=porosity===undefined?undefined:findChart(charts,porosity);
  if(!chart||!own||chainOf(charts,id)||pores?.kind!=='porosity'||pores.sourceId!==chart.sourceId)return undefined;
  const volumes=[...new Set([pores.porosity!.shale,...own.equation==='simandoux'?[own.shale]:[]].flatMap(source=>inputLine(source)===undefined?inputModel(source)??[]:[]))],members=[...volumes,pores.id,id];
  if(volumes.length>1)return {problem:'Porosity and saturation take shale volume from two different models. Choose one of them to make a chain.'};
  if(volumes.some(model=>{const found=findChart(charts,model);return found?.kind!=='shale'||found.sourceId!==chart.sourceId;}))return undefined;
  if(members.some(model=>chainOf(charts,model)))return {problem:'One of these models already belongs to another chain.'};
  const inputs:Joined[]=[];
  for(const model of members){
    const item=findChart(charts,model)!,{from,to,beds}=(item.shale??item.porosity??item.saturation)!,same=inputs.find(input=>input.beds===beds&&sameDepth(input.from,from)&&sameDepth(input.to,to));
    if(same)same.models.push(model);else inputs.push({from,to,...beds!==undefined&&{beds},models:[model]});
  }
  return {...volumes.length>0&&{shale:volumes[0]},porosity:pores.id,inputs};
}
const sameDepth=(one:string,other:string)=>one.trim()===other.trim()||typed(one)!==null&&typed(one)===typed(other);
/** Models that change their interval ask to confirm their numbers. The others stay as they are, with their results. */
export function joinChain(charts:Charts,id:string,ids:{id:string;/** Used only when there is no model of shale volume. */shale:string},input:Joined,source:LogSource):Charts{
  const plan=joinPlan(charts,id);
  if(!plan||'problem' in plan)return charts;
  const {sourceId,saturation:own}=findChart(charts,id)!,chain:ChainSettings={shale:plan.shale??ids.shale,porosity:plan.porosity,saturation:id},{from,to,beds}=input,used=reference(chain.shale);
  let next=createChart(charts,{id:ids.id,kind:'chain',sourceId,chain});
  if(!plan.shale)next=createChart(next,{id:ids.shale,kind:'shale',sourceId,shale:suggestShale(source)});
  for(const step of chainSteps)next=patchStep(next,chain,step,{from,to,beds,...!input.models.includes(chain[step])&&{confirmed:false}} as Partial<ShaleSettings&PorositySettings&SaturationSettings>);
  // Archie reads no shale volume, but the setting can still name a model outside.
  return own!.equation==='archie'&&inputModel(own!.shale)!==undefined&&inputLine(own!.shale)===undefined&&own!.shale!==used?patchStep(next,chain,'saturation',{shale:plan.shale?used:''}):next;
}

/** One side of a comparison: a model of saturation with what it was made from. */
export type ChainSide={model:string;stored:SaturationStored;inputs:Chain};
const otherColors=['#7c3aed','#c2410c','#a21caf'];
/** Curves of the file stand once. Calculated curves of both chains share a track. */
export function compareSettings(source:LogSource,own:ChainSide,other:ChainSide):KeptSettings{
  const sides=[own,other].map(({model,stored,inputs})=>saturationTracks(model,source,stored,inputs).map((curves,group)=>group===4&&curves.length>1?[curves[inputs.shale||inputs.porosity!.stored.input.shaleVolume?1:0]]:curves));
  const tracks=sides[0].map((curves,group)=>group<3?[...curves,...sides[1][group].filter(({position})=>!curves.some(curve=>curve.position===position))]:
    [...curves,...sides[1][group].filter(curve=>!curves.some(({logId,position})=>logId===curve.logId&&position===curve.position)).map(curve=>({...curve,color:otherColors[group-3]}))]);
  const [a,b]=[own.stored.input.interval,other.stored.input.interval];
  return new Map<string,unknown>([['tracks',tracks.filter(curves=>curves.length).map((curves):Track=>({id:crypto.randomUUID(),core:[],curves}))],['interval',{from:Math.min(a.from,b.from),to:Math.max(a.to,b.to)}]]);
}

export type StepNumber={key:string;/** As it was typed. Empty means missing. */value:string};
/** Numbers of a step that a person confirms. */
export function stepNumbers(charts:Charts,chain:ChainSettings,step:ChainStep):StepNumber[]{
  const chart=findChart(charts,chain[step])!;
  if(step==='shale')return (['clean','shale'] as const).map(key=>({key,value:chart.shale![key].trim()}));
  if(step==='porosity'){const {method,shale,values}=chart.porosity!;return porosityParameters(method,!!shale&&shale!=='none').map(key=>({key,value:values[key].trim()}));}
  const {equation,values}=chart.saturation!;
  return saturationParameters(equation).map(key=>({key,value:values[key].trim()}));
}
export const filled=(numbers:readonly StepNumber[])=>numbers.every(({value})=>typed(value)!==null);

/** False when a file was changed by hand: a member is gone, belongs to two chains, or reads something else. */
export function soundChains(charts:Charts){
  const chains=charts.items.filter(chart=>chart.kind==='chain'),members=chains.flatMap(chainMembers);
  return new Set(members).size===members.length&&chains.every(({chain,sourceId})=>{
    const own=chainSteps.map(step=>findChart(charts,chain![step]));
    if(own.some((chart,index)=>chart?.kind!==chainSteps[index]||chart.sourceId!==sourceId))return false;
    const [shale,porosity,saturation]=[own[0]!.shale!,own[1]!.porosity!,own[2]!.saturation!],inside=(source:string)=>inputModel(source)===undefined||inputLine(source)!==undefined||source===reference(chain!.shale);
    return [shale,porosity].every(item=>item.from===saturation.from&&item.to===saturation.to&&item.beds===saturation.beds)
      &&saturation.porosity===reference(chain!.porosity)&&inside(porosity.shale)&&inside(saturation.shale);
  });
}

const fields=['Depth [m]','Gamma ray [gAPI]','Resistivity [Ω·m]','Shale volume Vsh','Total porosity φt','Effective porosity φe','Water saturation Sw'] as const;
/** Curves of one source: the file, or the result of a model in the rows of its input. */
export type ChainColumn={values:ArrayLike<number>;/** To the unit of the table. */factor?:number}|undefined;
/** One row for every depth of saturation. Columns without a source are left out and keep their numbers. */
export function chainTable(model:string,name:string,source:LogSource,start:number,count:number,columns:readonly ChainColumn[],t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  const all:readonly ChainColumn[]=[{values:source.logs.depthsM},...columns],shown=all.flatMap((column,index)=>column?[index]:[]),log=localSourceRef(source.id),ordinals=Array.from({length:count},(_,index)=>String(start+index+1));
  return {lines:[],table:makeTable(modelSourceId(model,'chain'),name,fields,shown,ordinals.map((_,index)=>shown.map(at=>{const {values,factor=1}=all[at]!;return cellText(values[start+index]*factor);})),ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t)};
}
export const chainResults=[3,4,5,6] as const;
export function fileColumn(source:LogSource,quantity:string,position:number|undefined):ChainColumn{
  const curve=position?source.logs.curves[position-1]:undefined,factor=curve&&logUnitFactor(quantity,curve.unit);
  return curve&&factor!==undefined?{values:curve.values,factor}:undefined;
}
