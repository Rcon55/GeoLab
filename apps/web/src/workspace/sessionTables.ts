import {useEffect,useMemo,useState} from 'react';
import type {QueryInput} from '../scientificQuery';
import type {TableSource} from '../explorerData';
import {sourceIdentity} from '../explorerData';
import type {PublicSource} from '../publicData';
import {measurementGroups,pairGroups} from '../scientificQuery';
import type {SessionSnapshot} from '../project/snapshot';
import type {PanelSource} from './DockWorkspace';
import type {IdentifiedTable} from './relations';
import {mapLocalCurves} from './relations';
import {initialHistory,effectivePatches,prepareCorrection,undo,redo,reset} from '../../../../src/geolab/corrections';
import type {History,Request} from '../../../../src/geolab/corrections';
import {memorySchema,memoryRecords} from './tableAdapter';
import type {CorrectionControls} from './TableView';
import type {AnalysisSource} from '../subsets';

/** Everything the open datasets share: tables with corrections, the relationship between them, and units. */
export function useSessionTables(datasets:TableSource[],publicDatasets:PublicSource[],initial:Pick<SessionSnapshot,'histories'|'relation'|'mapped'|'units'>){
 const [histories,setHistories]=useState(initial.histories);
 const corrected=useMemo(()=>Object.entries(histories).filter(([,history])=>history.operations.length).map(([id])=>id),[histories]);
 const [relation,setRelation]=useState(initial.relation);
 const [mapped,setMapped]=useState(initial.mapped);
 const [units,setUnits]=useState(initial.units);
 const tables=useMemo<IdentifiedTable[]>(()=>datasets.map(source=>({...source,identity:source.identity??sourceIdentity(source.id,source.table)})),[datasets]);
 useEffect(()=>{setHistories(previous=>{const next=Object.fromEntries(Object.entries(previous).filter(([id])=>tables.some(table=>table.id===id)));return Object.keys(next).length===Object.keys(previous).length?previous:next;});},[tables]);
 function materialize(source:IdentifiedTable,revision?:string):IdentifiedTable{
  const history=histories[source.id]??initialHistory(),patches=effectivePatches(history,revision??history.current);
  if(!patches.size)return source;
  const byRow=new Map<string,Map<string,string>>();for(const patch of patches.values()){let cells=byRow.get(patch.row);if(!cells){cells=new Map();byRow.set(patch.row,cells);}cells.set(patch.field,patch.newValue);}
  const rows=source.table.rows.map((row,index)=>{const patch=byRow.get(source.identity.rows[index]);return patch?row.map((cell,column)=>patch.get(source.identity.fields[column])??cell):row;});
  return {...source,table:{...source.table,rows}};
 }
 const prepared=useMemo(()=>new Map(tables.map(source=>[source.id,materialize(source)])),[tables,histories]);
 function protectedColumns(source:IdentifiedTable){return relation?.leftId===source.id?relation.leftColumns:relation?.rightId===source.id?[...relation.rightColumns,...Object.entries(mapped?.mapping??{}).filter(([key,value])=>typeof value==='number'&&!['pressure','saturation'].includes(key)).map(([,value])=>Number(value))]:[];}
 function hasPatches(sourceId:string,fields:string[]){return [...effectivePatches(histories[sourceId]??initialHistory()).values()].some(p=>fields.includes(p.field));}
 function correctionControls(source:IdentifiedTable,protectedColumns:number[]):CorrectionControls{
  const history=histories[source.id]??initialHistory(),schema=memorySchema(source,history.current),protectedFields=new Set(protectedColumns.map(i=>schema.fields[i]?.ref).filter(Boolean));
  const update=(next:History)=>{if([...effectivePatches(next).values()].some(p=>protectedFields.has(p.field)))throw new Error('Correction conflicts with protected source fields.');setHistories(previous=>({...previous,[source.id]:next}));};
  return {history,protectedFields,apply:(requests:Request[],author:string,reason:string)=>update(prepareCorrection(schema,memoryRecords(source,source.identity.rows),history,requests,protectedFields,author,reason,crypto.randomUUID(),new Date().toISOString())),undo:()=>update(undo(history)),redo:()=>update(redo(history)),reset:()=>update(reset(history,schema.source,crypto.randomUUID(),new Date().toISOString())),choose:id=>update({...history,current:id,redo:[]})};
 }
  // Everything loaded in this session can be compared. Local tables take part with their current corrections.
  const analysisSources=useMemo<AnalysisSource[]>(()=>[
    ...tables.map(source=>({id:source.id,name:source.name,kind:'local' as const,local:prepared.get(source.id),original:source})),
    ...publicDatasets.map(source=>({id:source.id,name:source.name,kind:'public' as const,scientific:source.data})),
  ],[tables,prepared,publicDatasets]);
  // The relationship acts on every screen that shows both of its tables, and its curves belong to the related table.
  const related=relation&&tables.some(table=>table.id===relation.leftId)?tables.find(table=>table.id===relation.rightId&&table.identity.source===relation.index.relation.right):undefined;
  const activeRelation=related&&relation;
  const mappedSource=useMemo(()=>related&&mapped?{...related,units:{...related.units,[mapped.mapping.pressure]:{quantity:'capillary_pressure_pa',unit:mapped.mapping.pressureUnit},...(mapped.mapping.phase==='water'?{[mapped.mapping.saturation]:{quantity:'water_saturation_fraction',unit:mapped.mapping.saturationUnit}}:{})}}:related,[related,mapped]);
  const relatedPrepared=useMemo(()=>mappedSource?materialize(mappedSource):undefined,[mappedSource,histories]);
  const relatedScientific=useMemo(()=>mapped&&relatedPrepared&&activeRelation?mapLocalCurves(relatedPrepared,activeRelation.rightColumns,mapped.mapping).data:mapped?.data,[mapped,relatedPrepared,activeRelation]);
  const sourceOf=useMemo(()=>{
    const found=new Map<string,PanelSource|undefined>();
    function find(id:string):PanelSource|undefined{
      const table=tables.find(item=>item.id===id),release=publicDatasets.find(item=>item.id===id);
      if(release){
        const scalar=scalarPair(release.data);
        return {id,name:release.name,table:scalar?.table??null,decimal:'.',rowIds:scalar?.references.map(reference=>reference.sample)??[],references:scalar?.references,scientific:release.data};
      }
      if(!table)return;
      const curves=table===related,source=curves?mappedSource!:table,local=curves?relatedPrepared!:prepared.get(id)!;
      return {id,name:source.name,table:local.table,decimal:source.decimal,rowIds:source.identity.rows,local,original:source,revision:histories[id]?.current??'original',
        versions:['original',...(histories[id]?.operations.map(operation=>operation.revision)??[])],corrections:correctionControls(source,protectedColumns(source)),
        resolveRevision:revision=>{const local=materialize(source,revision);return {local,scientific:curves&&mapped&&activeRelation?mapLocalCurves(local,activeRelation.rightColumns,mapped.mapping).data:undefined};},
        ...curves?{scientific:relatedScientific,curveRevision:mapped?.revision}:{}};
    }
    return (id:string)=>{if(!found.has(id))found.set(id,find(id));return found.get(id);};
  },[tables,publicDatasets,prepared,histories,relation,mapped,related,mappedSource,relatedPrepared,relatedScientific]);
  return {tables,histories,corrected,relation,setRelation,activeRelation,related,mapped,setMapped,units,setUnits,hasPatches,analysisSources,sourceOf};
}
const scalarPairs=new WeakMap<QueryInput,ReturnType<typeof pairGroups>|null>();
/** The first pair of a published dataset: porosity with permeability when it has both. */
export function scalarPair(data:QueryInput){
  const known=scalarPairs.get(data);
  if(known!==undefined)return known;
  const {groups}=measurementGroups(data);
  const x=groups.find(group=>group.property==='porosity')??groups[0];
  const y=groups.find(group=>group.property==='absolute_permeability'&&group!==x)??groups.find(group=>group!==x);
  const pairs=x&&y?pairGroups(data.samples,x,y):null,pair=pairs?.paired?pairs:null;
  scalarPairs.set(data,pair);
  return pair;
}

export type SessionTables=ReturnType<typeof useSessionTables>;
