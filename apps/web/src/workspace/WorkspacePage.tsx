import {useLanguage,countLabel} from "../i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import {Button,Callout,NonIdealState} from '@blueprintjs/core';
import type {TableSource} from '../explorerData';
import {sourceIdentity,unitSystems} from '../explorerData';
import type {PublicSource} from '../publicData';
import {measurementGroups,pairGroups} from '../scientificQuery';
import DockWorkspace from './DockWorkspace';
import RelationEditor from './RelationEditor';
import CurveMappingDialog from './CurveMappingDialog';
import type {MappedCurves} from './CurveMappingDialog';
import type {IdentifiedTable,WorkspaceRelation} from './relations';
import {mapLocalCurves} from './relations';
import {initialHistory,effectivePatches,prepareCorrection,undo,redo,reset} from '../../../../src/geolab/corrections';
import type {History,Request} from '../../../../src/geolab/corrections';
import {memorySchema,memoryRecords} from './tableAdapter';
import type {CorrectionControls} from './TableView';
import type {AnalysisSource,Subset} from '../subsets';
import type {LogSource} from '../logs/logSource';
import {WorkspaceUnitsContext} from './unitSystem';
import type {WorkspaceUnits} from './unitSystem';

type OpenSource={id:string;name:string;local?:IdentifiedTable;public?:PublicSource;logs?:LogSource};

