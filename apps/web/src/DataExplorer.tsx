import {useTranslation} from "./i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import {LinkedCharts,Preview} from './ExplorerCharts';
import CurvePlot from './CurvePlot';
import type {PublicSource} from './publicData';
import SelectionFilters from './SelectionFilters';
import {displayTable,displayUnit,displayValue,matchingRecords,quantities,unitFactor,unitSystems,withCanonicalUnits} from './explorerData';
import type {Filter,SourceRecord,TableSource,UnitSystem} from './explorerData';
import {readQueryInput} from './databaseApi';
import type {Release} from './databaseApi';
import type {DatabaseAccess} from './DatabaseBrowser';
import {measurementGroups,pairGroups} from './scientificQuery';
import type {Group,QueryInput} from './scientificQuery';
import type {Table} from './data';
import {MAX_GROUPS} from './visualization/model';

export type Selection={id:string;sourceId:string;name:string;filters:Filter[];x:number;y:number;gx:string;gy:string};
type DatabaseInput={data:QueryInput;groups:Group[]};
type LoadState={access:DatabaseAccess;input?:DatabaseInput;error?:string};
type Resolved={source?:TableSource;records?:SourceRecord[];groups?:[Group,Group];error?:string};
const releaseId=(release:Release)=>'release:'+JSON.stringify([release.dataset_id,release.version]);
const releaseName=(release:Release)=>release.title+' · '+release.version;
const axes=['x','y'] as const;
const properties:Record<string,string>={porosity:'porosity_fraction',absolute_permeability:'absolute_permeability_m2',electrical_resistivity:'resistivity_ohm_m'};

export function newSelection(sourceId:string,name:string):Selection {
  return {id:crypto.randomUUID(),sourceId,name,filters:[],x:-1,y:-1,gx:'',gy:''};
}

function resolve(selection:Selection,local:TableSource|undefined,input:DatabaseInput|undefined,name:string):Resolved {
  let source=local;
  let groups:Resolved['groups'];
  if(input){
    const gx=input.groups.find(g=>g.key===selection.gx);
    const gy=input.groups.find(g=>g.key===selection.gy);
    if(!gx||!gy)return {};
    if(gx===gy)return {error:'Choose two different measurement groups.'};
    groups=[gx,gy];
    const {table}=pairGroups(input.data.samples,gx,gy,'',true);
    const rowQuality=[gx,gy].map(group=>String(group.rows[0]?.quality_flag??''));
    source=withCanonicalUnits({id:selection.sourceId,name,decimal:'.',units:{
      0:{quantity:properties[gx.property]??'',unit:gx.unit},
      1:{quantity:properties[gy.property]??'',unit:gy.unit},
      5:{quantity:'depth_m',unit:'m'},
    },table:{
      headers:[...table.headers,'X quality flag','Y quality flag'],
      rows:table.rows.map(row=>[...row,...(row[0]?rowQuality:['',''])]),
    }});
  }
  if(!source)return {};
  try{
    return {source,groups,records:matchingRecords(source.table,source.decimal,selection.filters,input?2:undefined)};
  }catch(error){
    return {source,groups,error:error instanceof Error?error.message:String(error)};
  }
}

function axisOptions(selection:Selection,resolved:Resolved,axis:'x'|'y',quantity:string) {
  const column=resolved.groups?(axis==='x'?0:1):selection[axis];
  const mapping=resolved.source?.units?.[column];
  return {column,factor:mapping?.quantity===quantity?unitFactor(quantity,mapping.unit):undefined};
}

function SelectionTable({resolved,system}:{resolved:Resolved;system:UnitSystem}){
 const t=useTranslation();
  const {source,records}=resolved;
  if(!source||!records)return null;
  const {table}=displayTable(source,records.slice(0,20).map(record=>record.row),system);
  return <><p role="status">{records.length}{t(" of ")}{source.table.rows.length}{t(" records match")}</p>
    <details><summary>{t("Filtered table")}</summary><Preview table={table} rowCount={records.length}/></details></>;
}

