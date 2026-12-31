import {copySettings} from './chartSettings.ts';
import type {KeptSettings} from './chartSettings.ts';

export type ChartKind='crossplot'|'histogram'|'curve'|'table'|'tracks';
export const chartTitles:Record<ChartKind,string>={crossplot:'Crossplot',histogram:'Histogram',table:'Table',curve:'Curve plot',tracks:'Depth tracks'};
/** A chart, a table or depth tracks. It exists whether or not a tab shows it. */
export type ChartObject={
  id:string;kind:ChartKind;
  /** Belongs to the default name and is never given again. */number:number;
  /** Given by the user and shown as it is. Empty means the kind and the number, which follow the language. */name:string;
  sourceId:string;/** Dataset whose screen shows the chart. */screen:string;
  /** Changed in place, so a slider does not redraw the whole session. */settings:KeptSettings;
};
export type Charts={items:readonly ChartObject[];last:Readonly<Partial<Record<ChartKind,number>>>};
export const noCharts:Charts={items:[],last:{}};

export const findChart=(charts:Charts,id:string|undefined)=>charts.items.find(chart=>chart.id===id);
export const chartName=({name,kind,number}:Pick<ChartObject,'name'|'kind'|'number'>,t:(text:string)=>string)=>name||t(chartTitles[kind])+' '+number;

export function createChart(charts:Charts,chart:Omit<ChartObject,'number'|'name'|'settings'>&{name?:string;settings?:KeptSettings}):Charts{
  const number=(charts.last[chart.kind]??0)+1;
  return {items:[...charts.items,{name:'',settings:new Map(),...chart,number}],last:{...charts.last,[chart.kind]:number}};
}
/** The copy has its own settings. `name` is empty when the original has its default name. */
export function copyChart(charts:Charts,id:string,copy:{id:string;name:string}):Charts{
  const chart=findChart(charts,id);
  return chart?createChart(charts,{...chart,...copy,settings:copySettings(chart.settings)}):charts;
}
export const changeChart=(charts:Charts,id:string,patch:Partial<Pick<ChartObject,'name'|'sourceId'|'screen'>>):Charts=>
  ({...charts,items:charts.items.map(chart=>chart.id===id?{...chart,...patch}:chart)});
export const removeChart=(charts:Charts,id:string):Charts=>({...charts,items:charts.items.filter(chart=>chart.id!==id)});
/** Puts a removed chart back at its place in the list. */
export function restoreChart(charts:Charts,chart:ChartObject,index:number):Charts{
  if(findChart(charts,chart.id))return charts;
  const items=[...charts.items];
  items.splice(index,0,chart);
  return {...charts,items};
}
/** Forgets the charts of a removed dataset. Charts of other data leave its screen for their own one. */
export const dropCharts=(charts:Charts,sourceId:string):Charts=>({...charts,items:charts.items.filter(chart=>chart.sourceId!==sourceId)
  .map(chart=>chart.screen===sourceId?{...chart,screen:chart.sourceId}:chart)});
