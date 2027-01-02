import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import {logUnit,unitLabel,unitRule} from '../../../../src/geolab/units/dictionary.ts';
import type {LogSource} from '../logs/logSource.ts';
import type {AnalysisSource} from '../subsets.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {OriginRecord} from '../workspace/OriginDialog.tsx';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {pickingSourceId} from '../workspace/screens.ts';
import {rockName} from './layering.ts';
import type {Layering,Rock} from './layering.ts';
import {movesAnything,shiftRange,tieShift} from './matching.ts';
import type {DepthMatch} from './matching.ts';
import {bedHorizon} from './stratigraphy.ts';
import type {Strata,Unit} from './stratigraphy.ts';
import {allReadings,boundsOf,firstMethod,isCore,methodNames,seriesOf} from './readings.ts';
import type {AllReadings,Series} from './readings.ts';

type Translate=(text:string)=>string;
/** Rows need numbers. This one follows the identity of the bed, so a bed keeps its category when others come and go. */
export function bedRow(layering:string,bed:string){
  const hex=/^bed-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.exec(bed)?.[1].replaceAll('-','');
  return rowRef(localSourceRef(layering),hex?BigInt('0x1'+hex).toString():'1'+[...bed].map(letter=>String(letter.codePointAt(0)).padStart(7,'0')).join(''));
}
/** Numbers of the fields never change, so charts keep their axes. Places 9 to 99 wait for more properties of beds. */
const own={name:0,rock:1,top:2,base:3,thickness:4,inset:5,match:6,horizon:7,code:8},valueField=(column:number)=>column*100;
/** A shift down is positive and says so. */
export const shiftText=(shift:number,language?:string)=>{const value=Number(shift.toFixed(3)),size=Math.abs(value);return (value>0?'+':value<0?'−':'')+(language?size.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:3}):size);};
const text=(value:number|null)=>value===null?'':String(Number(value.toPrecision(10)));
const named=(name:string,unit:string)=>unit?`${name} [${unitLabel(unit)}]`:name;