export default function DataExplorer({datasets,publicDatasets,access,selections,setSelections}:{
  datasets:TableSource[];publicDatasets:PublicSource[];access:DatabaseAccess|null;selections:Selection[];setSelections:React.Dispatch<React.SetStateAction<Selection[]>>;
}){
 const t=useTranslation();
  const [sourceId,setSourceId]=useState('');
  const [curveSourceId,setCurveSourceId]=useState('');
  const [quantitiesByAxis,setQuantities]=useState({x:'',y:''});
  const [axisUnits,setAxisUnits]=useState({x:'',y:''});
  const [system,setSystem]=useState<UnitSystem>('si');
  const xUnit=axisUnits.x||displayUnit(quantitiesByAxis.x,system);
  const yUnit=axisUnits.y||displayUnit(quantitiesByAxis.y,system);
  const [loaded,setLoaded]=useState<Record<string,LoadState>>({});
  const liveAccess=useRef(access);
  useEffect(()=>{
    liveAccess.current=access;
    setLoaded(previous=>Object.fromEntries(Object.entries(previous).filter(([,entry])=>entry.access===access)));
    return ()=>{liveAccess.current=null;};
  },[access]);

  const publicInputs=useMemo(()=>new Map(publicDatasets.map(source=>[source.id,{data:source.data,groups:measurementGroups(source.data).groups}])),[publicDatasets]);
  const registry=useMemo(()=>[
    ...datasets.map(dataset=>({id:dataset.id,name:dataset.name,local:withCanonicalUnits(dataset),release:undefined,publicSource:undefined})),
    ...publicDatasets.map(dataset=>({id:dataset.id,name:dataset.name,local:undefined,release:undefined,publicSource:dataset})),
    ...(access?.releases??[]).map(release=>({id:releaseId(release),name:releaseName(release),local:undefined,release,publicSource:undefined})),
  ],[datasets,publicDatasets,access]);
  const views=useMemo(()=>selections.flatMap(selection=>{
    const source=registry.find(entry=>entry.id===selection.sourceId);
    if(!source)return [];
    const cache=loaded[source.id];
    const state=cache?.access===access?cache:undefined;
    const input=publicInputs.get(source.id)??state?.input;
    return [{selection,source,state,input,result:resolve(selection,source.local,input,source.name)}];
  }),[selections,registry,loaded,access,publicInputs]);
  const overlay=useMemo(()=>{
    if(!views.length)return null;
    const x=quantities.find(q=>q.key===quantitiesByAxis.x),y=quantities.find(q=>q.key===quantitiesByAxis.y);
    if(!x||!y)return null;
    const tx=unitFactor(x.key,xUnit),ty=unitFactor(y.key,yUnit);
    if(tx===undefined||ty===undefined)return null;
    const table:Table={headers:[x.label+' ['+xUnit+']',y.label+' ['+yUnit+']','Selection ID','Dataset','Source ID','Record ID'],rows:[]};
    const series=new Map<string,string>();
    const pointCounts=new Map<string,number>();
    for(const {selection,result,source} of views){
      if(!result.source||!result.records)continue;
      const a=axisOptions(selection,result,'x',x.key),b=axisOptions(selection,result,'y',y.key);
      if(a.factor===undefined||b.factor===undefined)continue;
      const label=selection.name.trim()||source.name;
      series.set(selection.id,label);
      let count=0;
      for(const {id,row} of result.records){
        const vx=displayValue(result.source,row,a.column,tx);
        const vy=displayValue(result.source,row,b.column,ty);
        if(vx&&vy)count++;
        table.rows.push([vx,vy,selection.id,source.name,source.id,id]);
      }
      pointCounts.set(selection.id,count);
    }
    return {table,series,pointCounts};
  },[views,quantitiesByAxis,xUnit,yUnit]);

  const standalone=useMemo(()=>{
    if(views.length!==1)return null;
    const {result}=views[0];
    if(!result.source||!result.records)return null;
    return displayTable(result.source,result.records.map(record=>record.row),system);
  },[views,system]);
  async function load(release:Release){
    if(!access||Date.now()>=access.session.expires)return;
    const id=releaseId(release);
    setLoaded(previous=>({...previous,[id]:{access}}));
    try{
      const data=await readQueryInput(access.session,release);
      if(liveAccess.current!==access||Date.now()>=access.session.expires)return;
      const {groups}=measurementGroups(data);
      setLoaded(previous=>({...previous,[id]:{access,input:{data,groups}}}));
    }catch(error){
      if(liveAccess.current===access)setLoaded(previous=>({...previous,[id]:{access,error:error instanceof Error?error.message:'Unable to read release.'}}));
    }
  }

  const selectedSource=registry.find(entry=>entry.id===sourceId)??registry[0];
  const isOverlay=views.length>1;
  const showAxisOptions=isOverlay||views.some(({source})=>source.release||source.publicSource||Object.keys(source.local?.units??{}).length>0);
  const swapOverlayAxes=()=>{
    setQuantities(previous=>({x:previous.y,y:previous.x}));
    setAxisUnits(previous=>({x:previous.y,y:previous.x}));
    setSelections(previous=>previous.map(selection=>({...selection,x:selection.y,y:selection.x,gx:selection.gy,gy:selection.gx})));
  };
  // The editor retains its settings when the same two quantities and units swap places.
  const overlayKey=JSON.stringify([JSON.stringify([quantitiesByAxis.x,xUnit]),JSON.stringify([quantitiesByAxis.y,yUnit])].sort());
  const configuredAxes=showAxisOptions&&!!quantitiesByAxis.x&&!!quantitiesByAxis.y;
  return <section className="panel" id="explorer"><h2>{t("Data Explorer")}</h2>
    {registry.length?<div className="explorer-controls">
      <label>{t("Available dataset")}<select value={selectedSource?.id??''} onChange={e=>setSourceId(e.target.value)}>
        {registry.map(source=><option key={source.id} value={source.id}>{source.name}{source.publicSource?t(" (Public)"):source.release?t(" (Database)"):t(" (Local)")}</option>)}
      </select></label>
      <button type="button" disabled={!selectedSource||views.length>=MAX_GROUPS} onClick={()=>selectedSource&&setSelections(previous=>[...previous,newSelection(selectedSource.id,selectedSource.name)])}>{t("Add selection")}</button>
      {views.length>=MAX_GROUPS&&<span>{t("Up to ")}{MAX_GROUPS}{t(" selections.")}</span>}
    </div>:<p>{t("Load a public dataset or a local table in Import.")}</p>}
    {registry.length>0&&!views.length&&<p>{t("Add a selection to preview or plot a dataset.")}</p>}
    {showAxisOptions&&<fieldset className="selection-filters"><legend>{t("Crossplot and table units")}</legend><div className="explorer-controls">
      <label>{t("Unit system")}<select value={system} onChange={e=>setSystem(e.target.value as UnitSystem)}>
        {Object.entries(unitSystems).map(([key,preset])=><option key={key} value={key}>{t(preset.label)}</option>)}
      </select></label>
      {axes.map(axis=>{
        const quantity=quantities.find(q=>q.key===quantitiesByAxis[axis]);
        return <div key={axis}>
          <label>{axis.toUpperCase()}{t(" quantity")}<select value={quantitiesByAxis[axis]} onChange={e=>{
            setQuantities({...quantitiesByAxis,[axis]:e.target.value});
            setAxisUnits({...axisUnits,[axis]:''});
          }}>
            <option value="">{t("Choose quantity")}</option>{quantities.map(q=><option key={q.key} value={q.key}>{t(q.label)}</option>)}
          </select></label>
          <label>{axis.toUpperCase()}{t(" display unit")}<select disabled={!quantity} value={axisUnits[axis]} onChange={e=>setAxisUnits({...axisUnits,[axis]:e.target.value})}>
            <option value="">{t("System default")}{quantity?' ('+displayUnit(quantity.key,system)+')':''}</option>
            {quantity?.units.map(([unit])=><option key={unit} value={unit}>{unit}</option>)}
          </select></label>
        </div>;
      })}
    </div></fieldset>}
    {views.map(({selection,source,state,input,result})=>{
      const update=(patch:Partial<Selection>)=>setSelections(previous=>previous.map(item=>item.id===selection.id?{...item,...patch}:item));
      const groups=input?.groups;
      const points=overlay?.pointCounts.get(selection.id);
      return <section className="explorer-block" key={selection.id} aria-label={selection.name||source.name}>
        <h3>{source.name} {source.publicSource&&<span className="dataset-origin public">{t("Public")}</span>}</h3>
        {source.publicSource&&<><p className="note">{source.publicSource.release.license_id}{t(" · Scientific review pending")}</p>
          <button type="button" className="secondary" aria-expanded={curveSourceId===selection.id}
            onClick={()=>setCurveSourceId(previous=>previous===selection.id?'':selection.id)}>
            {curveSourceId===selection.id?t("Hide Curve Plot"):t("Open Curve Plot")}
          </button>
          {curveSourceId===selection.id&&<CurvePlot data={source.publicSource.data}/>}
        </>}
        {source.release&&<p className="note">{t("Release status: ")}{t(source.release.status)}{t(" · Rights review: ")}{t(source.release.rights_review)}</p>}
        <div className="explorer-controls"><label>{t("Selection name")}<input value={selection.name} onChange={e=>update({name:e.target.value})}/></label>
          <button type="button" className="secondary" onClick={()=>setSelections(previous=>previous.filter(item=>item.id!==selection.id))}>{t("Remove selection")}</button>
        </div>
        {source.release&&!groups&&(state&&!state.error?<p role="status">{t("Loading release…")}</p>:<button type="button" onClick={()=>void load(source.release!)}>{state?.error?t("Retry release"):t("Load release")}</button>)}
        {state?.error&&<p role="alert">{t(state.error)}</p>}
        {groups&&groups.length<2&&<p>{t("Fewer than two scalar measurement groups are available.")}</p>}
        {groups&&groups.length>=2&&<div className="explorer-controls">
          {axes.map(axis=>{
            const key=axis==='x'?'gx':'gy';
            return <label key={axis}>{axis.toUpperCase()}{t(" measurement group")}<select value={selection[key]} onChange={e=>update({[key]:e.target.value})}>
              <option value="">{t("Choose group")}</option>{groups.map(g=><option key={g.key} value={g.key}>{g.label}</option>)}
            </select></label>;
          })}
        </div>}
        {result.source&&<SelectionFilters source={result.source} filters={selection.filters} update={filters=>update({filters})}/>}
        {result.error&&<p role="alert">{t(result.error)}</p>}
        <SelectionTable resolved={result} system={system}/>
        {showAxisOptions&&source.local&&<div className="explorer-controls">{axes.map(axis=>{
          const quantity=quantitiesByAxis[axis];
          const dataset=source.local!;
          const compatible=dataset.table.headers.flatMap((header,column)=>{
            const mapping=dataset.units?.[column];
            return mapping?.quantity===quantity&&unitFactor(quantity,mapping.unit)!==undefined?[{column,header}]:[];
          });
          const value=compatible.some(option=>option.column===selection[axis])?selection[axis]:-1;
          return <label key={axis}>{axis.toUpperCase()}{t(" source column")}<select disabled={!quantity} value={value} onChange={e=>update({[axis]:Number(e.target.value)})}>
            <option value={-1}>{t("Choose column")}</option>{compatible.map(({column,header})=><option key={column} value={column}>{header}</option>)}
          </select></label>;
        })}</div>}
        {configuredAxes&&result.source&&result.records&&(points===undefined?<p className="note">{t("Choose fields for both axes. Declare local column quantities and units in Import.")}</p>:<p>{points}{t(" valid numeric pairs in chart units")}</p>)}
      </section>;
    })}
    {!configuredAxes&&standalone&&<LinkedCharts key={views[0].selection.id+system} {...standalone}/>}
    {overlay&&overlay.series.size>0&&<LinkedCharts key={overlayKey} table={overlay.table} decimal="." overlay={overlay.series} onSwapOverlay={swapOverlayAxes}/>}
  </section>;
}
