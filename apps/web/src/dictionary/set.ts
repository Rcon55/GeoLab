import {ambiguousUnits,dictionary,isOwnQuantity,logUnit,quantityGroups,quantityOf,unitEntries,writtenUnits} from '../../../../src/geolab/units/dictionary.ts';
import {normalizeName,splitHeader,suggestQuantity} from '../../../../src/geolab/table_import.ts';
import {suggestLogQuantity} from '../../../../src/geolab/well_logs.ts';

/**
 * What a person or a company adds to the built-in dictionary. A set holds only its own entries,
 * so a mnemonic that a later version of Studio brings reaches everyone.
 */
export type OwnQuantity={/** Says the dimension and the built-in quantity it is a kind of. */id:string;name:string;/** A built-in group, or a name that the person typed. */group:string};
export type Mnemonic={name:string;quantity:string;/** The mapping counts only for curves and columns in this unit. */unit?:string};
export type DictionarySet={id:string;name:string;quantities:readonly OwnQuantity[];mnemonics:readonly Mnemonic[]};
/** A message template with its values. The template is also the translation key. */
export class SetError extends Error{
  readonly values:Record<string,string|number>;
  constructor(message:string,values:Record<string,string|number>={}){super(message);this.values=values;}
}

export const setFormat='geolab-dictionary',setVersion=1,setExtension='.geolab-dictionary.json';
export const maxSetBytes=5_000_000,maxEntries=20_000,maxName=200,maxMnemonic=80;

export const nameKey=(name:string)=>name.trim().toLowerCase();
const mnemonicKey=({name,quantity,unit=''}:Mnemonic)=>JSON.stringify([nameKey(name),quantity,unit]);
export const sameMnemonic=(a:Mnemonic,b:Mnemonic)=>mnemonicKey(a)===mnemonicKey(b);
/** The built-in dictionary already gives this name to the quantity. */
export const isBuiltIn=({name,quantity,unit}:Mnemonic)=>{
  const entry=dictionary[quantity];
  return !unit&&!!entry&&(!!entry.las?.includes(nameKey(name))||!!entry.headers?.includes(normalizeName(name)));
};

const validName=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=max&&!/[\u0000-\u001f]/.test(value);
/** Checks a mnemonic against the quantities that exist for it. */
export function checkMnemonic({name,quantity,unit}:Mnemonic,/** Ids of own quantities. */own:ReadonlySet<string>){
  if(!validName(name,maxMnemonic)||!/[\p{L}\p{N}]/u.test(name))throw new SetError('The mnemonic “{name}” needs a letter or a digit and at most 80 characters.',{name:String(name).slice(0,maxMnemonic)});
  if(typeof quantity!=='string'||!Object.hasOwn(dictionary,quantity)&&!own.has(quantity))throw new SetError('The mnemonic “{name}” names a quantity that does not exist: {quantity}.',{name,quantity:String(quantity).slice(0,maxName)});
  if(unit!==undefined&&!unitEntries(quantity).some(([code])=>code===unit))throw new SetError('The unit of the mnemonic “{name}” does not fit its quantity: {unit}.',{name,unit:String(unit).slice(0,maxMnemonic)});
}
export function checkQuantity({id,name,group}:OwnQuantity){
  if(!validName(name,maxName))throw new SetError('The quantity “{name}” needs a name of at most 200 characters.',{name:String(name).slice(0,maxName)});
  if(typeof id!=='string'||!isOwnQuantity(id))throw new SetError('The quantity “{name}” has an unknown dimension.',{name});
  if(!validName(group,maxName))throw new SetError('The quantity “{name}” needs a group.',{name});
}
export function checkSet({id,name,quantities,mnemonics}:DictionarySet){
  if(typeof id!=='string'||!/^[0-9a-zA-Z-]{1,64}$/.test(id)||!validName(name,maxName))throw new SetError('The dictionary needs a name of at most 200 characters.');
  if(quantities.length+mnemonics.length>maxEntries)throw new SetError('The dictionary has more than {count} entries.',{count:maxEntries});
  const ids=new Set<string>(),names=new Set<string>(),keys=new Set<string>();
  for(const quantity of quantities){
    checkQuantity(quantity);
    if(ids.has(quantity.id)||names.has(nameKey(quantity.name)))throw new SetError('The quantity “{name}” is repeated.',{name:quantity.name});
    ids.add(quantity.id);names.add(nameKey(quantity.name));
  }
  for(const mnemonic of mnemonics){
    checkMnemonic(mnemonic,ids);
    const key=mnemonicKey(mnemonic);
    if(keys.has(key))throw new SetError('The mnemonic “{name}” is repeated.',{name:mnemonic.name});
    keys.add(key);
  }
}

