import {useLanguage,countLabel} from "../i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import {Button,Callout,NonIdealState,Tag} from '@blueprintjs/core';
import type {QueryInput} from '../scientificQuery';
import type {TableSource} from '../explorerData';
import {sourceIdentity,unitSystems} from '../explorerData';
import type {PublicSource} from '../publicData';
import {measurementGroups,pairGroups} from '../scientificQuery';
import DockWorkspace from './DockWorkspace';
import type {PanelSource} from './DockWorkspace';
import RelationEditor from './RelationEditor';
import CurveMappingDialog from './CurveMappingDialog';
import type {MappedCurves} from './CurveMappingDialog';
import type {IdentifiedTable,WorkspaceRelation} from './relations';
import {mapLocalCurves} from './relations';
import {initialHistory,effectivePatches,prepareCorrection,undo,redo,reset} from '../../../../src/geolab/corrections';
import type {History,Request} from '../../../../src/geolab/corrections';
import {memorySchema,memoryRecords} from './tableAdapter';
import type {CorrectionControls} from './TableView';
import type {AnalysisSource} from '../subsets';
import {useSession} from './dataSession';
import {chartsOn,findChart,findScreen,screenName} from './screens';
import type {Screen} from './screens';
import {tabsOf} from './layout';
import type {LogSource} from '../logs/logSource';
import {WorkspaceUnitsContext} from './unitSystem';
import type {WorkspaceUnits} from './unitSystem';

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
  return {tables,relation,setRelation,activeRelation,related,mapped,setMapped,units,setUnits,hasPatches,analysisSources,sourceOf};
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

type SessionTables=ReturnType<typeof useSessionTables>;

function ScreenView({screen,visible,publicDatasets,logs,tables}:{screen:Screen;visible:boolean;publicDatasets:PublicSource[];logs:LogSource[];tables:SessionTables}){
  const {t,language}=useLanguage();
  const {charts}=useSession();
  const {relation,activeRelation,related,mapped,units,setUnits,analysisSources,sourceOf}=tables;
  const heading=useRef<HTMLHeadingElement>(null);
  // A screen opened from the object panel leaves the keyboard there.
  useEffect(()=>{
    if(!visible)return;
    if(!document.activeElement?.closest('.object-panel'))heading.current?.focus();
    // A menu that closes at the same time can leave the keyboard nowhere.
    const timer=setTimeout(()=>{if(document.activeElement===document.body)heading.current?.focus();},300);
    return ()=>clearTimeout(timer);
  },[visible]);
  const shown=[...new Set(chartsOn(screen).flatMap(id=>findChart(charts,id)?.sourceId??[]))];
  // With several datasets each chart names its own.
  const only=shown.length>1?undefined:shown[0]??screen.dataset;
  const named=[...analysisSources,...logs],release=publicDatasets.find(source=>source.id===only),log=logs.find(source=>source.id===only);
  const nameOf=(id:string)=>named.find(source=>source.id===id)?.name;
  const name=screen.alone&&only!==undefined?nameOf(only)??'':screenName(screen,t,nameOf);
  const links=(id:string)=>shown.includes(id)||screen.dataset===id;
  return <div className="source-workspace" hidden={!visible}>
    <div className="workspace-heading">
      <h2 ref={heading} tabIndex={-1}>{name}</h2>
      {only!==undefined&&!log&&nameOf(only)!==undefined&&<span className={'dataset-origin'+(release?' public':'')}>{t(release?'Public':'Local')}</span>}
      {only!==undefined&&name!==nameOf(only)&&<span className="note">{nameOf(only)}</span>}
      {release&&<span className="note">{release.release.license_id}{t(' · Scientific review pending')}</span>}
      {activeRelation&&related&&links(activeRelation.leftId)&&<Tag minimal icon="link" data-testid="active-relation" title={t('Relationships stay in this session. A project file contains one selected source.')}>{related.name} · {activeRelation.index.relation.cardinality} · {t('Session only')}</Tag>}
      {(shown.length?shown:[only]).some(id=>analysisSources.some(source=>source.id===id))&&<label>{t('Unit system')}<select value={units} onChange={event=>setUnits(event.target.value as WorkspaceUnits)}>
        <option value="source">{t('As in the source')}</option>
        {Object.entries(unitSystems).map(([key,preset])=><option key={key} value={key}>{t(preset.label)}</option>)}
      </select></label>}
      {log&&<span className="note">{log.fileName}</span>}
    </div>
    {relation&&!activeRelation&&links(relation.leftId)&&<Callout intent="warning">{t('Related source revision is unavailable. Recheck the relationship.')}</Callout>}
    {mapped&&activeRelation&&links(activeRelation.leftId)&&mapped.invalid>0&&<Callout intent="warning">{mapped.invalid} {countLabel(language,'invalidExperimentalRows',mapped.invalid)}</Callout>}
    <DockWorkspace screen={screen} visible={visible} sourceOf={sourceOf} sources={analysisSources} logs={logs}
      relation={activeRelation&&{index:activeRelation.index,left:activeRelation.leftId,right:activeRelation.rightId}}/>
  </div>;
}

