import {copySettings} from './chartSettings.ts';
import type {KeptSettings} from './chartSettings.ts';
import {keepTabs,tabsOf} from './layout.ts';
import type {Layout} from './layout.ts';
import type {LeverettSettings} from '../models/leverettModel.ts';
import type {ShaleSettings} from '../models/shaleModel.ts';
import {inputModel,porosityTitles} from '../models/porosityModel.ts';
import type {PorositySettings} from '../models/porosityModel.ts';
import type {SaturationSettings} from '../models/saturationModel.ts';
import {equationTitles} from '../models/permeabilityModel.ts';
import type {PermeabilitySettings} from '../models/permeabilityModel.ts';
import {nmrTitles} from '../models/nmrTitles.ts';
import type {NmrSettings} from '../models/nmrModel.ts';
import {relativeTitles} from '../models/relativeModel.ts';
import type {RelativeSettings} from '../models/relativeModel.ts';
import type {ChainSettings} from '../models/chainModel.ts';
import type {PermeabilityLogSettings} from '../models/permeabilityLogModel.ts';
import type {JointSettings} from '../models/jointModel.ts';
import {calculatorModels} from '../calculator/calculatorModel.ts';
import type {CalculatorSettings} from '../calculator/calculatorModel.ts';

export type ChartKind='crossplot'|'histogram'|'curve'|'table'|'tracks'|'leverett'|'shale'|'porosity'|'saturation'|'permeability'|'permeabilityLog'|'nmrPermeability'|'relativePermeability'|'chain'|'joint'|'calculator';
export const chartTitles:Record<ChartKind,string>={crossplot:'Crossplot',histogram:'Histogram',table:'Table',curve:'Curve plot',tracks:'Depth tracks',leverett:'J-function',shale:'Shale volume',porosity:'Porosity',saturation:'Water saturation',permeability:'Permeability',permeabilityLog:'Permeability along the log',nmrPermeability:'Permeability by NMR',relativePermeability:'Relative permeability by Corey',chain:'Log interpretation',joint:'Joint log interpretation',calculator:'Curve calculation'};
export type ModelKind=Extract<ChartKind,'leverett'|'shale'|'porosity'|'saturation'|'permeability'|'permeabilityLog'|'nmrPermeability'|'relativePermeability'|'chain'|'joint'|'calculator'>;
export const modelKinds:readonly ModelKind[]=['leverett','shale','porosity','saturation','permeability','permeabilityLog','nmrPermeability','relativePermeability','chain','joint','calculator'];
/** Kinds that calculate. They stand in their own section of the tree. */
export const isModelKind=(kind:unknown):kind is ModelKind=>modelKinds.some(item=>item===kind);
export const isModel=(chart:{kind:ChartKind}|undefined)=>isModelKind(chart?.kind);
/** Charts of a model take their rows from it. The part names one of its tables. */
export const modelSourceId=(model:string,part:string)=>'model:'+model+':'+part;
export function readModelSource(sourceId:string){
  const [mark,model,part]=sourceId.split(':');
  return mark==='model'&&part?{model,part}:undefined;
}
/** Charts of beds take their rows from a division of a log. It never goes to another log, so the name holds both. */
export const pickingSourceId=({id,logId}:{id:string;logId:string})=>'picking:'+id+':'+logId;
export function readPickingSource(sourceId:string){
  const found=/^picking:([^:]+):(.+)$/s.exec(sourceId);
  return found?{layering:found[1],logId:found[2]}:undefined;
}
/** A chart, a table or depth tracks. It exists whether or not a tab shows it. */
export type ChartObject={
  id:string;kind:ChartKind;
  /** Belongs to the default name and is never given again. */number:number;
  /** Given by the user and shown as it is. Empty means the kind and the number, which follow the language. */name:string;
  sourceId:string;/** Choices on the page of a J-function. */model?:LeverettSettings;/** Choices on the page of a shale volume. */shale?:ShaleSettings;/** Choices on the page of a porosity. */porosity?:PorositySettings;/** Choices on the page of a water saturation. */saturation?:SaturationSettings;/** Choices on the page of a permeability by core. */permeability?:PermeabilitySettings;/** Choices on the page of a permeability along a log. */permeabilityLog?:PermeabilityLogSettings;/** Choices on the page of a permeability by NMR. */nmrPermeability?:NmrSettings;/** Choices on the page of a relative permeability. */relativePermeability?:RelativeSettings;/** Choices on the page of a joint model of logs. */joint?:JointSettings;/** Formulas of a curve calculation. */calculator?:CalculatorSettings;/** Models of a chain. */chain?:ChainSettings;/** Division into beds on tracks. Absent takes the first one, empty hides them. */layering?:string;/** Screen where the chart was in front last. It can be gone. */screen?:string;
  /** Changed in place, so a slider does not redraw the whole session. */settings:KeptSettings;
};
export type Charts={items:readonly ChartObject[];last:Readonly<Partial<Record<ChartKind,number>>>};
export const noCharts:Charts={items:[],last:{}};

