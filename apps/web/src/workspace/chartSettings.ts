import type {Filter} from '../explorerData';
import type {TableSort} from '../../../../src/geolab/table_query.ts';
import type {ChartStyle} from '../visualization/ChartStylePanel';

/** Settings of one chart as plain JSON values. They hold no rows of the data. */
export type KeptSettings=Map<string,unknown>;
export type SavedSettings={version:1;values:Record<string,unknown>};
/** Turns a value of a component into JSON and back. */
export type Codec<T>={write:(value:T)=>unknown;read:(stored:unknown)=>T};

const listeners=new Set<()=>void>();
/** Settings change in place, so the project learns here that it has something to save. */
export function onSettingsChange(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};}
export const settingsChanged=()=>{for(const listener of listeners)listener();};

export const saveSettings=(kept:KeptSettings):SavedSettings=>({version:1,values:JSON.parse(JSON.stringify(Object.fromEntries(kept)))});
export function readSettings({version,values}:SavedSettings):KeptSettings{
  if(version!==1)throw new Error('Unsupported version of chart settings.');
  return new Map(Object.entries(values));
}
export const copySettings=(kept:KeptSettings)=>readSettings(saveSettings(kept));

export const setCodec:Codec<Set<string>>={write:value=>[...value],read:stored=>new Set(stored as string[])};
export const mapCodec=<T,>():Codec<ReadonlyMap<string,T>>=>({write:value=>[...value],read:stored=>new Map(stored as [string,T][])});

export type FieldName={ref:string;name:string};
/** A stored field. The name tells the user which field is gone. */
type StoredField={field:string;name:string};
/** Keeps a column by the identity of its field. A field that is gone gives -1, never its neighbour. */
export const fieldCodec=(fields:readonly FieldName[]):Codec<number>=>({
  write:index=>fields[index]?{field:fields[index].ref,name:fields[index].name} satisfies StoredField:null,
  read:stored=>stored?fields.findIndex(field=>field.ref===(stored as StoredField).field):-1,
});
/** Names of stored fields that the data no longer has. */
export function missingFields(kept:KeptSettings|undefined,keys:readonly string[],fields:readonly FieldName[]):string[]{
  const stored=keys.flatMap(key=>kept?.get(key)??[]) as StoredField[];
  return [...new Set(stored.filter(item=>item.field&&!fields.some(field=>field.ref===item.field)).map(item=>item.name))];
}

/** Settings of a table. Columns that are gone are dropped, and `missingFields` names their filters and sorting. */
export function tableCodecs(fields:readonly FieldName[]){
  const at=(ref:string)=>fields.findIndex(field=>field.ref===ref),name=(ref:string)=>fields[at(ref)]?.name??ref;
  const known=(refs:unknown)=>(refs as string[]).map(at).filter(index=>index>=0);
  const write=(columns:number[])=>columns.map(index=>fields[index].ref);
  return {
    hidden:{write,read:known} satisfies Codec<number[]>,
    // Columns that appeared later follow the ordered ones.
    order:{write,read:stored=>{const order=known(stored);return [...order,...fields.flatMap((_,index)=>order.includes(index)?[]:index)];}} satisfies Codec<number[]>,
    widths:{write:value=>Object.fromEntries(Object.entries(value).map(([index,width])=>[fields[Number(index)].ref,width])),
      read:stored=>Object.fromEntries(Object.entries(stored as Record<string,number>).flatMap(([ref,width])=>at(ref)<0?[]:[[at(ref),width]]))} satisfies Codec<Record<number,number>>,
    sort:{write:value=>value.map(item=>({...item,name:name(item.field)})),
      read:stored=>(stored as (TableSort&{name:string})[]).filter(item=>at(item.field)>=0).map(({name:_,...item})=>item)} satisfies Codec<TableSort[]>,
    filters:{write:value=>value.map(({column,...filter})=>({...filter,field:fields[column].ref,name:fields[column].name})),
      read:stored=>(stored as (Omit<Filter,'column'>&{field:string;name:string})[]).filter(item=>at(item.field)>=0)
        .map(({field,name:_,...filter})=>({...filter,column:at(field)}))} satisfies Codec<Filter[]>,
  };
}

/** Limits and units belong to the measurement of an axis, so another measurement starts without them. */
export function forgetAxes(kept:KeptSettings){
  for(const key of ['xBounds','yBounds','xUnit','yUnit'])kept.delete(key);
  if(kept.has('style'))kept.set('style',{...kept.get('style') as ChartStyle,xStep:null,yStep:null});
}