const damaged=():never=>{throw new SetError('The dictionary file is damaged.');};
function entry(value:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown>{
  if(typeof value!=='object'||value===null||Array.isArray(value))return damaged();
  const unknown=Object.keys(value).find(key=>!required.includes(key)&&!optional.includes(key));
  if(unknown!==undefined)throw new SetError('The dictionary file has a part that this version of Studio does not know: {name}.',{name:unknown.slice(0,maxMnemonic)});
  return required.every(key=>Object.hasOwn(value,key))?value as Record<string,unknown>:damaged();
}
export const writeSet=({id,name,quantities,mnemonics}:DictionarySet)=>({format:setFormat,version:setVersion,id,name,
  quantities:quantities.map(({id,name,group})=>({id,name,group})),mnemonics:mnemonics.map(({name,quantity,unit})=>({name,quantity,...unit!==undefined&&{unit}}))});
/** A file is read whole or not at all. */
export function readSet(value:unknown):DictionarySet{
  if(typeof value!=='object'||value===null||(value as {format?:unknown}).format!==setFormat)throw new SetError('This is not a dictionary of GeoLab.');
  const {version}=value as {version?:unknown};
  if(version!==setVersion)throw new SetError('The dictionary has the version {version}, which this version of Studio does not read.',{version:String(version).slice(0,20)});
  const file=entry(value,['format','version','id','name','quantities','mnemonics']);
  if(!Array.isArray(file.quantities)||!Array.isArray(file.mnemonics))return damaged();
  const set={id:file.id,name:file.name,quantities:file.quantities.map(item=>entry(item,['id','name','group'])),mnemonics:file.mnemonics.map(item=>entry(item,['name','quantity'],['unit']))} as unknown as DictionarySet;
  checkSet(set);
  return set;
}
export function readSetText(text:string):DictionarySet{
  if(new TextEncoder().encode(text).length>maxSetBytes)throw new SetError('The dictionary file is larger than 5 MB.');
  let value:unknown;
  try{value=JSON.parse(text);}catch{return damaged();}
  return readSet(value);
}

export type SetDifference={added:number;changed:number;same:number;/** Entries that only the present set has. */absent:number};
export function compareSets(present:DictionarySet|undefined,next:DictionarySet):SetDifference{
  const result={added:0,changed:0,same:0,absent:0};
  const count=<T>(before:readonly T[],after:readonly T[],key:(item:T)=>string,equal:(a:T,b:T)=>boolean)=>{
    const known=new Map(before.map(item=>[key(item),item]));
    for(const item of after){
      const found=known.get(key(item));
      known.delete(key(item));
      result[!found?'added':equal(found,item)?'same':'changed']++;
    }
    result.absent+=known.size;
  };
  count(present?.quantities??[],next.quantities,({id})=>id,(a,b)=>a.name===b.name&&a.group===b.group);
  count(present?.mnemonics??[],next.mnemonics,mnemonicKey,(a,b)=>a.name===b.name);
  return result;
}

export type EntryState='built-in'|'changed'|'own';
export const entryState=(set:DictionarySet|undefined,quantity:string):EntryState=>isOwnQuantity(quantity)?'own':set?.mnemonics.some(item=>item.quantity===quantity)?'changed':'built-in';
/** Takes away everything the set adds to a built-in quantity. */
export const restoreEntry=(set:DictionarySet,quantity:string):DictionarySet=>({...set,mnemonics:set.mnemonics.filter(item=>item.quantity!==quantity)});
export function addMnemonic(set:DictionarySet,mnemonic:Mnemonic):DictionarySet{
  const next={...set,mnemonics:[...set.mnemonics,{...mnemonic,name:mnemonic.name.trim()}]};
  checkSet(next);
  return next;
}
export const removeMnemonic=(set:DictionarySet,mnemonic:Mnemonic):DictionarySet=>({...set,mnemonics:set.mnemonics.filter(item=>!sameMnemonic(item,mnemonic))});
export function saveQuantity(set:DictionarySet,quantity:OwnQuantity):DictionarySet{
  const own={...quantity,name:quantity.name.trim(),group:quantity.group.trim()},known=set.quantities.some(item=>item.id===own.id);
  const next={...set,quantities:known?set.quantities.map(item=>item.id===own.id?own:item):[...set.quantities,own]};
  checkSet(next);
  return next;
}
export const removeQuantity=(set:DictionarySet,id:string):DictionarySet=>({...restoreEntry(set,id),quantities:set.quantities.filter(item=>item.id!==id)});
/** A group of the person that is named like a built-in one is that group. */
export function groupOf(typed:string,t:(text:string)=>string){
  const wanted=nameKey(typed);
  return Object.entries(quantityGroups).find(([id,label])=>[id,nameKey(label),nameKey(t(label))].includes(wanted))?.[0]??typed.trim();
}

export type Suggestion={/** Several quantities fit equally well. None of them is chosen. */several?:string[];quantity?:string;unit:string;from:'set'|'dictionary'};
const choose=(found:readonly string[],unit:string):Suggestion|undefined=>{
  const quantities=[...new Set(found)];
  return !quantities.length?undefined:quantities.length>1?{several:quantities,unit:'',from:'set'}:{quantity:quantities[0],unit,from:'set'};
};
/** Only a name and a unit that fits are a reason to suggest. Values are never looked at. */
export function suggestCurve(set:DictionarySet|undefined,name:string,unit:string):Suggestion|undefined{
  const named=set?.mnemonics.filter(item=>nameKey(item.name)===nameKey(name)&&logUnit(item.quantity,unit)!==undefined)??[];
  const own=choose(named.filter(item=>item.unit!==undefined&&logUnit(item.quantity,unit)===item.unit).map(item=>item.quantity),unit)
    ??choose(named.filter(item=>item.unit===undefined).map(item=>item.quantity),unit);
  if(own)return own;
  const quantity=suggestLogQuantity(name,unit);
  return quantity?{quantity,unit,from:'dictionary'}:undefined;
}
const spelledUnit=(quantity:string,spelling:string)=>writtenUnits(quantity).find(([,list])=>list.includes(spelling))?.[0];
/** The unit stays empty unless the header states one that fits. */
export function suggestColumn(set:DictionarySet|undefined,header:string):Suggestion|undefined{
  const [written,spelling]=splitHeader(header),key=normalizeName(written);
  const whole=normalizeName(header),unitOf=(quantity:string)=>spelling===null||ambiguousUnits.includes(spelling)?'':spelledUnit(quantity,spelling);
  // The end of a name such as KP_M can look like a unit, so the whole header is a name too.
  const named=set?.mnemonics.flatMap(item=>{const name=normalizeName(item.name),unit=name===key?unitOf(item.quantity):name===whole?'':undefined;return unit===undefined?[]:[{...item,written:unit}];})??[];
  for(const level of [named.filter(item=>item.unit&&item.unit===item.written),named.filter(item=>!item.unit||!item.written)]){
    const found=choose(level.map(item=>item.quantity),level[0]?.written??'');
    if(found)return found;
  }
  const builtIn=suggestQuantity(header);
  return builtIn?{...builtIn,from:'dictionary'}:undefined;
}

/** The header without its unit, when the unit belongs to the quantity. */
function columnName(header:string,quantity:string){
  const [name,spelling]=splitHeader(header);
  return spelling!==null&&(ambiguousUnits.includes(spelling)||spelledUnit(quantity,spelling))?name:header;
}
/**
 * Writes a choice made at import, so that the next file gets it as a suggestion.
 * An earlier meaning of the same name in the same dimension gives way: together they would suggest nothing.
 */
export function remember(set:DictionarySet,choices:readonly {name:string;quantity:string;/** Code of the unit in the file. */unit:string;table?:boolean}[]):DictionarySet{
  let mnemonics=[...set.mnemonics];
  for(const {name,quantity,unit,table} of choices){
    const key=table?normalizeName:nameKey,own=(table?columnName(name,quantity):name).trim(),dimension=quantityOf(quantity)?.dimension;
    if(!/[\p{L}\p{N}]/u.test(own)||own.length>maxMnemonic)continue;
    mnemonics=[...mnemonics.filter(item=>key(item.name)!==key(own)||quantityOf(item.quantity)?.dimension!==dimension||item.unit!==undefined&&item.unit!==unit),{name:own,quantity}];
  }
  const next={...set,mnemonics};
  checkSet(next);
  return next;
}

export type Problem={text:string;values?:Record<string,string|number>};
export const problemOf=(error:unknown):Problem=>error instanceof SetError?{text:error.message,values:error.values}:{text:error instanceof Error?error.message:String(error)};
export const freshSet=(name:string):DictionarySet=>({id:crypto.randomUUID(),name,quantities:[],mnemonics:[]});
export const freeName=(name:string,taken:readonly string[])=>{
  const names=new Set(taken.map(nameKey));
  let free=name;
  for(let number=2;names.has(nameKey(free));number++)free=name.slice(0,maxName-8)+' ('+number+')';
  return free;
};
