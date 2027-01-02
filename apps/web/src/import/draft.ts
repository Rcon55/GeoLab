import {MAX_BYTES,sheetTable,summarize,numberCell} from '../data.ts';
import type {Decimal,Table} from '../data.ts';
import {unitFactor} from '../explorerData.ts';
import type {SourceIdentity,TableSource,UnitMapping,UnitMappings} from '../explorerData.ts';
import {suggestColumn} from '../dictionary/set.ts';
import type {DictionarySet} from '../dictionary/set.ts';
import {recognizeTable} from '../../../../src/geolab/table_import.ts';
import type {FormatChoice,Problem,Recognition} from '../../../../src/geolab/table_import.ts';
import {createQuery,memoryRecords,memorySchema} from '../workspace/tableAdapter.ts';
import {physicallyInvalid,queryCrossplot} from '../../../../src/geolab/crossplot_query.ts';
import type {CrossplotResult} from '../../../../src/geolab/crossplot_query.ts';
import {firstChart} from '../visualization/firstChart.ts';
import type {FirstChart} from '../visualization/firstChart.ts';

export type DraftUnits=Record<number,UnitMapping&{/** `set` is a name that the active set knows. */origin:'header'|'set'|'user';/** The name of the column goes to the active set with the table. */remember?:boolean}>;
export type Sheet={sheet:string;data:unknown[][]};
/** A message template with its values. The template is also the translation key. */
export type Issue={text:string;values?:Record<string,string|number>};
type Common={
  /** One ID per revision: confirming the same revision twice cannot register it twice. */
  id:string;name:string;checksum:string;units:DraftUnits;
};
export type TextDraft=Common&{kind:'text';bytes:Uint8Array;choice:FormatChoice;recognition:Recognition};
export type SheetDraft=Common&{kind:'xlsx';sheets:Sheet[];sheet:number;headerRow:number;table:Table|null;issue:Issue|null};
export type Draft=TextDraft|SheetDraft;

export const newDraftId=()=>'local:'+crypto.randomUUID();

export function headerUnits(table:Table|null,set?:DictionarySet):DraftUnits{
  return Object.fromEntries((table?.headers??[]).flatMap((header,index)=>{
    const suggestion=suggestColumn(set,header);
    return suggestion?.quantity?[[index,{quantity:suggestion.quantity,unit:suggestion.unit,origin:suggestion.from==='set'?'set' as const:'header' as const}]]:[];
  }));
}

export function textDraft(name:string,bytes:Uint8Array,checksum:string,choice:FormatChoice={},set?:DictionarySet):TextDraft{
  const recognition=recognizeTable(bytes,choice);
  return {kind:'text',id:newDraftId(),name,bytes,checksum,choice,recognition,units:headerUnits(recognition.table,set)};
}

export function sheetDraft(name:string,sheets:Sheet[],checksum:string,sheet=0,headerRow=1,set?:DictionarySet):SheetDraft{
  let table:Table|null=null,issue:Issue|null=null;
  try{table=sheetTable(sheets[sheet].data,headerRow);}catch(error){issue=readIssue(error);}
  return {kind:'xlsx',id:newDraftId(),name,sheets,checksum,sheet,headerRow,table,issue,units:headerUnits(table,set)};
}

export const readIssue=(error:unknown):Issue=>({text:error instanceof Error?error.message:String(error)});

export function checkFile(file:{name:string;size:number}){
  if(!/\.(csv|tsv|xlsx)$/i.test(file.name))throw new Error('This file format is not supported. Choose a CSV, TSV, XLSX or LAS file.');
  if(file.size>MAX_BYTES)throw new Error('The file is larger than 5 MiB. Split it or keep only the columns you need.');
}

export function checkSheets(sheets:Sheet[]){
  if(!sheets.length||sheets.length>30)throw new Error('The workbook must have from 1 to 30 sheets. Save the sheets you need in a separate file.');
  let cells=0;
  for(const {data} of sheets){
    for(const row of data){
      cells+=row.length;
      if(row.length>200||cells>1000000)throw new Error('The workbook has more than 200 columns or 1 million cells. Save the data you need in a separate file.');
    }
    if(data.length>50001)throw new Error('A sheet has more than 50,000 data rows. Split it into several files.');
  }
}

/** The table that can be confirmed, once every format question has an answer. */
export function draftTable(draft:Draft|null):{table:Table;decimal:Decimal}|null{
  if(draft?.kind==='xlsx')return draft.table&&{table:draft.table,decimal:'.'};
  const recognition=draft?.recognition;
  return recognition?.table&&recognition.decimal&&!recognition.needs?{table:recognition.table,decimal:recognition.decimal}:null;
}

