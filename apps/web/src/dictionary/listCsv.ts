import {recognizeTable} from '../../../../src/geolab/table_import.ts';
import {lineage} from '../../../../src/geolab/log_picking.ts';
import {delimited} from '../workspace/tableExport.ts';
import {problemIssue} from '../import/draft.ts';
import {arrangeUnits,parentsOf,unitName} from '../picking/stratigraphy.ts';
import {patterns,rockName} from '../picking/layering.ts';
import {itemName,key,maxCode,maxItemName,maxItems,maxNote,sameItem} from './lists.ts';
import type {ListKind,Lists,Pattern,Rock,Unit} from './lists.ts';
import {SetError} from './setError.ts';

type Translate=(label:string)=>string;
/** Names of the columns in English and Russian. */
const names={code:['code','код'],name:['name','название','имя'],color:['color','цвет'],pattern:['pattern','узор','штриховка'],index:['index','индекс'],parent:['parent','inside','старшее','старшее подразделение','внутри'],note:['note','заметка','примечание']} as const;
type Column=keyof typeof names;
export const listColumns:Record<ListKind,readonly Column[]>={rocks:['code','name','color','pattern'],horizons:['index','name','parent','color','note']};
export type ListRow={/** Number of the data row, from one. */row:number;cells:readonly string[]}&({status:'new'|'same';id:string}|{status:'changed';id:string;/** Columns with other values. */columns:readonly Column[]}|{status:'error';message:string;values:Record<string,string|number>});
export type ListReview<K extends ListKind=ListKind>={rows:ListRow[];/** Columns that are not loaded. */ignored:string[];/** The list with the correct rows. */next:Lists[K]};
const defaultColor='#c9d3dc';
type Draft={row:number;cells:Record<Column,string>;item:Rock|Unit;known?:Rock|Unit;/** Typed parent. */parent:string};

