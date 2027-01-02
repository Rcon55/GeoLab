import {applyRule} from '../../../../src/geolab/units/dictionary.ts';
import type {UnitRule} from '../../../../src/geolab/units/dictionary.ts';
import {sampleIdentity} from '../scientificIdentity.ts';
import type {Group} from '../scientificQuery';
import type {Table,Decimal} from '../data';
import {numberCell} from '../data.ts';
import type {Point} from './model';
import type {DiskWindow} from '../project/pairWindow';
import {numericColors} from './numericColor.ts';

type Summary={missing:number;invalid:number;ambiguous:number;valid:number};
function paint(values:Map<string,number|null>,counts:Summary,log:boolean,extent?:{min:number|null;max:number|null}){
  const range=extent?new Map([['min',extent.min],['max',extent.max]]):values;
  const scale=numericColors(range,log);
  const colors=new Map<number,string>();
  for(const [key,value] of values)colors.set(Number(key),scale.color(value));
  return {min:scale.min,max:scale.max,...counts,colors};
}

export function scalarColor(samples:{index:number;sample:string}[],group:Group,log:boolean,rule:UnitRule={factor:1,offset:0}){
  const matches=new Map<string,Group['rows']>();
  for(const row of group.rows){
    const ref=sampleIdentity(row);
    const rows=matches.get(ref)??[];
    rows.push(row);matches.set(ref,rows);
  }
  const counts={missing:0,invalid:0,ambiguous:0,valid:0},values=new Map<string,number|null>();
  for(const {index,sample} of samples){
    const candidates=matches.get(sample)??[];
    const v=candidates[0]?.value;
    const amount=typeof v==='number'?applyRule(v,rule):null;
    let value:number|null=null;
    if(candidates.length>1)counts.ambiguous++;
    else if(v==null||v==='')counts.missing++;
    else if(amount===null||!Number.isFinite(amount)||(log&&amount<=0))counts.invalid++;
    else {counts.valid++;value=amount;}
    values.set(String(index),value);
  }
  return paint(values,counts,log);
}

export function fieldColors(points:Point[],table:Table,index:number,decimal:Decimal,log:boolean,rule:UnitRule,window?:DiskWindow){
  const counts={missing:0,invalid:0,ambiguous:0,valid:0},values=new Map<string,number|null>();
  for(const point of points){
    const raw=table.rows[point.rowId]?.[index]??'';
    const n=numberCell(raw,decimal),value=n===null?null:applyRule(n,rule);
    if(!raw.trim())counts.missing++;
    else if(value===null||!Number.isFinite(value)||(log&&value<=0))counts.invalid++;
    else counts.valid++;
    values.set(String(point.rowId),value);
  }
  const stats=window?.colorSummary;
  return paint(values,stats??counts,log,stats&&{
    min:stats.min===null?null:applyRule(stats.min,rule),max:stats.max===null?null:applyRule(stats.max,rule),
  });
}
