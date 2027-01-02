import {ambiguousUnits,dictionary,isOwnQuantity,logUnit,ownUnitCodeOf,quantityDimensions,quantityGroups,quantityOf,readOwnUnit,unitCodes,unitRule,writtenUnits} from '../../../../src/geolab/units/dictionary.ts';
import {normalizeName,splitHeader,suggestQuantity} from '../../../../src/geolab/table_import.ts';
import {checkHorizons,checkRocks,differences,initialList,plainRock,plainUnit,sameList} from './lists.ts';
import type {ListKind,Lists} from './lists.ts';
import {SetError} from './setError.ts';
import {suggestLogQuantity} from '../../../../src/geolab/well_logs.ts';

/**
 * What a person or a company adds to the built-in dictionary. A set holds only its own entries,
 * so a mnemonic that a later version of Studio brings reaches everyone.
 */
export type OwnQuantity={/** Says the dimension and the built-in quantity it is a kind of. */id:string;name:string;/** A built-in group, or a name that the person typed. */group:string};
export type Mnemonic={name:string;quantity:string;/** The mapping counts only for curves and columns in this unit. */unit?:string};
export type OwnUnitEntry={/** Says the symbol, the dimension and the factor: `kgf/cm² = 98066.5 Pa`. */code:string;/** How files write the unit, besides its symbol. */spellings:readonly string[]};
/** Units in which values are shown. A quantity goes before its dimension, and what is not here stays in its own unit. */
export type DisplaySystem={dimensions:Readonly<Record<string,string>>;quantities:Readonly<Record<string,string>>};
export type DictionarySet={id:string;name:string;quantities:readonly OwnQuantity[];mnemonics:readonly Mnemonic[];units:readonly OwnUnitEntry[];display:DisplaySystem;
  /** Whole lists for new projects. Null while they are the built-in ones. */rocks:Lists['rocks']|null;horizons:Lists['horizons']|null};
export {SetError};

