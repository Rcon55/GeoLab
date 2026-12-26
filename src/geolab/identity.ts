import contract from './identity-v1.json' with {type:'json'};

export type SourceRevisionRef = string;
export type RowRef = string;
export type FieldRef = string;
export type MeasurementRef = string;
export type EntityRef = string;
export type Cardinality = '1:1' | '1:N' | 'N:1' | 'N:M';

const key = (kind:string,...parts:(string|readonly string[])[]) => JSON.stringify([contract.version,kind,...parts]);
const identifier = (value:string) => {
  if (typeof value!=='string'||!value.trim()) throw new Error('Missing scientific identity.');
  return value;
};
export const localSourceRef = (id:string):SourceRevisionRef => key('local',identifier(id));
export const releaseSourceRef = (dataset:string,version:string):SourceRevisionRef => key('release',identifier(dataset),identifier(version));
export function rowRef(source:SourceRevisionRef,ordinal:string):RowRef {
  if (!/^[1-9]\d*$/.test(ordinal)) throw new Error('Invalid source ordinal.');
  return key('row',source,ordinal);
}
export function fieldRef(source:SourceRevisionRef,ordinal:number):FieldRef {
  if (!Number.isSafeInteger(ordinal)||ordinal<0) throw new Error('Invalid source field.');
  return key('field',source,String(ordinal));
}
export const localMeasurementRef = (row:RowRef,field:FieldRef):MeasurementRef => key('cell',row,field);
export const entityRef = (kind:'sample'|'experiment'|'series'|'step',source:SourceRevisionRef,components:readonly string[]):EntityRef => {
  if (!components.length||components.some(value=>!value.trim())) throw new Error('Missing scientific identity.');
  return key(kind,source,components);
};
export function releaseMeasurementRef(source:SourceRevisionRef,experiment:string,series:string,step:string,replicate:number):MeasurementRef {
  if (!Number.isSafeInteger(replicate)||replicate<0) throw new Error('Invalid replicate identity.');
  return key('measurement',source,identifier(experiment),identifier(series),identifier(step),String(replicate));
}

export type TableRelation = {
  id:string; revision:number; left:SourceRevisionRef; right:SourceRevisionRef;
  leftFields:readonly FieldRef[]; rightFields:readonly FieldRef[]; cardinality:Cardinality;
  level:'sample'; direction:'both'; missing:'unlinked'; repeats:'preserve';
};
export type RelationRow = {id:RowRef; components:readonly (string|null)[]};
export type RelationGroup = {key:string; left:RowRef[]; right:RowRef[]};

function inSource(ref:string,kind:'row'|'field',source:SourceRevisionRef){
  try{const parts:unknown=JSON.parse(ref);return Array.isArray(parts)&&parts.length===4&&parts[0]===contract.version&&parts[1]===kind&&parts[2]===source&&typeof parts[3]==='string'&&(kind==='row'?/^[1-9]\d*$/:/^(0|[1-9]\d*)$/).test(parts[3]);}
  catch{return false;}
}

export function inspectRelation(relation:TableRelation,left:Iterable<RelationRow>,right:Iterable<RelationRow>) {
  if (!relation.id||!Number.isSafeInteger(relation.revision)||relation.revision<1||relation.level!=='sample'||relation.direction!=='both'||relation.missing!=='unlinked'||relation.repeats!=='preserve'||relation.left===relation.right||!relation.leftFields.length||relation.leftFields.length!==relation.rightFields.length||!['1:1','1:N','N:1','N:M'].includes(relation.cardinality)||
      new Set(relation.leftFields).size!==relation.leftFields.length||new Set(relation.rightFields).size!==relation.rightFields.length||!relation.leftFields.every(field=>inSource(field,'field',relation.left))||!relation.rightFields.every(field=>inSource(field,'field',relation.right))) throw new Error('Choose distinct sources and corresponding key fields.');
  const groups = new Map<string,RelationGroup>();
  const missing = {left:[] as RowRef[],right:[] as RowRef[]};
  const byRow = new Map<RowRef,RelationGroup>();
  const rowSide = new Map<RowRef,'left'|'right'>();
  for (const [side,rows] of [['left',left],['right',right]] as const) {
    for (const row of rows) {
      if(!inSource(row.id,'row',relation[side])||rowSide.has(row.id)||row.components.length!==relation.leftFields.length) throw new Error('Invalid relation record identity or key.');
      rowSide.set(row.id,side);
      if(row.components.some(value=>value===null||!value.trim())) {missing[side].push(row.id);continue;}
      const k=JSON.stringify(row.components);
      let group=groups.get(k);
      if(!group){group={key:k,left:[],right:[]};groups.set(k,group);}
      group[side].push(row.id);byRow.set(row.id,group);
    }
  }
  const matched:RelationGroup[]=[], leftOnly:RelationGroup[]=[],rightOnly:RelationGroup[]=[],violations:RelationGroup[]=[];
  let potentialPairs=0, leftRows=0,rightRows=0;
  for(const group of groups.values()) {
    const a=group.left.length,b=group.right.length;
    if(!a||!b){(a?leftOnly:rightOnly).push(group);continue;}
    matched.push(group);leftRows+=a;rightRows+=b;potentialPairs+=a*b;
    if((relation.cardinality.startsWith('1')&&a>1)||(relation.cardinality.endsWith('1')&&b>1))violations.push(group);
  }
  return {relation,matched,leftOnly,rightOnly,missing,violations,potentialPairs,leftRows,rightRows,byRow,rowSide};
}
export type RelationIndex=ReturnType<typeof inspectRelation>;
export function projectRelation(index:RelationIndex,selected:Iterable<RowRef>):Set<RowRef> {
  const result=new Set<RowRef>(), visited={left:new Set<RelationGroup>(),right:new Set<RelationGroup>()};
  if(index.violations.length)return result;
  for(const row of selected){
    const group=index.byRow.get(row),side=index.rowSide.get(row);
    if(!group||!side||visited[side].has(group))continue;
    visited[side].add(group);
    for(const target of group[side==='left'?'right':'left'])result.add(target);
  }
  return result;
}
