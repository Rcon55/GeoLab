import {parseNumber,fieldsFor} from '../../../src/geolab/table_query.ts';
import type {Decimal,RawRecord,TableSchema} from '../../../src/geolab/table_query.ts';
import {baseQuantity,applyRule,unitCodes,unitConversion,unitLabel,unitRule,unitFactor} from '../../../src/geolab/units/dictionary.ts';
import type {Table} from './data';
import type {Row} from './databaseQuery';
import {pairGroups} from './scientificQuery.ts';
import type {Group} from './scientificQuery';
import {sampleIdentity} from './scientificIdentity.ts';
import {propertyQuantity,sourceGroups} from './subsets.ts';
import type {AnalysisSource} from './subsets';

/** A column or a measurement group that can stand on an axis. */
export type AxisOption={key:string;label:string;name:string;quantity?:string;unit?:string;method?:string;column?:number;group?:Group};
export function axisOptions(source:AnalysisSource):AxisOption[]{
  if(source.local){
    const {table,units,identity}=source.local;
    return table.headers.map((name,column)=>({key:identity.fields[column],label:name,name,column,quantity:units?.[column]?.quantity||undefined,unit:units?.[column]?.unit||undefined}));
  }
  return source.scientific?sourceGroups(source.scientific).map(group=>({key:group.key,label:group.label+' ('+group.sampleCount+')',name:group.property,
    quantity:propertyQuantity(group.property),unit:group.unit,method:group.method,group})):[];
}
const convertible=(option:AxisOption)=>!!option.quantity&&!!option.unit&&!!unitRule(option.quantity,option.unit);

/** Fields of the same quantity. Without them, kinds of one built-in quantity. */
export function sameQuantity({quantity}:Pick<AxisOption,'quantity'>,options:readonly AxisOption[]){
  const known=options.filter(convertible),exact=known.filter(option=>option.quantity===quantity);
  return exact.length?exact:known.filter(option=>baseQuantity(option.quantity)===baseQuantity(quantity));
}
export type AxisMatch={option:AxisOption}|{problem:'undeclared'|'none'|'choose';options:AxisOption[]};
/** Finds the field of another source for the quantity of an axis. Several candidates are left to the user. */
export function matchAxis(primary:AxisOption,options:readonly AxisOption[],chosen?:string):AxisMatch{
  if(!convertible(primary))return {problem:'undeclared',options:[]};
  const matches=sameQuantity(primary,options);
  const option=matches.find(item=>item.key===chosen)??(matches.length===1?matches[0]:undefined);
  return option?{option}:{problem:matches.length?'choose':'none',options:matches};
}

export type ComparisonSeries={id:string;name:string;source:AnalysisSource;members?:ReadonlySet<string>;x:AxisOption;y:AxisOption};
type Origin={source:AnalysisSource;row?:number;columns?:[number,number];measurements?:Row[]};
export type Comparison={
  table:Table;schema:TableSchema;records:RawRecord[];rowIds:string[];labels:string[];origins:Origin[];
  excluded:{sample:string;label:string;measurements:Row[];status:'ambiguous'|'missing'}[];
  points:ReadonlyMap<string,number>;overlay:ReadonlyMap<string,string>;
};
type Entry={x:string;y:string;series:ComparisonSeries;rowId:string;label:string;origin:Origin};

function converter(option:AxisOption,axis:AxisOption,decimal:Decimal){
  // An own unit belongs to both quantities, as their dimension is one.
  const rule=convertible(option)&&convertible(axis)&&option.unit!==axis.unit?unitConversion(option.quantity!,option.unit!,axis.unit!)??{factor:1,offset:0}:{factor:1,offset:0};
  return (raw:string)=>{
    if(!raw.trim())return '';
    const value=parseNumber(raw,decimal);
    // The combined table uses a decimal point, so text that is not a number must not start to look like one.
    return value===null?'#'+raw:String(applyRule(value,rule));
  };
}

/** Puts every series into one table. X and Y name the axes, their units become the units of the table. */
export function compareSeries(series:readonly ComparisonSeries[],axes:{x:AxisOption;y:AxisOption},label:(option:AxisOption)=>string=option=>option.name):Comparison{
  const excluded:Comparison['excluded']=[];
  const parts=series.map(item=>{
    const {source,members,x,y}=item,entries:Entry[]=[];
    if(source.local){
      const {table,identity,decimal}=source.local;
      const convertX=converter(x,axes.x,decimal),convertY=converter(y,axes.y,decimal);
      for(const [row,cells] of table.rows.entries()){
        const rowId=identity.rows[row];
        if(members&&!members.has(rowId))continue;
        entries.push({x:convertX(cells[x.column!]??''),y:convertY(cells[y.column!]??''),series:item,rowId,label:identity.ordinals[row],
          origin:{source,row,columns:[x.column!,y.column!]}});
      }
    }else if(source.scientific&&x.group&&y.group&&x.key!==y.key){
      const convertX=converter(x,axes.x,'.'),convertY=converter(y,axes.y,'.');
      const samples=members?source.scientific.samples.filter(sample=>members.has(sampleIdentity(sample))):source.scientific.samples;
      const pairs=pairGroups(samples,x.group,y.group,'',true),onX=new Set(x.group.rows);
      for(const [index,{sample,measurements}] of pairs.references.entries()){
        const cells=pairs.table.rows[index],name=cells[2];
        // Unpaired samples keep their reason and never become points.
        if(!cells[0]&&!cells[1]){
          const count=measurements.filter(row=>onX.has(row)).length;
          excluded.push({sample,label:item.name+' · '+name,measurements,status:count>1||measurements.length-count>1?'ambiguous':'missing'});
          continue;
        }
        entries.push({x:convertX(cells[0]),y:convertY(cells[1]),series:item,rowId:sample,label:name,origin:{source,measurements}});
      }
    }
    return entries;
  });
  // Series take turns, so the display limit of a chart never hides the last ones.
  const entries:Entry[]=[];
  for(let index=0,longest=Math.max(0,...parts.map(part=>part.length));index<longest;index++)
    for(const part of parts)if(index<part.length)entries.push(part[index]);
  const points=new Map(series.map(item=>[item.id,0]));
  for(const entry of entries)
    if(parseNumber(entry.x,'.')!==null&&parseNumber(entry.y,'.')!==null)points.set(entry.series.id,points.get(entry.series.id)!+1);
  const header=(option:AxisOption)=>{const name=label(option).replace(/ \[.*\]$/,'');return option.unit?name+' ['+unitLabel(option.unit)+']':name;};
  const table:Table={headers:[header(axes.x),header(axes.y),'Series ID','Series','Dataset','Record'],
    rows:entries.map(entry=>[entry.x,entry.y,entry.series.id,entry.series.name,entry.series.source.name,entry.label])};
  const schema:TableSchema={source:'comparison',revision:'original',decimal:'.',fields:fieldsFor('comparison',table.headers)};
  for(const [index,axis] of [axes.x,axes.y].entries()){
    const canonical=convertible(axis)?unitCodes(axis.quantity!)[0]:undefined;
    Object.assign(schema.fields[index],{quantity:convertible(axis)?axis.quantity:undefined,unit:axis.unit,analysisUnit:canonical});
  }
  return {table,schema,excluded,points,overlay:new Map(series.map(item=>[item.id,item.name])),
    records:table.rows.map((cells,index)=>({ordinal:String(index+1),ref:entries[index].rowId,cells})),
    rowIds:entries.map(entry=>entry.rowId),labels:entries.map(entry=>entry.series.name+' · '+entry.label),origins:entries.map(entry=>entry.origin)};
}
