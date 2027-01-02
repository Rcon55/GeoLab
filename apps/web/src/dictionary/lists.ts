import {checkParents} from '../../../../src/geolab/log_picking.ts';
import {initialRocks,isInitialRock,patterns,rockName} from '../picking/layering.ts';
import type {Pattern,Rock} from '../picking/layering.ts';
import {arrangeUnits,initialUnits,isInitialUnit,parentsOf,unitName} from '../picking/stratigraphy.ts';
import type {Unit} from '../picking/stratigraphy.ts';
import {SetError} from './setError.ts';

/** Lists that a project and a set keep whole. Each one is independent of the other. */
export type Lists={rocks:readonly Rock[];horizons:readonly Unit[]};
export type ListKind=keyof Lists;
export type ListItem<K extends ListKind>=Lists[K][number];
/** A function, because these modules import each other and their constants can be not ready yet. */
export const initialList=<K extends ListKind>(kind:K)=>(kind==='rocks'?initialRocks:initialUnits) as readonly (Rock|Unit)[] as Lists[K];
type Translate=(key:string)=>string;
export const itemName=(kind:ListKind,item:Rock|Unit,t:Translate)=>kind==='rocks'?rockName(item,t):unitName(item,t);
export const isInitialItem=(kind:ListKind,id:string)=>kind==='rocks'?isInitialRock(id):isInitialUnit(id);

export const maxItemName=80,maxCode=12,maxNote=2000,maxItems=2000;
const plain=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max&&!/[\u0000-\u0008\u000b-\u001f]/.test(value);
const isColor=(value:unknown)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
export const key=(text:string)=>text.trim().toLocaleLowerCase();
const identity=(text:string)=>text;
const wrong=(name:string):never=>{throw new SetError('The entry “{name}” of a list is not valid.',{name:String(name).slice(0,maxItemName)});};
function checkItems(kind:ListKind,items:readonly (Rock|Unit)[]){
  if(items.length>maxItems)throw new SetError('The list has more than {count} entries.',{count:maxItems});
  const ids=new Set<string>(),names=new Set<string>();
  for(const item of items){
    const {id,name,color}=item;
    if(typeof id!=='string'||!/^[0-9a-zA-Z-]{1,80}$/.test(id)||!plain(name,maxItemName)||name.trim()!==name||!name&&!isInitialItem(kind,id)||!isColor(color))wrong(name||id);
    const shown=key(itemName(kind,item,identity));
    if(ids.has(id)||names.has(shown))throw new SetError('The entry “{name}” of a list is repeated.',{name:itemName(kind,item,identity)});
    ids.add(id);names.add(shown);
  }
}
export function checkRocks(rocks:readonly Rock[]){
  checkItems('rocks',rocks);
  const codes=new Map<string,Rock>();
  for(const rock of rocks){
    if(typeof rock.pattern!=='string'||!Object.hasOwn(patterns,rock.pattern)||rock.code!==undefined&&(!plain(rock.code,maxCode)||!rock.code||rock.code.trim()!==rock.code))wrong(rock.name||rock.id);
    if(!rock.code)continue;
    const other=codes.get(key(rock.code));
    if(other)throw new SetError('The code “{code}” belongs to two rocks: “{name}” and “{other}”.',{code:rock.code,name:rockName(other,identity),other:rockName(rock,identity)});
    codes.set(key(rock.code),rock);
  }
}
export function checkHorizons(units:readonly Unit[]){
  checkItems('horizons',units);
  for(const unit of units)if(!plain(unit.index,maxCode)||!plain(unit.note,maxNote)||unit.parent!==undefined&&typeof unit.parent!=='string')wrong(unit.name||unit.id);
  try{checkParents(units.map(({id})=>id),parentsOf(units));}catch(error){throw new SetError((error as Error).message);}
}