export const findChart=(charts:Charts,id:string|undefined)=>charts.items.find(chart=>chart.id===id);
/** The default name before its number. A porosity is named by its method, a permeability by its equation. */
export const defaultTitle=({kind,porosity,permeability,nmrPermeability,relativePermeability}:Pick<ChartObject,'kind'|'porosity'|'permeability'|'nmrPermeability'|'relativePermeability'>)=>relativePermeability?relativeTitles[relativePermeability.equation]:nmrPermeability?nmrTitles[nmrPermeability.equation]:porosity?porosityTitles[porosity.method]:permeability?equationTitles[permeability.equation]:chartTitles[kind];
export const chartName=(chart:Pick<ChartObject,'name'|'kind'|'number'|'porosity'|'permeability'|'nmrPermeability'|'relativePermeability'>,t:(text:string)=>string)=>chart.name||t(defaultTitle(chart))+' '+chart.number;

export function createChart(charts:Charts,chart:Omit<ChartObject,'number'|'name'|'settings'>&{name?:string;settings?:KeptSettings}):Charts{
  const number=(charts.last[chart.kind]??0)+1;
  return {items:[...charts.items,{name:'',settings:new Map(),...chart,number}],last:{...charts.last,[chart.kind]:number}};
}
/** The copy has its own settings. `name` is empty when the original has its default name. */
export function copyChart(charts:Charts,id:string,copy:{id:string;name:string}):Charts{
  const chart=findChart(charts,id);
  return chart?createChart(charts,{...chart,...copy,settings:copySettings(chart.settings),/* Subsets belong to the model that made them. */...chart.permeability&&{permeability:{...chart.permeability,subsets:[]}}}):charts;
}
export const changeChart=(charts:Charts,id:string,patch:Partial<Pick<ChartObject,'name'|'sourceId'|'screen'|'chain'|'calculator'|'joint'|'model'|'shale'|'porosity'|'saturation'|'permeability'|'permeabilityLog'|'nmrPermeability'|'relativePermeability'|'layering'>>):Charts=>
  ({...charts,items:charts.items.map(chart=>chart.id===id?{...chart,...patch}:chart)});
export const removeChart=(charts:Charts,id:string):Charts=>({...charts,items:charts.items.filter(chart=>chart.id!==id)});
/** Puts a removed chart back at its place in the list. */
export function restoreChart(charts:Charts,chart:ChartObject,index:number):Charts{
  if(findChart(charts,chart.id))return charts;
  const items=[...charts.items];
  items.splice(index,0,chart);
  return {...charts,items};
}
/** Dataset behind a chart, through the model or the division into beds when there is one. */
export function baseSource(charts:Charts,sourceId:string|undefined){
  const found=sourceId===undefined?undefined:readModelSource(sourceId);
  return found?findChart(charts,found.model)?.sourceId:sourceId===undefined?undefined:readPickingSource(sourceId)?.logId??sourceId;
}
/** A chart of a model shows the set of the model. */
export const setOwner=(chart:Pick<ChartObject,'id'|'sourceId'>|undefined)=>chart&&(readModelSource(chart.sourceId)?.model??chart.id);
export const chartsOf=(charts:Charts,model:string)=>charts.items.filter(chart=>readModelSource(chart.sourceId)?.model===model);
export const chartsOfLayering=(charts:Charts,layering:string)=>charts.items.filter(chart=>readPickingSource(chart.sourceId)?.layering===layering);
/** Settings of a model that can name another one. */
const inputSettings=({porosity,saturation,permeabilityLog}:ChartObject,/** Also those that the equation does not read now. */all=false)=>
  [porosity?.shale,permeabilityLog?.core,permeabilityLog?.porosity,saturation?.porosity,all||saturation?.equation==='simandoux'?saturation?.shale:undefined].flatMap(input=>input===undefined?[]:inputModel(input)??[]);
