import {dictionary,logUnit,unitCodes,unitRule,writtenUnits} from '../../../../src/geolab/units/dictionary.ts';
import {recognizeTable} from '../../../../src/geolab/table_import.ts';
import {delimited} from '../workspace/tableExport.ts';
import {problemIssue} from '../import/draft.ts';
import {checkMnemonic,checkSet,isBuiltIn,nameKey,ownUnit,sameMnemonic,SetError} from './set.ts';
import type {DictionarySet,Mnemonic} from './set.ts';

/** Mnemonics as a table. Other parts of a set travel only in its own file. */
const columns={mnemonic:['mnemonic','мнемоника'],quantity:['quantity','величина'],unit:['unit','единица'],/** Written for the reader of the file. */name:['name','название']};
type Column=keyof typeof columns;
export type CsvRow={/** Number of the data row, from one. */row:number;name:string;quantity:string;unit:string}&(
  {status:'new'|'same';mnemonic:Mnemonic}|{status:'changed';mnemonic:Mnemonic;/** Mappings that give way. */replaces:Mnemonic[]}|{status:'error';message:string;values:Record<string,string|number>});
export type CsvReview={rows:CsvRow[];/** Columns that are not loaded. */ignored:string[]};

/** Every row is judged by itself. Nothing is corrected, and an error is never skipped in silence. */
export function reviewMnemonics(set:DictionarySet,bytes:Uint8Array,translations:readonly ((label:string)=>string)[]):CsvReview{
  const {readings,problem,encoding}=recognizeTable(bytes);
  const located=readings.map(({table})=>({table,at:Object.fromEntries((Object.keys(columns) as Column[]).map(key=>[key,table.headers.findIndex(header=>columns[key].includes(nameKey(header)))])) as Record<Column,number>}));
  const read=located.find(({at})=>at.mnemonic>=0&&at.quantity>=0);
  if(!read){
    const issue=!readings.length&&problem&&problem.code!=='single'&&problemIssue(problem,encoding);
    throw issue?new SetError(issue.text,issue.values):new SetError('The table needs the columns mnemonic and quantity.');
  }
  const {table,at}=read;
  const named=new Map<string,Set<string>>(),name=(text:string,id:string)=>{const key=nameKey(text);named.set(key,(named.get(key)??new Set()).add(id));};
  for(const [id,{label}] of Object.entries(dictionary)){name(id,id);name(label,id);for(const t of translations)name(t(label),id);}
  for(const {id,name:own} of set.quantities){name(id,id);name(own,id);}
  const own=new Set(set.quantities.map(item=>item.id)),units=new Set(set.units.map(({code})=>code));
  const present=new Map<string,Mnemonic[]>();
  for(const item of set.mnemonics){const key=nameKey(item.name);present.set(key,[...present.get(key)??[],item]);}
  const earlier=new Map<string,{row:number;mnemonic:Mnemonic}[]>();
  const rows=table.rows.map((cells,index):CsvRow=>{
    const cell=(key:Column)=>at[key]<0?'':(cells[at[key]]??'').trim(),shown={row:index+1,name:cell('mnemonic'),quantity:cell('quantity'),unit:cell('unit')};
    const error=(message:string,values:Record<string,string|number>={}):CsvRow=>({...shown,status:'error',message,values});
    const found=[...named.get(nameKey(shown.quantity))??[]];
    if(!found.length)return error('The quantity is not found.');
    if(found.length>1)return error('Several quantities have this name.');
    const [quantity]=found,unit=shown.unit&&unitOf(set,quantity,shown.unit);
    if(unit===undefined)return error('The unit does not fit the quantity.');
    const mnemonic:Mnemonic={name:shown.name,quantity,...unit&&{unit}},key=nameKey(shown.name);
    try{checkMnemonic(mnemonic,own,units);}catch(problem){if(problem instanceof SetError)return error(problem.message,problem.values);throw problem;}
    const clash=earlier.get(key)?.find(item=>(item.mnemonic.unit??'')===unit);
    if(clash)return error(sameMnemonic(clash.mnemonic,mnemonic)?'Row {row} says the same.':'Row {row} gives this name to another quantity.',{row:clash.row});
    earlier.set(key,[...earlier.get(key)??[],{row:shown.row,mnemonic}]);
    const known=present.get(key)??[];
    if(isBuiltIn(mnemonic)&&!known.length||known.some(item=>sameMnemonic(item,mnemonic)))return {...shown,status:'same',mnemonic};
    const replaces=known.filter(item=>(item.unit??'')===unit);
    return replaces.length?{...shown,status:'changed',mnemonic,replaces}:{...shown,status:'new',mnemonic};
  });
  const used=new Set(Object.values(at));
  return {rows,ignored:table.headers.filter((_,index)=>!used.has(index))};
}
/** A code, a spelling in tables or one in LAS files. */
const unitOf=(set:DictionarySet,quantity:string,text:string)=>unitCodes(quantity).find(code=>code===text)
  ??set.units.find(({code})=>code===text)?.code??ownUnit(set,quantity,text)
  ??writtenUnits(quantity).find(([,list])=>list.includes(text))?.[0]??logUnit(quantity,text)
  // Another code of a built-in unit, such as md.
  ??unitCodes(quantity).find(code=>JSON.stringify(unitRule(quantity,code))===JSON.stringify(unitRule(quantity,text)));

/** Loads the correct rows. The person has seen the others. */
export function applyMnemonics(set:DictionarySet,{rows}:CsvReview):DictionarySet{
  const gone=rows.flatMap(row=>row.status==='changed'?row.replaces:[]),added=rows.flatMap(row=>row.status==='new'||row.status==='changed'?[row.mnemonic]:[]);
  const next={...set,mnemonics:[...set.mnemonics.filter(item=>!gone.includes(item)),...added]};
  checkSet(next);
  return next;
}
export const mnemonicsCsv=(set:DictionarySet,label:(quantity:string)=>string)=>'\ufeff'+[Object.keys(columns),
  ...set.mnemonics.map(({name,quantity,unit=''})=>[name,quantity,unit,label(quantity)])].map(row=>delimited(row,';')).join('\n')+'\n';
