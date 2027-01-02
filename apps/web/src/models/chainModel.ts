import type {LogSource} from '../logs/logSource.ts';
import type {PorosityMethod} from '../adapters/compute/logPorosity.ts';
import type {PlotLine} from './modelTables.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {changeChart,findChart} from '../workspace/screens.ts';
import type {ChartObject,Charts} from '../workspace/screens.ts';
import {rowRef,localSourceRef} from '../../../../src/geolab/identity.ts';
import {logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {modelSourceId} from '../workspace/screens.ts';
import {typed} from './logInput.ts';
import {cellText,makeTable} from './logTable.ts';
import type {Translate} from './logTable.ts';
import {inputModel,parametersOf as porosityParameters,porosityCurves,suggestPorosity} from './porosityModel.ts';
import type {PorositySettings} from './porosityModel.ts';
import {parametersOf as saturationParameters,resistivityCurves,suggestSaturation} from './saturationModel.ts';
import type {SaturationSettings} from './saturationModel.ts';
import {gammaRayCurves,suggestShale} from './shaleModel.ts';
import type {ShaleSettings} from './shaleModel.ts';

/** Models of a chain, in the order of calculation. Their settings and results stay their own. */
export type ChainSettings={shale:string;porosity:string;saturation:string};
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
    const [shale,porosity,saturation]=[own[0]!.shale!,own[1]!.porosity!,own[2]!.saturation!],inside=(source:string)=>inputModel(source)===undefined||source===reference(chain!.shale);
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