/** Rows are added to the list or change its entries. Entries that the file does not name stay. */
export function reviewList<K extends ListKind>(kind:K,present:Lists[K],bytes:Uint8Array,translations:readonly Translate[],newId:()=>string=()=>(kind==='rocks'?'rock-':'unit-')+crypto.randomUUID()):ListReview<K>{
  const columns=listColumns[kind],{readings,problem,encoding}=recognizeTable(bytes),tongues:readonly Translate[]=[text=>text,...translations];
  const located=readings.map(({table})=>({table,at:Object.fromEntries(columns.map(column=>[column,table.headers.findIndex(header=>(names[column] as readonly string[]).includes(key(header)))])) as Partial<Record<Column,number>>}));
  // One column is enough, and a file with one column has no separator to recognize.
  const read=located.find(({at})=>at.name!>=0);
  if(!read){
    const issue=!readings.length&&problem&&problem.code!=='single'&&problemIssue(problem,encoding);
    throw issue?new SetError(issue.text,issue.values):new SetError(kind==='rocks'?'The table needs the column name and at least one of code, color, pattern.':'The table needs the column name and at least one of index, parent, color, note.');
  }
  const {table,at}=read,has=(column:Column)=>at[column]!==undefined&&at[column]!>=0;
  const called=(items:readonly (Rock|Unit)[])=>{const found=new Map<string,Rock|Unit>();for(const item of items)for(const t of tongues)found.set(key(itemName(kind,item,t)),item);return found;};
  const mine=called(present),errors=new Map<number,{message:string;values:Record<string,string|number>}>(),taken=new Map<string,number>();
  const fail=(row:number,message:string,values:Record<string,string|number>={})=>{if(!errors.has(row))errors.set(row,{message,values});};
  const patternOf=(text:string)=>(Object.keys(patterns) as Pattern[]).find(id=>key(id)===key(text)||tongues.some(t=>key(t(patterns[id]))===key(text)));
  const drafts=table.rows.map((values,index):Draft=>{
    const row=index+1,cells=Object.fromEntries(columns.map(column=>[column,has(column)?(values[at[column]!]??'').trim():''])) as Record<Column,string>,known=mine.get(key(cells.name));
    if(!cells.name)fail(row,'The row has no name.');
    for(const [column,max] of [['name',maxItemName],['code',maxCode],['index',maxCode],['note',maxNote]] as const)if((cells[column]??'').length>max)fail(row,'The text is longer than {count} characters.',{count:max});
    const same=known?.id??key(cells.name),earlier=taken.get(same);
    if(earlier!==undefined)fail(row,'Row {row} has the same name.',{row:earlier});else taken.set(same,row);
    if(cells.color&&!/^#[0-9a-f]{6}$/i.test(cells.color))fail(row,'The color needs the form #a1b2c3.');
    const shared={...known??{id:newId(),name:cells.name,color:defaultColor},...cells.color&&{color:cells.color.toLowerCase()}};
    if(kind==='rocks'){
      const pattern=cells.pattern?patternOf(cells.pattern):(known as Rock|undefined)?.pattern??'solid';
      if(!pattern)fail(row,'The pattern is not known.');
      const {code:before,...rest}=shared as Rock,code=has('code')?cells.code:before;
      return {row,cells,known,parent:'',item:{...rest,...code&&{code},pattern:pattern??'solid'}};
    }
    const unit=known as Unit|undefined;
    return {row,cells,known,parent:cells.parent,item:{...shared,index:has('index')?cells.index:unit?.index??'',note:has('note')?cells.note:unit?.note??''} as Unit};
  });
  const good=()=>drafts.filter(({row})=>!errors.has(row));
  if(kind==='rocks')checkCodes(present as readonly Rock[],good,fail,translations[0]);
  else if(has('parent'))readParents(present as readonly Unit[],drafts,errors,fail,tongues);
  const loaded=good(),changed=new Map(loaded.map(({item})=>[item.id,item]));
  if(present.length+loaded.filter(({known})=>!known).length>maxItems)throw new SetError('The list has more than {count} entries.',{count:maxItems});
  let list:(Rock|Unit)[]=present.map(item=>changed.get(item.id)??item);
  // A new horizon stands after the row above it, which says its age.
  let last='';
  for(const [at,{item,known}] of loaded.entries()){
    if(!known){
      const below=last?undefined:loaded.slice(at).find(row=>row.known)?.item.id,near=list.findIndex(({id})=>id===(last||below));
      const place=kind==='rocks'||near<0?list.length:last?near+1:near;
      list=[...list.slice(0,place),item,...list.slice(place)];
    }
    last=item.id;
  }
  const rows=drafts.map(({row,cells,known,item}):ListRow=>{
    const shown={row,cells:columns.map(column=>cells[column])},error=errors.get(row);
    if(error)return {...shown,status:'error',...error};
    if(!known)return {...shown,status:'new',id:item.id};
    if(sameItem(kind,known,item))return {...shown,status:'same',id:item.id};
    return {...shown,status:'changed',id:item.id,columns:columns.filter(column=>((known as Record<string,unknown>)[column]??'')!==((item as Record<string,unknown>)[column]??''))};
  });
  const used=new Set(Object.values(at));
  return {rows,ignored:table.headers.filter((_,index)=>!used.has(index)),next:(kind==='rocks'?list:arrangeUnits(list as Unit[])) as Lists[K]};
}
type Fail=(row:number,message:string,values?:Record<string,string|number>)=>void;
/** A code can move from one rock to another only when the file gives the first one another code. */
function checkCodes(present:readonly Rock[],good:()=>Draft[],fail:Fail,t:Translate=text=>text){
  for(let found=true;found;){
    found=false;
    const rows=good(),changed=new Set(rows.map(({item})=>item.id)),owner=new Map<string,Rock>(present.filter(({id,code})=>code&&!changed.has(id)).map(rock=>[key(rock.code!),rock]));
    for(const {row,item} of rows){
      const rock=item as Rock,other=rock.code&&owner.get(key(rock.code));
      if(other){fail(row,'The code “{code}” belongs to two rocks: “{name}” and “{other}”.',{code:rock.code!,name:rockName(other,t),other:rockName(rock,t)});found=true;}
      else if(rock.code)owner.set(key(rock.code),rock);
    }
  }
}
/** A parent is a horizon of the list or of a correct row, by its name or by an index that only one of them has. */
function readParents(present:readonly Unit[],drafts:readonly Draft[],errors:ReadonlyMap<number,unknown>,fail:Fail,tongues:readonly Translate[]){
  for(let before=-1;before!==errors.size;){
    before=errors.size;
    const good=drafts.filter(({row})=>!errors.has(row)),fresh=new Map(good.map(({item})=>[item.id,item as Unit])),all=[...present.map(unit=>fresh.get(unit.id)??unit),...good.flatMap(({known,item})=>known?[]:[item as Unit])];
    for(const {row,item,parent} of good){
      const unit=item as Unit;
      delete unit.parent;
      if(!parent)continue;
      const named=all.filter(other=>tongues.some(t=>key(unitName(other,t))===key(parent))),found=named.length?named:all.filter(({index})=>index&&index===parent);
      if(found.length===1)unit.parent=found[0].id;
      else fail(row,found.length?'Several horizons fit the parent “{name}”.':'The parent “{name}” is not in the list or has an error.',{name:parent});
    }
    if(errors.size!==before)continue;
    const parents=parentsOf(all);
    for(const {row,item} of good)try{lineage(item.id,parents);}catch{fail(row,'This parent would make a circle.');}
  }
}

export const listCsv=<K extends ListKind>(kind:K,list:Lists[K],t:Translate)=>{
  const columns=listColumns[kind],byId=new Map<string,Rock|Unit>(list.map(item=>[item.id,item]));
  const cell=(item:Rock|Unit,column:Column)=>column==='name'?itemName(kind,item,t):column==='parent'?(item as Unit).parent?itemName(kind,byId.get((item as Unit).parent!)!,t):'':String((item as Record<string,unknown>)[column]??'');
  return '\ufeff'+[columns,...list.map(item=>columns.map(column=>cell(item,column)))].map(row=>delimited([...row],';')).join('\n')+'\n';
};