export function draftParsing(draft:Draft):SourceIdentity['parsing']{
  if(draft.kind==='xlsx')return {kind:'xlsx',sheet:draft.sheets[draft.sheet].sheet,headerRow:draft.headerRow,decimal:'.'};
  const {encoding,delimiter,decimal}=draft.recognition;
  return {kind:'delimited',encoding:encoding!,delimiter:delimiter!,decimal:decimal!};
}

const problemTexts:Record<Problem['code'],string>={
  encoding:'The file cannot be read as {encoding}. Choose another encoding.',
  empty:'The table needs a header row and at least one data row. Check the file or choose another one.',
  headers:'Every column needs its own name in the first row. Fix the names in the file or check the field separator.',
  width:'Data row {record} and the header have different numbers of columns. Check the field separator or fix this row in the file.',
  quote:'Unexpected quote in record {record}, counting the header. Remove the quote or put the whole value in quotes, then open the file again.',
  'after-quote':'There is text after a closing quote in record {record}, counting the header. Put the whole value in quotes, then open the file again.',
  unclosed:'A quote opened in record {record}, counting the header, is never closed. Fix the file or choose another one.',
  columns:'The table has more than 200 columns or 1 million cells. Keep only the columns you need.',
  rows:'The table has more than 50,000 data rows. Split it into several files.',
  single:'Only one column was found. Check the field separator.',
};
export function problemIssue({code,record}:Problem,encoding:string|null):Issue{
  return {text:problemTexts[code],values:{...(record===undefined?{}:{record}),...(encoding?{encoding}:{})}};
}

export const declaredUnits=(units:DraftUnits):UnitMappings=>
  Object.fromEntries(Object.entries(units).map(([index,{quantity,unit}])=>[index,{quantity,unit}]));
export const missingUnits=(units:DraftUnits)=>Object.entries(units)
  .flatMap(([index,{quantity,unit}])=>unitFactor(quantity,unit)===undefined?[Number(index)]:[]);

export type CellIssue='empty'|'text'|'outside';
export type ColumnReview=ReturnType<typeof summarize>[number]&{measured:boolean;outside:number};

/** Text or a gap matters only where the column holds measurements. */
export function reviewColumns(table:Table,decimal:Decimal,units:DraftUnits):ColumnReview[]{
  return summarize(table,decimal).map((column,index)=>{
    const factor=columnFactor(units,index);
    let outside=0;
    if(factor!==undefined)for(const row of table.rows){
      const value=numberCell(row[index],decimal);
      if(value!==null&&physicallyInvalid(value*factor,units[index].quantity))outside++;
    }
    return {...column,measured:!!units[index]||(column.numeric>0&&column.numeric>=column.nonnumeric),outside};
  });
}
const columnFactor=(units:DraftUnits,index:number)=>units[index]&&unitFactor(units[index].quantity,units[index].unit);

export function cellIssue(raw:string,decimal:Decimal,units:DraftUnits,index:number):CellIssue|null{
  if(!raw.trim())return 'empty';
  const value=numberCell(raw,decimal);
  if(value===null)return 'text';
  const factor=columnFactor(units,index);
  return factor!==undefined&&physicallyInvalid(value*factor,units[index].quantity)?'outside':null;
}

export function listIssues(table:Table,decimal:Decimal,units:DraftUnits,columns:ColumnReview[],limit=100){
  const measured=columns.flatMap((column,index)=>column.measured?[index]:[]);
  const items:{row:number;column:number;issue:CellIssue;value:string}[]=[];
  for(const [row,cells] of table.rows.entries())for(const column of measured){
    if(items.length===limit)return items;
    const issue=cellIssue(cells[column],decimal,units,column);
    if(issue)items.push({row,column,issue,value:cells[column]});
  }
  return items;
}

/** Counts the first chart with the query that will draw it. */
export function previewChart(table:Table,decimal:Decimal,units:DraftUnits):{chart:FirstChart;counts:CrossplotResult['counts']}|null{
  const chart=firstChart(table.headers.map((_,index)=>units[index]?.quantity));
  if(!chart||[chart.x,chart.y].some(index=>columnFactor(units,index)===undefined))return null;
  const source:TableSource={id:'preview',name:'',table,decimal,units:declaredUnits(units)};
  const schema=memorySchema(source);
  const axis=(index:number,log:boolean)=>({field:schema.fields[index].ref,domain:'raw' as const,scale:log?'log' as const:'linear' as const});
  const {counts}=queryCrossplot(schema,memoryRecords(source,[]),{version:1,table:createQuery(schema),
    x:axis(chart.x,false),y:axis(chart.y,chart.logY),displayLimit:1},{diagnosticsLimit:0});
  return {chart,counts};
}