/** Only what the list holds, in one order, so that equal entries are equal as text. */
export const plainRock=({id,code,name,color,pattern}:Rock):Rock=>({id,...code&&{code},name,color:color.toLowerCase(),pattern});
export const plainUnit=({id,index,name,color,note,parent}:Unit):Unit=>({id,index,name,color:color.toLowerCase(),note,...parent&&{parent}});
const text=(kind:ListKind,item:Rock|Unit)=>JSON.stringify(kind==='rocks'?plainRock(item as Rock):plainUnit(item as Unit));
export const sameItem=(kind:ListKind,a:Rock|Unit,b:Rock|Unit)=>text(kind,a)===text(kind,b);
export const sameList=(kind:ListKind,a:readonly (Rock|Unit)[],b:readonly (Rock|Unit)[])=>a===b||a.length===b.length&&a.every((item,index)=>sameItem(kind,item,b[index]));

/** How a list would change if it took everything from another one. */
export type ListDifference={id:string;way:'new'|'changed'|'gone'}|{/** The common horizons stand in another order. */id:'';way:'order'};
/** The order of ages. Places of rocks mean nothing. */
function orderDiffers(present:readonly Unit[],other:readonly Unit[]){
  const places=new Map(other.map(({id},index)=>[id,index])),common=present.flatMap(({id})=>places.get(id)??[]);
  return common.some((place,index)=>index>0&&place<common[index-1]);
}
export function differences<K extends ListKind>(kind:K,present:Lists[K],other:Lists[K]):ListDifference[]{
  const mine=new Map<string,Rock|Unit>(present.map(item=>[item.id,item])),theirs=new Set<string>(other.map(({id})=>id));
  return [...other.flatMap((item):ListDifference[]=>{const own=mine.get(item.id);return !own?[{id:item.id,way:'new'}]:sameItem(kind,own,item)?[]:[{id:item.id,way:'changed'}];}),
    ...present.flatMap(({id}):ListDifference[]=>theirs.has(id)?[]:[{id,way:'gone'}]),
    ...kind==='horizons'&&orderDiffers(present as readonly Unit[],other as readonly Unit[])?[{id:'',way:'order'} as const]:[]];
}
/**
 * Takes the chosen differences. A new horizon stands after the one that it follows in its own list,
 * and brings the parents that are not here yet. `gone` entries are left to the caller: something can use them.
 */
export function takeItems<K extends ListKind>(kind:K,present:Lists[K],other:Lists[K],chosen:ReadonlySet<string>):Lists[K]{
  if(kind==='rocks'){
    const theirs=new Map((other as readonly Rock[]).map(rock=>[rock.id,rock])),mine=new Set(present.map(({id})=>id));
    return [...(present as readonly Rock[]).map(rock=>chosen.has(rock.id)?theirs.get(rock.id)??rock:rock),...(other as readonly Rock[]).filter(({id})=>chosen.has(id)&&!mine.has(id))] as readonly Rock[] as Lists[K];
  }
  const source=other as readonly Unit[],theirs=new Map(source.map(unit=>[unit.id,unit])),taken=new Set<string>();
  let list=[...present as readonly Unit[]];
  for(const unit of source)if(chosen.has(unit.id))for(let now:Unit|undefined=unit;now&&!taken.has(now.id)&&(now===unit||!list.some(({id})=>id===now!.id));now=theirs.get(now.parent??''))taken.add(now.id);
  source.forEach((unit,index)=>{
    if(!taken.has(unit.id))return;
    const at=list.findIndex(({id})=>id===unit.id);
    if(at>=0){list[at]=unit;return;}
    const before=source.slice(0,index).reverse().find(({id})=>list.some(item=>item.id===id)),place=before?list.findIndex(({id})=>id===before.id)+1:0;
    list=[...list.slice(0,place),unit,...list.slice(place)];
  });
  if(chosen.has('')){
    const places=new Map(source.map(({id},index)=>[id,index])),common=list.filter(({id})=>places.has(id)).sort((a,b)=>places.get(a.id)!-places.get(b.id)!);
    list=list.map(unit=>places.has(unit.id)?common.shift()!:unit);
  }
  return arrangeUnits(list) as Lists[K];
}
export type {Pattern,Rock,Unit};