/** The relationship is managed from the menu of a dataset in the object panel. */
function RelationDialogs({visible,session}:{visible:boolean;session:SessionTables}){
  const {t}=useLanguage();
  const {tables,setRelation,activeRelation,related,mapped,setMapped,hasPatches}=session;
  const [editing,setEditing]=useState<string>();
  const [mapping,setMapping]=useState(false);
  const [error,setError]=useState('');
  const {register}=useSession();
  useEffect(()=>register('relations',{relation:(command,sourceId)=>{
    if(command==='edit')setEditing(sourceId);
    else if(command==='curves')setMapping(true);
    else{setRelation(undefined);setMapped(undefined);}
  }}),[register,setRelation,setMapped]);
  const left=tables.find(table=>table.id===editing);
  if(!visible)return null;
  return <>
    {error&&<Callout intent="warning" role="alert">{t(error)}</Callout>}
    {left&&<RelationEditor left={left} tables={tables} prior={activeRelation?.leftId===left.id?activeRelation:undefined} onClose={()=>setEditing(undefined)} onConfirm={value=>{
      setEditing(undefined);
      if(hasPatches(value.leftId,[...value.index.relation.leftFields])||hasPatches(value.rightId,[...value.index.relation.rightFields])){setError('Correction conflicts with protected source fields.');return;}
      setError('');setRelation(value);setMapped(undefined);
    }}/>}
    {mapping&&related&&activeRelation&&<CurveMappingDialog source={related} sampleColumns={activeRelation.rightColumns} prior={mapped} onClose={()=>setMapping(false)} onConfirm={value=>{
      setMapping(false);
      const roles=Object.entries(value.mapping).filter(([key,v])=>typeof v==='number'&&!['pressure','saturation'].includes(key)).map(([,v])=>related.identity.fields[Number(v)]).filter(Boolean);
      const changedUnits=mapped&&(mapped.mapping.pressure!==value.mapping.pressure||mapped.mapping.saturation!==value.mapping.saturation||mapped.mapping.pressureUnit!==value.mapping.pressureUnit||mapped.mapping.saturationUnit!==value.mapping.saturationUnit||mapped.mapping.phase!==value.mapping.phase);
      if(hasPatches(related.id,roles)||changedUnits&&hasPatches(related.id,[related.identity.fields[mapped!.mapping.pressure],related.identity.fields[mapped!.mapping.saturation]])){setError('Correction conflicts with protected source fields.');return;}
      setError('');setMapped(value);
    }}/>}
  </>;
}

/** Screens in memory. The others are drawn again from what the session keeps about them. */
const MOUNTED=3;
export default function WorkspacePage({logs,datasets,publicDatasets,visible,id,onCorrectedSources,onRelatedSources,openImport,openProject,openSample}:{
  logs:LogSource[];
  datasets:TableSource[];
  publicDatasets:PublicSource[];
  visible:boolean;
  /** The screen that is shown. */
  id:string|undefined;
  onCorrectedSources:(ids:string[])=>void;
  onRelatedSources:(related:{left:string;right:string}|null)=>void;
  openImport:()=>void;openProject?:()=>void;openSample:()=>void;
}) {
  const {t}=useLanguage();
  const session=useSessionTables(datasets,publicDatasets,onCorrectedSources);
  const {relation,units}=session;
  const {screens,drafts}=useSession();
  useEffect(()=>onRelatedSources(relation?{left:relation.leftId,right:relation.rightId}:null),[relation,onRelatedSources]);
  const [recent,setRecent]=useState<readonly string[]>([]);
  const current=findScreen(screens,id),empty=!datasets.length&&!publicDatasets.length&&!logs.length;
  if(visible&&current&&recent[0]!==current.id){
    // Conditions that are changed and not applied live only in their tab.
    const held=(item:string)=>tabsOf(findScreen(screens,item)?.layout).some(tab=>drafts.has(tab));
    setRecent([current.id,...recent.filter(item=>item!==current.id)].filter((item,index)=>index<MOUNTED||held(item)));
  }
  return <>
    <RelationDialogs visible={visible} session={session}/>
    <WorkspaceUnitsContext.Provider value={units}>{screens.items.map(screen=>recent.includes(screen.id)&&
      <ScreenView key={screen.id} screen={screen} visible={visible&&!empty&&screen===current} publicDatasets={publicDatasets} logs={logs} tables={session}/>)}</WorkspaceUnitsContext.Provider>
    {(!current||empty)&&<div className="workspace-empty" data-testid="workspace-empty">
      {id&&!current&&<p role="alert">{t('The selected workspace dataset is unavailable.')}</p>}
      <NonIdealState icon="timeline-line-chart" title={t(empty?'Nothing is open yet':'Choose a dataset in the panel')}
        description={t('Import a table or a published dataset, or open a saved project. Files stay on this device.')}
        action={<div className="workspace-empty-actions">
          <Button intent="primary" icon="import" onClick={openImport}>{t('Import data')}</Button>
          <Button icon="folder-open" disabled={!openProject} onClick={openProject}>{t('Open a project file')}</Button>
          <Button minimal icon="lab-test" onClick={openSample}>{t('Try a synthetic example')}</Button>
        </div>}/>
    </div>}
  </>;
}
