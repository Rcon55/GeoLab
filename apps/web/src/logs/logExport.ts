import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {depthIn,lasNames,writeLas} from '../../../../src/geolab/las_export.ts';
import type {DepthUnit,LasLogs} from '../../../../src/geolab/las_export.ts';
import type {LogCurve} from '../../../../src/geolab/well_logs.ts';
import {csvCell,csvRow,csvStart} from '../workspace/csvFormat.ts';
import type {CsvFormat} from '../workspace/csvFormat.ts';
import {summarizeCurve} from './logSource.ts';
import type {LogSource} from './logSource.ts';

export type ExportCurve={key:string;curve:LogCurve;count:number;/** Name of the model that calculated the curve, with its chain: models of two chains can have one name. */model?:string;outdated?:boolean};
export type Calculated={log:LogSource;outdated:boolean};
/** Curves that fit on the depths of the file: its own and the calculated ones that hold values. Columns of array tools do not. */
export function exportCurves(source:LogSource,calculated:readonly Calculated[]):ExportCurve[]{
  const {depthsM}=source.logs,fits=(curve:LogCurve)=>curve.values.length===depthsM.length,count=(curve:LogCurve)=>summarizeCurve(curve,depthsM).count;
  return [...source.logs.curves.filter(fits).map(curve=>({key:'file:'+curve.position,curve,count:count(curve)})),
    ...calculated.flatMap(({log,outdated})=>log.logs.curves.filter(fits).map(curve=>({key:log.id+':'+curve.position,curve,count:count(curve),model:log.chain?`${log.name} (${log.chain})`:log.name,outdated})).filter(({count})=>count))];
}
/** Empty curves and results that no longer match their models wait for a decision. */
export const firstChosen=(curves:readonly ExportCurve[])=>new Set(curves.filter(({count,outdated})=>count&&!outdated).map(({key})=>key));
export const fileUnit=({logs}:LogSource):DepthUnit=>/^(f|ft|feet)$/i.test(logs.depthUnit)?'ft':'m';

/** Seven digits, as in tables of models. Values of the file stay as they are. */
const calculatedValues=(values:Float64Array)=>values.map(value=>Number.isNaN(value)?value:Number(value.toPrecision(7)));
/** The chosen curves between two depths, ends included. Undefined when no depth is left. */
export function exportLogs({logs}:LogSource,chosen:readonly ExportCurve[],from:number,to:number):LasLogs|undefined{
  const {depthsM}=logs,inside=(depth:number)=>depth>=from-1e-9&&depth<=to+1e-9,first=depthsM.findIndex(inside);
  if(first<0)return undefined;
  let last=depthsM.length;
  while(!inside(depthsM[last-1]))last--;
  return {well:logs.well,depthName:logs.depthName,depthKind:logs.depthKind,depthsM:depthsM.subarray(first,last),curves:chosen.map(({curve,model})=>{
    const values=curve.values.subarray(first,last);
    return {name:curve.name,unit:unitLabel(curve.unit),description:[curve.description,model].filter(Boolean).join(' · '),values:model===undefined?values:calculatedValues(values)};
  })};
}
export const exportedNames=(logs:LogSource['logs'],chosen:readonly ExportCurve[])=>lasNames(logs.depthName,chosen.map(({curve})=>curve.name)).slice(1);
/** Where the curves come from. The header of LAS has no place for it. */
export const exportNotes=({fileName,checksum}:LogSource,chosen:readonly ExportCurve[])=>['Written by GeoLab Studio. Not validated for operational decisions.',
  'Source file: '+fileName,...checksum?['SHA-256 of the source file: '+checksum]:[],
  ...chosen.some(({model})=>model!==undefined)?['Calculated curves: '+[...new Set(chosen.flatMap(({model})=>model??[]))].join('; ')]:[],'Depths are those of the source file, without a depth match.'];

/** Parts of a CSV file with the same names and the same order as in LAS. A missing sample is an empty cell. */
export function* logCsv(logs:LasLogs,unit:DepthUnit,{delimiter,decimal}:CsvFormat):Generator<string>{
  const names=lasNames(logs.depthName,logs.curves.map(({name})=>name)),units=[unit,...logs.curves.map(curve=>curve.unit)];
  let text=csvStart+csvRow(names.map((name,index)=>units[index]?`${name} [${units[index]}]`:name),delimiter);
  for(let row=0;row<logs.depthsM.length;row++){
    text+=csvRow([depthIn(logs.depthsM[row],unit),...logs.curves.map(({values})=>values[row])].map(value=>Number.isNaN(value)?'':csvCell(String(value),'.',decimal)),delimiter);
    if(text.length>=1<<18){yield text;text='';}
  }
  if(text)yield text;
}
export const logText=(format:'las'|'csv',source:LogSource,logs:LasLogs,chosen:readonly ExportCurve[],unit:DepthUnit,csv:CsvFormat)=>format==='las'?writeLas(logs,unit,exportNotes(source,chosen)):logCsv(logs,unit,csv);
