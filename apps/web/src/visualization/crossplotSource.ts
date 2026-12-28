import {fieldsFor} from '../../../../src/geolab/table_query';
import {localSourceRef} from '../../../../src/geolab/identity';
import type {RawRecord,TableSchema} from '../../../../src/geolab/table_query';
import type {CrossplotQuery,Exclusion} from '../../../../src/geolab/crossplot_query';
import type {Table,Decimal} from '../data';
import type {Row} from '../databaseQuery';
import {measurementIdentity,sampleIdentity,releaseScope} from '../scientificIdentity';
import type {QueryInput} from '../scientificQuery';
import {measurementGroups} from '../scientificQuery';
import {propertyQuantity} from '../subsets';

export type InputPairs={
  schema:TableSchema;
  records:RawRecord[];
  scalar?:{sample:string;measurements:string[];status:'ambiguous'|'missing'|'eligible'}[];
  pairing:NonNullable<CrossplotQuery['pairing']>;
  groups?:ReturnType<typeof measurementGroups>['groups'];
  /** Names of the records when their position says too little, as in a comparison. */
  labels?:readonly string[];
  inspectExcluded?:(measurements:Row[])=>void;
  excluded?:{sample:string;label:string;measurements:Row[];status:Exclusion}[];
};

export function wideInput(table:Table,decimal:Decimal):InputPairs{
  const source=localSourceRef('preview');
  return {schema:{source,decimal,fields:fieldsFor(source,table.headers),revision:'original'},
    records:table.rows.map((cells,index)=>({ordinal:String(index+1),cells})),pairing:{kind:'wide'}};
}

/** Finds the measurement groups behind the paired columns of a published table. */
export function publishedPair(groups:ReturnType<typeof measurementGroups>['groups'],references:{sample:string;measurements:Row[]}[]){
  const resolve=(role:number)=>{
    const anchor=references.find(pair=>pair.measurements.length===2);
    if(!anchor)throw new Error("Invalid scalar provenance.");
    const ref=measurementIdentity(anchor.measurements[role]);
    const group=groups.find(g=>g.rows.some(row=>sampleIdentity(row)===anchor.sample&&measurementIdentity(row)===ref));
    if(!group)throw new Error('Invalid scalar provenance.');
    return group;
  };
  return {x:resolve(0),y:resolve(1)};
}

export function publishedInput(data:QueryInput,table:Table,references:{sample:string;measurements:Row[]}[],inspectExcluded:NonNullable<InputPairs['inspectExcluded']>):InputPairs{
  const groups=measurementGroups(data).groups;
  const {x:left,y:right}=publishedPair(groups,references);
  const source=JSON.stringify([...new Set(references.map(pair=>releaseScope(pair.measurements[0])))].sort());
  const schema:TableSchema={source,revision:'original',decimal:'.',fields:fieldsFor(source,table.headers)};
  for(const [index,group] of [left,right].entries()){
    schema.fields[index].unit=group.unit;
    schema.fields[index].quantity=propertyQuantity(group.property)??group.property;
  }
  const records=table.rows.map((cells,index)=>{
    const pair=references[index];
    return {ordinal:String(index+1),ref:pair.sample,cells,measurements:pair.measurements.map(measurementIdentity)};
  });
  const scalar=references.map(pair=>({sample:pair.sample,status:'eligible' as const,
    measurements:pair.measurements.map(row=>measurementIdentity(row)??'')}));
  const candidates=new Map<string,Row[]>();
  const ambiguous=new Set<string>();
  for(const group of [left,right]){
   const seen=new Set<string>();
   for(const row of group.rows){
    const key=sampleIdentity(row);
    const values=candidates.get(key)??[];
    if(seen.has(key))ambiguous.add(key);
    seen.add(key);values.push(row);candidates.set(key,values);
   }
  }
  const paired=new Set(references.map(pair=>pair.sample));
  const excluded=data.samples.flatMap(row=>{
    const sample=sampleIdentity(row);
    if(paired.has(sample))return [];
    const measurements=candidates.get(sample)??[];
    const duplicate=ambiguous.has(sample);
    return [{sample,label:String(row.sample_id??sample),measurements,status:duplicate?'ambiguous' as const:'missing' as const}];
  });
  return {schema,records,scalar,groups,excluded,inspectExcluded,pairing:{kind:'scalar',xGroup:left.key,yGroup:right.key}};
}