export const setFormat='geolab-dictionary',setVersion=3,setExtension='.geolab-dictionary.json';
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
const unitFits=(quantity:string,unit:string,own:ReadonlySet<string>)=>unitCodes(quantity).includes(unit)||own.has(unit)&&!!unitRule(quantity,unit);
/** Compatibility forms are one: cm² and cm2. Letter case counts in tables and not in LAS files. */
const spelled=(text:string)=>text.normalize('NFKC').trim(),spellingsOf=({code,spellings}:OwnUnitEntry)=>[readOwnUnit(code)!.symbol,...spellings].map(spelled);
/** Spellings that GeoLab already gives to a unit of the dimension. */
const takenSpellings=(dimension:string)=>{
  const quantity='own:'+dimension+'::all';
  return new Set([...unitCodes(quantity),...writtenUnits(quantity).flatMap(([,list])=>list)].map(spelled));
};
export function checkUnit({code,spellings}:OwnUnitEntry){
  const own=typeof code==='string'?readOwnUnit(code):undefined;
  if(!own)throw new SetError('The unit “{name}” needs a symbol, a known dimension and a positive factor.',{name:String(code).slice(0,maxMnemonic)});
  if(!Array.isArray(spellings)||spellings.length>20||!spellings.every(item=>validName(item,maxMnemonic)))throw new SetError('The spellings of the unit “{name}” are not valid.',{name:own.symbol});
  const taken=takenSpellings(own.dimension),mine=spellingsOf({code,spellings});
  const clash=mine.find(item=>taken.has(item)||logUnit('own:'+own.dimension+'::all',item)!==undefined||ambiguousUnits.includes(item));
  if(clash!==undefined)throw new SetError('The symbol “{name}” already means a unit of this dimension.',{name:clash});
  if(new Set(mine.map(item=>item.toLowerCase())).size!==mine.length)throw new SetError('The unit “{name}” is repeated.',{name:own.symbol});
}
function checkDisplay({dimensions,quantities}:DisplaySystem,own:ReadonlySet<string>,units:ReadonlySet<string>){
  for(const [dimension,unit] of Object.entries(dimensions))
    if(!quantityDimensions.some(({id})=>id===dimension)||typeof unit!=='string'||!unitFits('own:'+dimension+'::all',unit,units))throw new SetError('The display unit “{unit}” does not fit “{name}”.',{unit:String(unit).slice(0,maxMnemonic),name:dimension.slice(0,maxName)});
  for(const [quantity,unit] of Object.entries(quantities))
    if(!Object.hasOwn(dictionary,quantity)&&!own.has(quantity)||typeof unit!=='string'||!unitFits(quantity,unit,units))throw new SetError('The display unit “{unit}” does not fit “{name}”.',{unit:String(unit).slice(0,maxMnemonic),name:quantity.slice(0,maxName)});
}
/** Checks a mnemonic against the quantities that exist for it. */
export function checkMnemonic({name,quantity,unit}:Mnemonic,/** Ids of own quantities. */own:ReadonlySet<string>,/** Codes of own units. */units:ReadonlySet<string>){
  if(!validName(name,maxMnemonic)||!/[\p{L}\p{N}]/u.test(name))throw new SetError('The mnemonic “{name}” needs a letter or a digit and at most 80 characters.',{name:String(name).slice(0,maxMnemonic)});
  if(typeof quantity!=='string'||!Object.hasOwn(dictionary,quantity)&&!own.has(quantity))throw new SetError('The mnemonic “{name}” names a quantity that does not exist: {quantity}.',{name,quantity:String(quantity).slice(0,maxName)});
  if(unit!==undefined&&!unitFits(quantity,unit,units))throw new SetError('The unit of the mnemonic “{name}” does not fit its quantity: {unit}.',{name,unit:String(unit).slice(0,maxMnemonic)});
}
export function checkQuantity({id,name,group}:OwnQuantity){
  if(!validName(name,maxName))throw new SetError('The quantity “{name}” needs a name of at most 200 characters.',{name:String(name).slice(0,maxName)});
  if(typeof id!=='string'||!isOwnQuantity(id))throw new SetError('The quantity “{name}” has an unknown dimension.',{name});
  if(!validName(group,maxName))throw new SetError('The quantity “{name}” needs a group.',{name});
}
export const countEntries=({quantities,mnemonics,units,rocks,horizons}:Omit<DictionarySet,'id'|'name'|'display'>)=>quantities.length+mnemonics.length+units.length+(rocks?.length??0)+(horizons?.length??0);
/** A list of the set, or the built-in one. */
export const listOf=<K extends ListKind>(set:DictionarySet|undefined,kind:K):Lists[K]=>(set?.[kind] as Lists[K]|null|undefined)??initialList(kind);
export function saveList<K extends ListKind>(set:DictionarySet,kind:K,list:Lists[K]):DictionarySet{
  const next={...set,[kind]:sameList(kind,list,initialList(kind))?null:list};
  checkSet(next);
  return next;
}
export function checkSet({id,name,quantities,mnemonics,units,display,rocks,horizons}:DictionarySet){
  if(typeof id!=='string'||!/^[0-9a-zA-Z-]{1,64}$/.test(id)||!validName(name,maxName))throw new SetError('The dictionary needs a name of at most 200 characters.');
  if(countEntries({quantities,mnemonics,units,rocks,horizons})>maxEntries)throw new SetError('The dictionary has more than {count} entries.',{count:maxEntries});
  if(rocks)checkRocks(rocks);
  if(horizons)checkHorizons(horizons);
  const ids=new Set<string>(),names=new Set<string>(),keys=new Set<string>();
  for(const quantity of quantities){
    checkQuantity(quantity);
    if(ids.has(quantity.id)||names.has(nameKey(quantity.name)))throw new SetError('The quantity “{name}” is repeated.',{name:quantity.name});
    ids.add(quantity.id);names.add(nameKey(quantity.name));
  }
  const codes=new Set<string>(),spellings=new Set<string>();
  for(const unit of units){
    checkUnit(unit);
    const {dimension,symbol}=readOwnUnit(unit.code)!;
    for(const item of spellingsOf(unit)){
      const key=dimension+' '+item.toLowerCase();
      if(spellings.has(key))throw new SetError('The unit “{name}” is repeated.',{name:symbol});
      spellings.add(key);
    }
    codes.add(unit.code);
  }
  checkDisplay(display,ids,codes);
  for(const mnemonic of mnemonics){
    checkMnemonic(mnemonic,ids,codes);
    const key=mnemonicKey(mnemonic);
    if(keys.has(key))throw new SetError('The mnemonic “{name}” is repeated.',{name:mnemonic.name});
    keys.add(key);
  }
}