export type ReadingTable={table:IdentifiedTable;series:ReadonlyMap<number,Series|undefined>;readings:AllReadings;/** Places of the interpreted beds among all beds. */beds:readonly number[]};
/** A row for every interpreted bed. The way, the number of samples and the value from samples stand beside each value. */
export function readingTable(layering:Layering,name:string,rocks:readonly Rock[],logs:readonly LogSource[],cores:readonly AnalysisSource[],t:Translate,match?:DepthMatch,ages?:{strata:Strata;units:readonly Unit[]}):ReadingTable{
  const id=pickingSourceId(layering),source=localSourceRef(id),{columns,inset}=layering.readings;
  const series=new Map(columns.map(column=>[column.id,seriesOf(column,logs,cores,match)])),readings=allReadings(layering,series),beds=layering.beds.flatMap((bed,index)=>bed.skip?[]:[index]);
  type Field={number:number;header:string;cell:(index:number)=>string;unit?:{quantity:string;unit:string}};
  const depth={quantity:'depth_m',unit:'m'},rockOf=new Map(rocks.map(rock=>[rock.id,rock]));
  const fields:Field[]=[
    {number:own.name,header:t('Bed'),cell:index=>layering.beds[index].name||String(index+1)},
    {number:own.rock,header:t('Lithology'),cell:index=>{const rock=rockOf.get(layering.beds[index].rock??'');return rock?rockName(rock,t):'';}},
    ...rocks.some(({code})=>code)?[{number:own.code,header:t('Rock code'),cell:(index:number)=>rockOf.get(layering.beds[index].rock??'')?.code??''}]:[],
    ...ages?.strata.tops.length?[{number:own.horizon,header:t('Horizon'),cell:(index:number)=>bedHorizon(layering,index,ages.strata,ages.units,t)}]:[],
    {number:own.top,header:named(t('Top'),'m'),unit:depth,cell:index=>text(boundsOf(layering,index).top)},
    {number:own.base,header:named(t('Base'),'m'),unit:depth,cell:index=>text(boundsOf(layering,index).base)},
    {number:own.thickness,header:named(t('Thickness'),'m'),cell:index=>{const {top,base}=boundsOf(layering,index);return text(base-top);}},
    ...columns.flatMap((column):Field[]=>{
      const of=(index:number)=>readings.get(column.id)!.get(layering.beds[index].id)!,{quantity}=series.get(column.id)??{},first=valueField(column.id);
      // A curve keeps the text of its file, core has the code of its unit.
      const code=quantity?unitRule(quantity,column.unit)?column.unit:logUnit(quantity,column.unit):undefined;
      // Two files can give curves with one name.
      const name=(columns.some(item=>item!==column&&item.name===column.name)?column.name+' #'+column.id:column.name);
      return [{number:first,header:named(name,column.unit),cell:index=>text(of(index).value),unit:quantity&&code?{quantity,unit:code}:undefined},
        {number:first+1,header:name+': '+t('way'),cell:index=>{const {manual,value}=of(index);return manual?t('By hand'):value===null?'':t(methodNames[column.method]);}},
        {number:first+2,header:name+': '+t('depth samples'),cell:index=>{const {taken}=of(index);return taken?String(taken.count):'';}},
        {number:first+3,header:named(name+': '+t(methodNames[column.method]).toLocaleLowerCase(),column.unit),cell:index=>text(of(index).taken?.value??null)}];
    }),
    {number:own.inset,header:named(t('Inset'),'m'),cell:()=>text(inset)},
    // The table says so itself, because it can leave Studio.
    ...movesAnything(match)?[{number:own.match,header:t('Depth match'),cell:()=>t(match!.on?'applied':'not applied')}]:[],
  ];
  return {series,readings,beds,table:{id,name,decimal:'.',table:{headers:fields.map(field=>field.header),rows:beds.map(index=>fields.map(field=>field.cell(index)))},
    units:Object.fromEntries(fields.flatMap(({unit},index)=>unit?[[index,unit]]:[])),
    identity:{source,rows:beds.map(index=>bedRow(layering.id,layering.beds[index].id)),fields:fields.map(field=>fieldRef(source,field.number)),ordinals:beds.map(index=>String(index+1)),checksum:null,parsing:{}}}};
}
/** Where the values of a bed come from. */
export function readingOrigins({readings:{columns,inset},beds,boundaries}:Layering,{table,series,readings,beds:shown}:ReadingTable,row:number,t:Translate):OriginRecord[]{
  const index=shown[row],bed=beds[index];
  if(!bed)return [];
  return columns.map(column=>{
    const {taken,manual,value}=readings.get(column.id)!.get(bed.id)!,{source,checksum,ties,shifted}=series.get(column.id)??{},range=ties&&shiftRange(ties.map(tieShift)),edge=isCore(column)?0:inset;
    const from=Number((boundaries[index].depth+edge).toFixed(4)),to=Number((boundaries[index+1].depth-edge).toFixed(4));
    return {source:source??t('Not in the session'),locator:taken?.depth!=null?taken.depth+' m':from<=to?from+'–'+to+' m':'',field:column.name,value,unit:unitLabel(column.unit),id:table.identity.rows[row],checksum,
      context:[t(manual?'By hand':methodNames[column.method]),manual&&taken?.value!=null&&t(methodNames[column.method])+': '+text(taken.value),taken&&t('depth samples')+': '+taken.count,(range||shifted)&&t('depths after matching')+(range?': '+[...new Set([range.least,range.most].map(shift=>shiftText(shift)))].join('…')+' m':'')].filter(Boolean).join(' · ')};
  });
}

export type ReadingChart='crossplot'|'histogram'|'table';
/** An ordinary chart that starts with the first read curves. */
export function readingChartSettings(layering:Layering,kind:ReadingChart,quantityOf:(column:number)=>string|undefined):KeptSettings{
  const kept:KeptSettings=new Map(),{columns}=layering.readings,source=localSourceRef(pickingSourceId(layering));
  const field=({id,name}:typeof columns[number])=>({field:fieldRef(source,valueField(id)),name}),wide=({id,method}:typeof columns[number])=>method==='geometric'||firstMethod(quantityOf(id))==='geometric';
  if(kind==='histogram'&&columns.length)kept.set('column',field(columns[0]));
  if(kind==='crossplot'&&columns.length>1){
    const [x,y]=columns;
    kept.set('axes',{x:field(x).field,y:field(y).field,logX:wide(x),logY:wide(y)});
    kept.set('axisNames',[field(x),field(y)]);
    kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
  }
  return kept;
}