const inputsOf=(chart:ChartObject,all?:boolean)=>chart.calculator?calculatorModels(chart.calculator):inputSettings(chart,all);
/** Models that take the result of this one. */
export const dependentModels=(charts:Charts,model:string)=>charts.items.filter(chart=>inputsOf(chart).includes(model));
/** The way from one model through its inputs to another, both included. It has at least one step. */
export function findCircle(charts:Pick<Charts,'items'>,from:string,to:string,seen=new Set<string>()):string[]|undefined{
  if(seen.has(from))return undefined;
  seen.add(from);
  const chart=charts.items.find(({id})=>id===from);
  for(const next of chart?inputsOf(chart,true):[]){
    if(next===to)return [from,to];
    const way=findCircle(charts,next,to,seen);
    if(way)return [from,...way];
  }
  return undefined;
}
/** Division whose readings a model takes instead of the curves. */
export const bedsOf=({shale,porosity,saturation,calculator}:ChartObject)=>(shale??porosity??saturation??calculator)?.beds;
/** Models that read beds of this division. */
export const modelsOfLayering=(charts:Charts,layering:string)=>charts.items.filter(chart=>bedsOf(chart)===layering||chart.calculator?.division===layering);
export const dropCharts=(charts:Charts,sourceId:string):Charts=>({...charts,items:charts.items.filter(chart=>baseSource(charts,chart.sourceId)!==sourceId)});

/** Named tabs with their arrangement. One chart can stand on several screens. */
export type Screen={
  id:string;/** Belongs to the default name and is never given again. */number:number;
  /** Empty means the name of the dataset, or the number, which follows the language. */name:string;
  /** The screen that import made for this dataset. */dataset?:string;
  /** One object opened across the whole work area. It is not in the tree until something is added to it. */alone?:boolean;
  /** Absent until the screen is shown, and then it starts with the first chart of its dataset. */layout?:Layout;
};
export type Screens={items:readonly Screen[];last:number};
/** Conditions of a subset stand beside charts but are not objects of the tree. */
export const isChartTab=(tab:string)=>!tab.startsWith('subset-');
export const chartsOn=(screen:Pick<Screen,'layout'>|undefined)=>tabsOf(screen?.layout).filter(isChartTab);
export const noScreens:Screens={items:[],last:0};
export const findScreen=(screens:Screens,id:string|undefined)=>screens.items.find(screen=>screen.id===id);
export const screenName=({name,number,dataset}:Pick<Screen,'name'|'number'|'dataset'>,t:(text:string)=>string,datasetName:(id:string)=>string|undefined)=>
  name||dataset!==undefined&&datasetName(dataset)||t('Screen')+' '+number;

/** Only screens without another name use up a number. */
export function createScreen({items,last}:Screens,screen:Omit<Screen,'number'|'name'>&{name?:string},index=items.length):Screens{
  const number=screen.name||screen.dataset!==undefined||screen.alone?0:last+1;
  const next=[...items];
  next.splice(index,0,{name:'',...screen,number});
  return {items:next,last:Math.max(last,number)};
}
export const changeScreen=(screens:Screens,id:string,patch:Partial<Pick<Screen,'name'|'layout'>>):Screens=>
  ({...screens,items:screens.items.map(screen=>screen.id===id?{...screen,...patch}:screen)});
/** An object opened alone becomes a named screen when another one joins it. */
export function settleScreens(screens:Screens):Screens{
  const waiting=screens.items.find(screen=>screen.alone&&chartsOn(screen).length>1);
  if(!waiting)return screens;
  const number=screens.last+1;
  return {items:screens.items.map(screen=>screen===waiting?{...screen,alone:undefined,number}:screen),last:number};
}
export const removeScreen=(screens:Screens,id:string):Screens=>({...screens,items:screens.items.filter(screen=>screen.id!==id)});
/** Screens where the tab stands. */
export const screensWith=(screens:Screens,tab:string)=>screens.items.filter(screen=>tabsOf(screen.layout).includes(tab));
/** Keeps only these tabs on every screen. */
export const keepOnScreens=(screens:Screens,keep:(tab:string)=>boolean):Screens=>({...screens,items:screens.items.map(screen=>{
  const layout=screen.layout&&keepTabs(screen.layout,keep);
  return layout===screen.layout?screen:{...screen,layout};
})});
/** After its dataset is gone, a screen leaves too, unless it shows something else. Then it keeps the name it had. */
export const dropDataset=(screens:Screens,dataset:string,name:string):Screens=>({...screens,items:screens.items.flatMap(screen=>
  screen.dataset===dataset?tabsOf(screen.layout).length?[{...screen,name:screen.name||name,dataset:undefined}]:[]:screen.alone&&!tabsOf(screen.layout).length?[]:[screen])});