/** Everything the open datasets share: tables with corrections, the relationship between them, and units. */
function useSessionTables(datasets:TableSource[],publicDatasets:PublicSource[],onCorrectedSources:(ids:string[])=>void){
 const [histories,setHistories]=useState<Record<string,History>>({});
 useEffect(()=>onCorrectedSources(Object.entries(histories).filter(([,h])=>h.operations.length).map(([id])=>id)),[histories,onCorrectedSources]);
 const [relation,setRelation]=useState<WorkspaceRelation>();
 const [mapped,setMapped]=useState<MappedCurves>();
 const [units,setUnits]=useState<WorkspaceUnits>('source');
 const tables=useMemo<IdentifiedTable[]>(()=>datasets.map(source=>({...source,identity:source.identity??sourceIdentity(source.id,source.table)})),[datasets]);
 useEffect(()=>{const dirty=Object.values(histories).some(h=>h.operations.length);if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[histories]);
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
  return {tables,histories,prepared,relation,setRelation,mapped,setMapped,units,setUnits,materialize,protectedColumns,hasPatches,correctionControls,analysisSources};
}

function SourceWorkspace({selected,logs,session,subsets,setSubsets,visible}:{
  selected:OpenSource;logs:LogSource[];session:ReturnType<typeof useSessionTables>;visible:boolean;
  subsets:Subset[];setSubsets:React.Dispatch<React.SetStateAction<Subset[]>>;
}){
  const {t,language}=useLanguage();
  const {tables,histories,prepared,relation,setRelation,mapped,setMapped,units,setUnits,materialize,protectedColumns,hasPatches,correctionControls,analysisSources}=session;
  const heading=useRef<HTMLHeadingElement>(null);
  const [editing,setEditing]=useState(false);
  const [mapping,setMapping]=useState(false);
  const [relationError,setRelationError]=useState('');
  // A dataset opened from the object panel leaves the keyboard there.
  useEffect(()=>{if(visible&&!document.activeElement?.closest('.object-panel'))heading.current?.focus();},[visible]);
  const analysis=useMemo(()=>({subsets,setSubsets,sources:analysisSources}),[subsets,setSubsets,analysisSources]);
  const counterpart=relation&&tables.find(table=>table.id===relation.rightId);
  const activeRelation=relation&&selected.id===relation.leftId&&counterpart?.identity.source===relation.index.relation.right?relation:undefined;
  const related=activeRelation?counterpart:undefined;
  const scientific=selected.public?.data;
  const selectedPrepared=selected.local?prepared.get(selected.local.id):undefined;
 const mappedSource=useMemo(()=>related&&mapped?{...related,units:{...related.units,[mapped.mapping.pressure]:{quantity:'capillary_pressure_pa',unit:mapped.mapping.pressureUnit},...(mapped.mapping.phase==='water'?{[mapped.mapping.saturation]:{quantity:'water_saturation_fraction',unit:mapped.mapping.saturationUnit}}:{})}}:related,[related,mapped]);
 const relatedPrepared=useMemo(()=>mappedSource?materialize(mappedSource):undefined,[mappedSource,histories]);

 const selectedRevision=selected.local?histories[selected.local.id]?.current:'original',relatedRevision=related?histories[related.id]?.current:'original';
 const relatedScientific=useMemo(()=>mapped&&relatedPrepared&&activeRelation?mapLocalCurves(relatedPrepared,activeRelation.rightColumns,mapped.mapping).data:mapped?.data,[mapped,relatedPrepared,activeRelation]);
 const dirty=!!selected.local&&!!histories[selected.local.id]?.operations.length;
 const pinnedSource=(source:IdentifiedTable,revision:string)=>materialize(source,revision);

  const scalar=useMemo(()=>{
    if(!scientific)return null;
    const {groups}=measurementGroups(scientific);
    const x=groups.find(group=>group.property==='porosity')??groups[0];
    const y=groups.find(group=>group.property==='absolute_permeability'&&group!==x)??groups.find(group=>group!==x);
    if(!x||!y)return null;
    const pairs=pairGroups(scientific.samples,x,y);
    return pairs.paired?pairs:null;
  },[scientific]);
  return <div className="source-workspace" hidden={!visible}>
    <div className="workspace-heading">
      <h2 ref={heading} tabIndex={-1}>{selected.name}</h2>
      <span className={'dataset-origin'+(selected.public?' public':'')}>{t(selected.public?'Public':'Local')}</span>
      {selected.public&&<span className="note">{selected.public.release.license_id}{t(' · Scientific review pending')}</span>}
      {!selected.logs&&<label>{t('Unit system')}<select value={units} onChange={event=>setUnits(event.target.value as WorkspaceUnits)}>
        <option value="source">{t('As in the source')}</option>
        {Object.entries(unitSystems).map(([key,preset])=><option key={key} value={key}>{t(preset.label)}</option>)}
      </select></label>}
      {selected.logs&&<span className="note">{selected.logs.fileName}</span>}
    </div>
    {selected.local&&tables.length>1&&<div className="dock-controls"><Button small icon="link" onClick={()=>setEditing(true)}>{t(activeRelation?'Edit relationship':'Link tables')}</Button>
    {activeRelation&&related&&<><span data-testid="active-relation">{selected.local.name} ↔ {related.name} · {activeRelation.index.relation.cardinality} · {t('Session only')}</span><Button small onClick={()=>setMapping(true)}>{t('Map experimental curves')}</Button><Button small onClick={()=>{setRelation(undefined);setMapped(undefined);}}>{t('Remove relationship')}</Button></>}</div>}
    {activeRelation&&<p className="note">{t('Relationships stay in this session. A project file contains one selected source.')}</p>}
    {relationError&&<Callout intent="warning" role="alert">{t(relationError)}</Callout>}
    {relation&&selected.id===relation.leftId&&!activeRelation&&<Callout intent="warning">{t('Related source revision is unavailable. Recheck the relationship.')}</Callout>}
    {editing&&selected.local&&<RelationEditor left={selected.local} tables={tables} prior={activeRelation} onClose={()=>setEditing(false)} onConfirm={value=>{if(hasPatches(value.leftId,[...value.index.relation.leftFields])||hasPatches(value.rightId,[...value.index.relation.rightFields])){setRelationError('Correction conflicts with protected source fields.');setEditing(false);return;}setRelationError('');setRelation(value);setMapped(undefined);setEditing(false);}}/>}
    {mapping&&related&&activeRelation&&<CurveMappingDialog source={related} sampleColumns={activeRelation.rightColumns} prior={mapped} onClose={()=>setMapping(false)} onConfirm={value=>{const roles=Object.entries(value.mapping).filter(([key,v])=>typeof v==='number'&&!['pressure','saturation'].includes(key)).map(([,v])=>related.identity.fields[Number(v)]).filter(Boolean);const changedUnits=mapped&&(mapped.mapping.pressure!==value.mapping.pressure||mapped.mapping.saturation!==value.mapping.saturation||mapped.mapping.pressureUnit!==value.mapping.pressureUnit||mapped.mapping.saturationUnit!==value.mapping.saturationUnit||mapped.mapping.phase!==value.mapping.phase);if(hasPatches(related.id,roles)||changedUnits&&hasPatches(related.id,[related.identity.fields[mapped!.mapping.pressure],related.identity.fields[mapped!.mapping.saturation]])){setRelationError('Correction conflicts with protected source fields.');setMapping(false);return;}setRelationError('');setMapped(value);setMapping(false);}}/>}
    {mapped&&activeRelation&&mapped.invalid>0&&<Callout intent="warning">{mapped.invalid} {countLabel(language,'invalidExperimentalRows',mapped.invalid)}</Callout>}
    <WorkspaceUnitsContext.Provider value={units}><DockWorkspace logs={logs} analysis={analysis} id={selected.id} name={selected.name} table={selectedPrepared?.table??scalar?.table??null} decimal={selected.local?.decimal??'.'}
      rowIds={selected.local?.identity.rows??scalar?.references.map(reference=>reference.sample)} local={selectedPrepared} original={selected.local} revision={selectedRevision} versions={selected.local?['original',...(histories[selected.local.id]?.operations.map(o=>o.revision)??[])]:undefined} resolveRevision={selected.local?(revision=>({local:pinnedSource(selected.local!,revision)})):undefined} corrections={selected.local?correctionControls(selected.local,protectedColumns(selected.local)):undefined} references={scalar?.references} scientific={scientific}
      relation={activeRelation?.index} related={related&&{id:related.id,name:related.name,table:relatedPrepared?.table??related.table,decimal:related.decimal,rowIds:related.identity.rows,local:relatedPrepared,original:mappedSource??related,revision:relatedRevision,versions:['original',...(histories[related.id]?.operations.map(o=>o.revision)??[])],resolveRevision:revision=>{const local=pinnedSource(mappedSource??related,revision);return {local,scientific:mapped&&activeRelation?mapLocalCurves(local,activeRelation.rightColumns,mapped.mapping).data:undefined};},corrections:correctionControls(mappedSource??related,protectedColumns(related)),scientific:relatedScientific,curveRevision:mapped?.revision}}/></WorkspaceUnitsContext.Provider>
  </div>;
}

export default function WorkspacePage({logs,subsets,setSubsets,datasets,publicDatasets,visible,id,onCorrectedSources,onRelatedSource,openImport,openProject,openSample}:{
  subsets:Subset[];
  setSubsets:React.Dispatch<React.SetStateAction<Subset[]>>;
  logs:LogSource[];
  datasets:TableSource[];
  publicDatasets:PublicSource[];
  visible:boolean;
  /** The dataset of this session that is shown. */
  id:string;
  onCorrectedSources:(ids:string[])=>void;
  /** The dataset that starts a relationship, or an empty string. */
  onRelatedSource:(id:string)=>void;
  openImport:()=>void;openProject?:()=>void;openSample:()=>void;
}) {
  const {t}=useLanguage();
  const session=useSessionTables(datasets,publicDatasets,onCorrectedSources);
  const {tables,relation}=session;
  useEffect(()=>onRelatedSource(relation?.leftId??''),[relation,onRelatedSource]);
  const sources:OpenSource[]=[...tables.map(source=>({id:source.id,name:source.name,local:source})),
    ...publicDatasets.map(source=>({id:source.id,name:source.name,public:source})),
    ...logs.map(source=>({id:source.id,name:source.name,logs:source}))];
  // Opened datasets stay mounted, so their charts are unchanged after a visit to another object.
  const [opened,setOpened]=useState<string[]>([]);
  const available=sources.some(source=>source.id===id);
  if(visible&&available&&!opened.includes(id))setOpened([...opened,id]);
  return <>
    {opened.map(openedId=>{
      const source=sources.find(source=>source.id===openedId);
      return source&&<SourceWorkspace key={openedId} selected={source} logs={logs} session={session} subsets={subsets} setSubsets={setSubsets} visible={visible&&openedId===id}/>;
    })}
    {!available&&<div className="workspace-empty" data-testid="workspace-empty">
      {id&&<p role="alert">{t('The selected workspace dataset is unavailable.')}</p>}
      <NonIdealState icon="timeline-line-chart" title={t(sources.length?'Choose a dataset in the panel':'Nothing is open yet')}
        description={t('Import a table or a published dataset, or open a saved project. Files stay on this device.')}
        action={<div className="workspace-empty-actions">
          <Button intent="primary" icon="import" onClick={openImport}>{t('Import data')}</Button>
          <Button icon="folder-open" disabled={!openProject} onClick={openProject}>{t('Open a project file')}</Button>
          <Button minimal icon="lab-test" onClick={openSample}>{t('Try a synthetic example')}</Button>
        </div>}/>
    </div>}
  </>;
}