export const noDisplay:DisplaySystem={dimensions:{},quantities:{}};
export const hasDisplay=({dimensions,quantities}:DisplaySystem)=>Object.keys(dimensions).length+Object.keys(quantities).length>0;
/** The copy of a display system that a project holds. It stands without the set: codes of own quantities and units describe themselves. */
export function readDisplay(value:unknown):DisplaySystem|undefined{
  const {dimensions,quantities}=(value??{}) as Partial<Record<keyof DisplaySystem,unknown>>;
  const fits=(part:unknown,quantityOfKey:(key:string)=>string):part is Record<string,string>=>typeof part==='object'&&part!==null&&!Array.isArray(part)&&
    Object.entries(part).every(([key,unit])=>typeof unit==='string'&&!!unitRule(quantityOfKey(key),unit));
  return fits(dimensions,key=>'own:'+key+'::all')&&fits(quantities,key=>key)?{dimensions:{...dimensions},quantities:{...quantities}}:undefined;
}
const damaged=():never=>{throw new SetError('The dictionary file is damaged.');};
function entry(value:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown>{
  if(typeof value!=='object'||value===null||Array.isArray(value))return damaged();
  const unknown=Object.keys(value).find(key=>!required.includes(key)&&!optional.includes(key));
  if(unknown!==undefined)throw new SetError('The dictionary file has a part that this version of Studio does not know: {name}.',{name:unknown.slice(0,maxMnemonic)});
  return required.every(key=>Object.hasOwn(value,key))?value as Record<string,unknown>:damaged();
}
export const writeSet=({id,name,quantities,mnemonics,units,display,rocks,horizons}:DictionarySet)=>({format:setFormat,version:setVersion,id,name,
  quantities:quantities.map(({id,name,group})=>({id,name,group})),mnemonics:mnemonics.map(({name,quantity,unit})=>({name,quantity,...unit!==undefined&&{unit}})),
  units:units.map(({code,spellings})=>({code,spellings})),display:{dimensions:display.dimensions,quantities:display.quantities},rocks:rocks&&rocks.map(plainRock),horizons:horizons&&horizons.map(plainUnit)});
/** A file is read whole or not at all. */
export function readSet(value:unknown):DictionarySet{
  if(typeof value!=='object'||value===null||(value as {format?:unknown}).format!==setFormat)throw new SetError('This is not a dictionary of GeoLab.');
  const {version}=value as {version?:unknown};
  if(version!==1&&version!==2&&version!==setVersion)throw new SetError('The dictionary has the version {version}, which this version of Studio does not read.',{version:String(version).slice(0,20)});
  // Version 1 had neither units nor a display system, and version 2 had no lists.
  const file:Record<string,unknown>={units:[],display:noDisplay,rocks:null,horizons:null,...entry(value,['format','version','id','name','quantities','mnemonics',...version===1?[]:['units','display'],...version===setVersion?['rocks','horizons']:[]])};
  if(!Array.isArray(file.quantities)||!Array.isArray(file.mnemonics)||!Array.isArray(file.units)||[file.rocks,file.horizons].some(list=>list!==null&&!Array.isArray(list)))return damaged();
  const list=(value:unknown,required:readonly string[],optional:readonly string[])=>value===null?null:(value as unknown[]).map(item=>entry(item,required,optional));
  const display=entry(file.display,['dimensions','quantities']);
  if([display.dimensions,display.quantities].some(value=>typeof value!=='object'||value===null||Array.isArray(value)))return damaged();
  const set={id:file.id,name:file.name,quantities:file.quantities.map(item=>entry(item,['id','name','group'])),mnemonics:file.mnemonics.map(item=>entry(item,['name','quantity'],['unit'])),units:file.units.map(item=>entry(item,['code','spellings'])),display,
    rocks:list(file.rocks,['id','name','color','pattern'],['code']),horizons:list(file.horizons,['id','index','name','color','note'],['parent'])} as unknown as DictionarySet;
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
  count(present?.units??[],next.units,({code})=>code,(a,b)=>a.spellings.join('\n')===b.spellings.join('\n'));
  for(const part of ['dimensions','quantities'] as const)count(Object.entries(present?.display[part]??{}),Object.entries(next.display[part]),([key])=>key,(a,b)=>a[1]===b[1]);
  count(present?.mnemonics??[],next.mnemonics,mnemonicKey,(a,b)=>a.name===b.name);
  for(const kind of ['rocks','horizons'] as const){
    if(!present?.[kind]&&!next[kind])continue;
    const found=differences(kind,listOf(present,kind),listOf(next,kind)),times=(...ways:string[])=>found.filter(({way})=>ways.includes(way)).length;
    result.added+=times('new');result.changed+=times('changed','order');result.absent+=times('gone');result.same+=listOf(next,kind).length-times('new','changed');
  }
  return result;
}

export type EntryState='built-in'|'changed'|'own';
export const entryState=(set:DictionarySet|undefined,quantity:string):EntryState=>isOwnQuantity(quantity)?'own':set&&(Object.hasOwn(set.display.quantities,quantity)||set.mnemonics.some(item=>item.quantity===quantity))?'changed':'built-in';
/** Takes away everything the set adds to a built-in quantity. */
export const restoreEntry=(set:DictionarySet,quantity:string):DictionarySet=>({...showIn(set,'quantities',quantity,''),mnemonics:set.mnemonics.filter(item=>item.quantity!==quantity)});
/** Chooses the display unit of a dimension or of a quantity. An empty one takes the choice away. */
export function showIn(set:DictionarySet,part:keyof DisplaySystem,key:string,unit:string):DictionarySet{
  const chosen=Object.fromEntries(Object.entries({...set.display[part],[key]:unit}).filter(([,unit])=>unit));
  const next={...set,display:{...set.display,[part]:chosen}};
  checkSet(next);
  return next;
}
/** Adds a unit, or puts it in the place of an earlier one, also where the set names that one. Open data keep what they have. */
export function saveUnit(set:DictionarySet,unit:OwnUnitEntry,before?:string):DictionarySet{
  const code=(known:string)=>known===before?unit.code:known,part=(map:Readonly<Record<string,string>>)=>Object.fromEntries(Object.entries(map).map(([key,known])=>[key,code(known)]));
  const next={...set,units:before===undefined?[...set.units,unit]:set.units.map(item=>item.code===before?unit:item),
    display:{dimensions:part(set.display.dimensions),quantities:part(set.display.quantities)},
    mnemonics:set.mnemonics.map(item=>item.unit===before&&before!==undefined?{...item,unit:unit.code}:item)};
  checkSet(next);
  return next;
}
/** Takes away a unit with the mnemonics that count only in it. */
export function removeUnit(set:DictionarySet,code:string):DictionarySet{
  const part=(map:Readonly<Record<string,string>>)=>Object.fromEntries(Object.entries(map).filter(([,unit])=>unit!==code));
  return {...set,units:set.units.filter(item=>item.code!==code),display:{dimensions:part(set.display.dimensions),quantities:part(set.display.quantities)},mnemonics:set.mnemonics.filter(({unit})=>unit!==code)};
}
/** The own unit of a quantity that a file means by a spelling. */
export function ownUnit(set:DictionarySet|undefined,quantity:string,written:string,/** LAS files often shout. */anyCase=false):string|undefined{
  const fold=(text:string)=>anyCase?spelled(text).toLowerCase():spelled(text),key=fold(written),dimension=quantityOf(quantity)?.dimension;
  return key?set?.units.find(unit=>readOwnUnit(unit.code)!.dimension===dimension&&spellingsOf(unit).some(item=>fold(item)===key))?.code:undefined;
}
/** The unit of a LAS curve as its declared quantity reads it: the text of the file, or an own unit that keeps this text as its symbol. */
export function curveUnit(set:DictionarySet|undefined,quantity:string,written:string):string|undefined{
  if(logUnit(quantity,written)!==undefined)return written;
  const own=readOwnUnit(ownUnit(set,quantity,written,true)??'');
  try{return own&&ownUnitCodeOf({...own,symbol:written.trim()});}catch{return own&&ownUnitCodeOf(own);}
}
/** The same unit as its entry in the set, or the built-in code. */
export const meantUnit=(set:DictionarySet|undefined,quantity:string,written:string)=>logUnit(quantity,written)??ownUnit(set,quantity,written,true);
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
  const named=set?.mnemonics.filter(item=>nameKey(item.name)===nameKey(name)&&meantUnit(set,item.quantity,unit)!==undefined)??[];
  const own=choose(named.filter(item=>item.unit!==undefined&&meantUnit(set,item.quantity,unit)===item.unit).map(item=>item.quantity),unit)
    ??choose(named.filter(item=>item.unit===undefined).map(item=>item.quantity),unit);
  if(own)return own;
  const quantity=suggestLogQuantity(name,unit)??Object.keys(dictionary).find(id=>dictionary[id].las?.includes(nameKey(name))&&ownUnit(set,id,unit,true)!==undefined);
  return quantity?{quantity,unit,from:'dictionary'}:undefined;
}
const spelledUnit=(set:DictionarySet|undefined,quantity:string,spelling:string)=>writtenUnits(quantity).find(([,list])=>list.includes(spelling))?.[0]??ownUnit(set,quantity,spelling);
const split=(set:DictionarySet|undefined,header:string)=>splitHeader(header,text=>!!set?.units.some(unit=>spellingsOf(unit).includes(spelled(text))));
/** The unit stays empty unless the header states one that fits. */
export function suggestColumn(set:DictionarySet|undefined,header:string):Suggestion|undefined{
  const [written,spelling]=split(set,header),key=normalizeName(written);
  const whole=normalizeName(header),unitOf=(quantity:string)=>spelling===null||ambiguousUnits.includes(spelling)?'':spelledUnit(set,quantity,spelling);
  // The end of a name such as KP_M can look like a unit, so the whole header is a name too.
  const named=set?.mnemonics.flatMap(item=>{const name=normalizeName(item.name),unit=name===key?unitOf(item.quantity):name===whole?'':undefined;return unit===undefined?[]:[{...item,written:unit}];})??[];
  for(const level of [named.filter(item=>item.unit&&item.unit===item.written),named.filter(item=>!item.unit||!item.written)]){
    const found=choose(level.map(item=>item.quantity),level[0]?.written??'');
    if(found)return found;
  }
  const builtIn=suggestQuantity(header);
  if(builtIn)return {...builtIn,from:'dictionary'};
  // A built-in name can stand with an own unit.
  const quantity=spelling===null?undefined:Object.keys(dictionary).find(id=>{const {headers,symbols}=dictionary[id];return headers?.includes(key)||symbols?.includes(key)&&unitOf(id);});
  return quantity?{quantity,unit:unitOf(quantity)??'',from:'dictionary'}:undefined;
}

