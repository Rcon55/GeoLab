import {fillMessage,useLanguage,countLabel} from "../i18n";
import {hasDisplay} from '../dictionary/set';
import {useActiveSet} from '../dictionary/quantities';
import {useContext,useEffect,useRef,useState} from 'react';
import {Button,Callout,NonIdealState,Tag} from '@blueprintjs/core';
import type {TableSource} from '../explorerData';
import {unitSystems} from '../explorerData';
import type {PublicSource} from '../publicData';
import DockWorkspace from './DockWorkspace';
import RelationEditor from './RelationEditor';
import CurveMappingDialog from './CurveMappingDialog';
import type {SessionTables} from './sessionTables';
import {useSession} from './dataSession';
import {ModelsContext} from '../models/useModels';
import {baseSource,chartsOn,findChart,findScreen,screenName} from './screens';
import type {Screen} from './screens';
import {tabsOf} from './layout';
import type {LogSource} from '../logs/logSource';
import {systemKey,WorkspaceUnitsContext} from './unitSystem';
import type {WorkspaceUnits} from './unitSystem';

function ScreenView({screen,visible,publicDatasets,logs,tables}:{screen:Screen;visible:boolean;publicDatasets:PublicSource[];logs:LogSource[];tables:SessionTables}){
  const {t,language}=useLanguage();
  const {charts,missing}=useSession();
  const {relation,activeRelation,related,mapped,units,setUnits,analysisSources}=tables,{sourceOf}=useContext(ModelsContext)!;
  const heading=useRef<HTMLHeadingElement>(null);
  // A screen opened from the object panel leaves the keyboard there.
  useEffect(()=>{
    if(!visible)return;
    if(!document.activeElement?.closest('.object-panel'))heading.current?.focus();
    // A menu that closes at the same time can leave the keyboard nowhere.
    const timer=setTimeout(()=>{if(document.activeElement===document.body)heading.current?.focus();},300);
    return ()=>clearTimeout(timer);
  },[visible]);
  const shown=[...new Set(chartsOn(screen).flatMap(id=>baseSource(charts,findChart(charts,id)?.sourceId)??[]))];
  // With several datasets each chart names its own.
  const only=shown.length>1?undefined:shown[0]??screen.dataset;
  const named=[...analysisSources,...logs,...missing],release=publicDatasets.find(source=>source.id===only),log=logs.find(source=>source.id===only);
  const nameOf=(id:string)=>named.find(source=>source.id===id)?.name;
  const name=screen.alone&&only!==undefined?nameOf(only)??'':screenName(screen,t,nameOf);
  const active=useActiveSet()?.set,own:{system:WorkspaceUnits;label:string}[]=[];
  // Open data keep the system they were given, also when the set has another one by now.
  if(typeof units!=='string')own.push({system:units,label:t('Own system')});
  if(active&&hasDisplay(active.display)&&!own.some(({system})=>systemKey(system)===systemKey(active.display)))own.push({system:active.display,label:own.length?fillMessage(t('Own system of the set “{name}”'),{name:active.name}):t('Own system')});
  const links=(id:string)=>shown.includes(id)||screen.dataset===id;
  return <div className="source-workspace" hidden={!visible}>
    <div className="workspace-heading">
      <h2 ref={heading} tabIndex={-1}>{name}</h2>
      {only!==undefined&&!log&&nameOf(only)!==undefined&&<span className={'dataset-origin'+(release?' public':'')}>{t(release?'Public':'Local')}</span>}
      {only!==undefined&&name!==nameOf(only)&&<span className="note">{nameOf(only)}</span>}
      {release&&<span className="note">{release.release.license_id}{t(' · Scientific review pending')}</span>}
      {activeRelation&&related&&links(activeRelation.leftId)&&<Tag minimal icon="link" data-testid="active-relation" title={t('Relationship between tables')}>{related.name} · {activeRelation.index.relation.cardinality}</Tag>}
      {(shown.length?shown:[only]).some(id=>[...analysisSources,...logs].some(source=>source.id===id))&&<label>{t('Unit system')}<select value={systemKey(units)} onChange={event=>setUnits(own.find(({system})=>systemKey(system)===event.target.value)?.system??event.target.value as WorkspaceUnits)}>
        <option value="source">{t('As in the source')}</option>
        {Object.entries(unitSystems).map(([key,preset])=><option key={key} value={key}>{t(preset.label)}</option>)}
        {own.map(({system,label})=><option key={systemKey(system)} value={systemKey(system)}>{label}</option>)}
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
export default function WorkspacePage({tables,logs,datasets,publicDatasets,visible,id,openImport,openProject,openSample}:{
  tables:SessionTables;
  logs:LogSource[];
  datasets:TableSource[];
  publicDatasets:PublicSource[];
  visible:boolean;
  /** The screen that is shown. */
  id:string|undefined;
  openImport:()=>void;openProject?:()=>void;openSample:()=>void;
}) {
  const {t}=useLanguage();
  const {screens,drafts,missing,charts}=useSession();
  const [recent,setRecent]=useState<readonly string[]>([]);
  const current=findScreen(screens,id),empty=!datasets.length&&!publicDatasets.length&&!logs.length&&!missing.length&&!charts.items.length;
  if(visible&&current&&recent[0]!==current.id){
    // Conditions that are changed and not applied live only in their tab.
    const held=(item:string)=>tabsOf(findScreen(screens,item)?.layout).some(tab=>drafts.has(tab));
    setRecent([current.id,...recent.filter(item=>item!==current.id)].filter((item,index)=>index<MOUNTED||held(item)));
  }
  return <>
    <RelationDialogs visible={visible} session={tables}/>
    <WorkspaceUnitsContext.Provider value={tables.units}>{screens.items.map(screen=>recent.includes(screen.id)&&
      <ScreenView key={screen.id} screen={screen} visible={visible&&!empty&&screen===current} publicDatasets={publicDatasets} logs={logs} tables={tables}/>)}</WorkspaceUnitsContext.Provider>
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