/** The header without its unit, when the unit belongs to the quantity. */
function columnName(set:DictionarySet,header:string,quantity:string){
  const [name,spelling]=split(set,header);
  return spelling!==null&&(ambiguousUnits.includes(spelling)||spelledUnit(set,quantity,spelling))?name:header;
}
/**
 * Writes a choice made at import, so that the next file gets it as a suggestion.
 * An earlier meaning of the same name in the same dimension gives way: together they would suggest nothing.
 */
export function remember(set:DictionarySet,choices:readonly {name:string;quantity:string;/** Code of the unit in the file. */unit:string;table?:boolean}[]):DictionarySet{
  let mnemonics=[...set.mnemonics];
  for(const {name,quantity,unit,table} of choices){
    const key=table?normalizeName:nameKey,own=(table?columnName(set,name,quantity):name).trim(),dimension=quantityOf(quantity)?.dimension;
    if(!/[\p{L}\p{N}]/u.test(own)||own.length>maxMnemonic)continue;
    mnemonics=[...mnemonics.filter(item=>key(item.name)!==key(own)||quantityOf(item.quantity)?.dimension!==dimension||item.unit!==undefined&&item.unit!==unit),{name:own,quantity}];
  }
  const next={...set,mnemonics};
  checkSet(next);
  return next;
}

export type Problem={text:string;values?:Record<string,string|number>};
export const problemOf=(error:unknown):Problem=>error instanceof SetError?{text:error.message,values:error.values}:{text:error instanceof Error?error.message:String(error)};
export const freshSet=(name:string):DictionarySet=>({id:crypto.randomUUID(),name,quantities:[],mnemonics:[],units:[],display:noDisplay,rocks:null,horizons:null});
export const freeName=(name:string,taken:readonly string[])=>{
  const names=new Set(taken.map(nameKey));
  let free=name;
  for(let number=2;names.has(nameKey(free));number++)free=name.slice(0,maxName-8)+' ('+number+')';
  return free;
};
