import {fieldRef,localMeasurementRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {Cardinality} from '../../../../src/geolab/identity.ts';
import type {History} from '../../../../src/geolab/corrections.ts';
import type {ImageManifest} from '../../../../src/geolab/borehole_image.ts';
import type {LogSpectrum} from '../../../../src/geolab/log_spectra.ts';
import {readProjectIdentifier as identifier,readProjectInteger as integer,readProjectRecord as record,readProjectString as string} from '../../../../src/geolab/project_io/source.ts';
import {projectV2,readSessionSource} from '../../../../src/geolab/project_io/session.ts';
import type {SessionLog,SessionRelease,SessionSource,SessionTable} from '../../../../src/geolab/project_io/session.ts';
import {isOwnQuantity,readOwnUnit,unitRule} from '../../../../src/geolab/units/dictionary.ts';
import {checkQuantity,readDisplay} from '../dictionary/set.ts';
import type {OwnQuantity} from '../dictionary/set.ts';
import {operators,sourceIdentity,unitSystems} from '../explorerData.ts';
import type {TableSource} from '../explorerData.ts';
import type {PublicSource} from '../publicData.ts';
import type {Subset} from '../subsets.ts';
import {ImageParts} from '../logs/imageModel.ts';
import type {LogSource} from '../logs/logSource.ts';
import {readSettings,saveSettings} from '../workspace/chartSettings.ts';
import type {SavedSettings} from '../workspace/chartSettings.ts';
import {keepTabs,parseLayout,tabsOf} from '../workspace/layout.ts';
import type {AreaTree} from '../workspace/layout.ts';
import {readCalculator,readChain,readNmr,readNmrResult,readJoint,readJointResult,readPermeability,readPermeabilityLog,readPermeabilityLogResult,readPermeabilityResult,readResult,readModel,readPorosity,readPorosityResult,readRelative,readRelativeResult,readSaturation,readSaturationResult,readShale,readShaleResult} from '../models/modelFile.ts';
import type {StoredResult} from '../models/useModels.ts';
import {findCircle} from '../calculator/calculatorModel.ts';
import {soundChains} from '../models/chainModel.ts';
import {chartTitles,isChartTab,isModel,isModelKind,noCharts,noScreens,readModelSource,readPickingSource} from '../workspace/screens.ts';
import type {ChartKind,ChartObject,Charts,Screen,Screens} from '../workspace/screens.ts';
import {noViews} from '../workspace/viewSets.ts';
import type {OwnSet,SeriesChoice,ViewSet,ViewSets} from '../workspace/viewSets.ts';
import type {Category,ScreenMemory} from '../workspace/dataSession.ts';
import {mapLocalCurves,previewRelation} from '../workspace/relations.ts';
import type {CurveMapping,IdentifiedTable,WorkspaceRelation} from '../workspace/relations.ts';
import type {MappedCurves} from '../workspace/CurveMappingDialog.tsx';
import type {WorkspaceUnits} from '../workspace/unitSystem.ts';
import {checkParents,checkTops,checkLayers,checkTies,readingMethods} from '../../../../src/geolab/log_picking.ts';
import type {Layers,ReadingMethod} from '../../../../src/geolab/log_picking.ts';
import {initialRocks,keepsRocks,noInterpretation,patterns} from '../picking/layering.ts';
import type {Interpretation,Layering,Pattern,Rock} from '../picking/layering.ts';
import {keepsMatch} from '../picking/matching.ts';
import type {CoreRun,CurveRef,DepthMatch} from '../picking/matching.ts';
import {initialUnits,keepsStrata,keepsUnits,parentsOf} from '../picking/stratigraphy.ts';
import type {Strata,Unit} from '../picking/stratigraphy.ts';
import {keepsReadings,maxColumns,noReadings} from '../picking/readings.ts';
import type {ReadingColumn,Readings} from '../picking/readings.ts';

/** Everything the object tree holds. A project file is this value written down. */
export type SessionSnapshot={
  datasets:TableSource[];publicDatasets:PublicSource[];logs:LogSource[];
  /** Releases named by the project that could not be loaded. Their charts stay. */missing:SessionRelease[];
  histories:Record<string,History>;relation?:WorkspaceRelation;mapped?:MappedCurves;units:WorkspaceUnits;
  subsets:Subset[];categories:Category[];assigned:ReadonlyMap<string,string>;
  charts:Charts;screens:Screens;views:ViewSets;cores:Readonly<Record<string,string>>;memory:ReadonlyMap<string,ScreenMemory>;
  /** Finished calculations of models. */results:ReadonlyMap<string,StoredResult>;
  /** Own quantities that the data use. */quantities:readonly OwnQuantity[];
  /** Work of a person over log files. */interpretation:Interpretation;
  /** Screen in front. */active?:string;
  /** Objects of kinds that this Studio does not know. They would not be saved. */unread?:number;
};
export const emptySession:SessionSnapshot={datasets:[],publicDatasets:[],logs:[],missing:[],histories:{},units:'source',subsets:[],categories:[],
  assigned:new Map(),charts:noCharts,screens:noScreens,views:noViews,cores:{},memory:new Map(),results:new Map(),quantities:[],interpretation:noInterpretation};

export type StoredObject={kind:string;id:string;body:string};
export type StoredTable={ordinals:readonly string[];rows:string[][]};
export type StoredPatch={source:string;revision:string;ordinal:string;field:number;original:string;previous:string;value:string;unit:string};
export type StoredCurve={source:string;position:number;values:Float64Array};
/** Records of a version 2 file, whatever reads or writes them. */
export type SessionContent={
  workspace:string;sources:SessionSource[];objects:StoredObject[];
  tables:ReadonlyMap<string,StoredTable>;patches:StoredPatch[];curves:StoredCurve[];
  /** Category and stable reference of a row or a sample. */assignments:[category:string,record:string][];
};

const {depthPosition}=projectV2;
const ordinalOf=(ref:string)=>String(JSON.parse(ref)[3]);

function describeTable({id,name,decimal,units,identity,table}:TableSource,history:History|undefined):SessionTable{
  return {kind:'local',id,name,decimal,checksum:identity?.checksum??null,parsing:{...identity?.parsing},
    columns:table.headers.map((name,index)=>{
      const mapping=units?.[index],known=mapping&&!!unitRule(mapping.quantity,mapping.unit);
      return {name,quantity:known?mapping.quantity:null,unit:known?mapping.unit:null};
    }),
    history:history?.operations.length?{current:history.current,redo:[...history.redo],
      operations:history.operations.map(({id,parent,author,reason,time,reset})=>({id,parent,author,reason,time,reset:!!reset}))}:null};
}
const describeLog=({id,name,fileName,checksum,logs,quantities,spectra}:LogSource):SessionLog=>({kind:'log',id,name,fileName,checksum,version:logs.version,well:logs.well,
  depthName:logs.depthName,depthUnit:logs.depthUnit,depthKind:logs.depthKind,direction:logs.direction,
  curves:logs.curves.map(({values:_,...curve})=>({...curve,quantity:quantities[curve.position]??null})),spectra:spectra.map(spectrum=>({...spectrum}))});

/** Own quantities that the open tables and curves declare. */
export const usedQuantities=({datasets,logs,charts}:Pick<SessionSnapshot,'datasets'|'logs'>&{charts?:Charts})=>new Set([...datasets.flatMap(({units})=>Object.values(units??{}).map(({quantity})=>quantity)),
  ...logs.flatMap(({quantities})=>Object.values(quantities)),...charts?.items.flatMap(({calculator})=>calculator?.results.map(({quantity})=>quantity)??[])??[]].filter(isOwnQuantity));

/** Codes of own units that the open tables and curves declare. */
export const usedUnits=({datasets,logs,charts}:Pick<SessionSnapshot,'datasets'|'logs'>&{charts?:Charts})=>new Set([...datasets.flatMap(({units})=>Object.values(units??{}).map(({unit})=>unit)),...logs.flatMap(({logs})=>logs.curves.map(({unit})=>unit)),...charts?.items.flatMap(({calculator})=>calculator?[...calculator.results,...calculator.inputs].map(({unit})=>unit):[])??[]].filter(unit=>readOwnUnit(unit)));

/** What a file says about the objects, without measurements. Equal texts mean that nothing was changed. */
export function describeObjects(session:SessionSnapshot):{workspace:string;objects:StoredObject[]}{
  const {subsets,categories,charts,screens,views,cores,memory,relation,mapped}=session;
  const objects:StoredObject[]=[],put=(kind:string,id:string,body:unknown)=>objects.push({kind,id,body:JSON.stringify(body)});
  const shown=new Set(charts.items.map(chart=>chart.id)),known=new Set(subsets.map(subset=>subset.id)),colored=new Set(categories.map(category=>category.id));
  const sources=new Set([...session.datasets,...session.publicDatasets,...session.logs,...session.missing].map(source=>source.id));
  const set=({subsets,off}:ViewSet):ViewSet=>({subsets:subsets.filter(id=>known.has(id)),off:off.filter(id=>colored.has(id))});
  for(const subset of subsets)put('subset',subset.id,subset);
  for(const category of categories)put('category',category.id,category);
  const {layerings,rocks,last}=session.interpretation,divided=new Set(layerings.map(item=>item.id));
  for(const {settings,layering,...chart} of charts.items)put('chart',chart.id,{...chart,...(layering===''||layering&&divided.has(layering))&&{layering},core:cores[chart.id]!==undefined&&sources.has(cores[chart.id])?cores[chart.id]:null,settings:saveSettings(settings)});
  for(const chart of charts.items){
    const stored=isModel(chart)&&session.results.get(chart.id);
    if(!stored)continue;
    const body=JSON.stringify(stored);
    // A result that does not fit is calculated again.
    if(body.length<=projectV2.maxBodyChars)objects.push({kind:'model-result',id:chart.id,body});
  }
  for(const [id,{detached,series,...own}] of Object.entries(views.own))if(shown.has(id))put('own-set',id,{...set(own),detached,series:series.filter(item=>sources.has(item.sourceId)&&(!item.subsetId||known.has(item.subsetId)))});
  for(const {layout,...screen} of screens.items){
    // Conditions of a subset that is only a draft are not an object yet.
    const kept=layout&&keepTabs(layout,tab=>isChartTab(tab)?shown.has(tab):known.has(tab.slice('subset-'.length)));
    if(screen.alone&&!tabsOf(kept).length)continue;
    const {height,axisLinks}=memory.get(screen.id)??{};
    put('screen',screen.id,{...screen,layout:kept??null,set:set(views.screens[screen.id]??{subsets:[],off:[]}),height:height??null,axisLinks:[...axisLinks??[]]});
  }
  if(relation&&[relation.leftId,relation.rightId].every(id=>session.datasets.some(table=>table.id===id))){
    const {id,revision,cardinality}=relation.index.relation;
    put('relation',id,{revision,cardinality,leftId:relation.leftId,rightId:relation.rightId,leftColumns:relation.leftColumns,rightColumns:relation.rightColumns,
      curves:mapped?{mapping:mapped.mapping,revision:mapped.revision}:null});
  }
  for(const log of session.logs)for(const {id,name,fileName,parts} of log.images)put('image',id,{logId:log.id,name,fileName,manifest:parts.manifest});
  for(const layering of layerings){const {id,readings,...rest}=layering;put('layering',id,{...rest,...keepsReadings(layering)&&{readings}});}
  for(const match of session.interpretation.matches)if(keepsMatch(match)){const {id,...rest}=match;put('depth-match',id,rest);}
  const {units,strata}=session.interpretation;
  for(const item of strata)if(keepsStrata(item)){const {id,...rest}=item;put('stratigraphy',id,rest);}
  if(keepsUnits(units,strata))put('horizons','horizons',{items:units});
  if(keepsRocks(session.interpretation))put('rocks','rocks',{items:rocks});
  const used=usedQuantities(session),own=session.quantities.filter(({id})=>used.has(id));
  if(own.length)put('dictionary','dictionary',{quantities:own.map(({id,name,group})=>({id,name,group}))});
  return {workspace:JSON.stringify({units:session.units,active:screens.items.some(screen=>screen.id===session.active)?session.active:null,charts:charts.last,screens:screens.last,...last&&{layerings:last}}),objects};
}

/** The same description without what only looking at the project changes. */
export function describeChanges(session:SessionSnapshot,/** Lists that a new project took from a set. Having them is not a change. */start?:Pick<Interpretation,'rocks'|'units'>){
  const {interpretation}=session;
  session={...session,interpretation:{...interpretation,...interpretation.rocks===start?.rocks&&{rocks:initialRocks},...interpretation.units===start?.units&&{units:initialUnits}}};
  // A result follows from the settings of its model.
  const {objects}=describeObjects({...session,results:new Map()}),parts=objects.map(({kind,id,body})=>{
    const value=JSON.parse(body);
    // Settings report their own changes, because they change in place.
    if(kind==='chart'){const {settings:_settings,screen:_screen,...chart}=value;return [id,chart];}
    if(kind!=='screen')return [id,value];
    // An object opened outside the named screens is only looked at.
    if(value.alone)return value.set.subsets.length+value.set.off.length?value.set:0;
    // The docking library reports sizes with small differences.
    const tidy=(tree:AreaTree):unknown=>'parts' in tree?[tree.direction,tree.parts.map(part=>[Math.round(part.size*100),tidy(part.tree)])]:tree.tabs;
    return [id,{...value,height:0,axisLinks:0,layout:value.layout&&tidy(value.layout.tree)}];
  });
  return JSON.stringify([session.units,parts.filter(Boolean),// A release that is loaded later is still the same source.
    describeSources(session).sort((a,b)=>a.id<b.id?-1:1)]);
}
const describeSources=({datasets,publicDatasets,logs,missing,histories}:SessionSnapshot)=>[...datasets.map(source=>describeTable(source,histories[source.id])),
  ...publicDatasets.map(({id,name,release}):SessionRelease=>({kind:'public',id,name,datasetId:release.dataset_id,version:release.version})),...missing,
  ...logs.map(describeLog)];

export function writeSession(session:SessionSnapshot):SessionContent{
  const {datasets,logs,histories,assigned}=session,colored=new Set(session.categories.map(category=>category.id));
  return {...describeObjects(session),
    sources:describeSources(session),
    tables:new Map(datasets.map(({id,table,identity})=>[id,{ordinals:identity?.ordinals??table.rows.map((_,index)=>String(index+1)),rows:table.rows}])),
    patches:datasets.flatMap(({id})=>(histories[id]?.operations??[]).flatMap(({revision,patches})=>patches.map(patch=>({source:id,revision,
      ordinal:ordinalOf(patch.row),field:Number(ordinalOf(patch.field)),original:patch.originalValue,previous:patch.previousValue,value:patch.newValue,unit:patch.unit})))),
    curves:logs.flatMap(({id,logs,images})=>[{source:id,position:depthPosition,values:logs.depthsM},...logs.curves.map(({position,values})=>({source:id,position,values})),
      ...images.flatMap(({id,parts})=>[...parts.depths.map((values,position)=>({source:id,position,values})),...parts.bearing?[{source:id,position:depthPosition,values:parts.bearing}]:[]])]),
    assignments:[...assigned].filter(([,category])=>colored.has(category)).map(([row,category])=>[category,row])};
}

/** Releases that a project names, so that they can be loaded before it opens. */
export const releasesOf=(content:Pick<SessionContent,'sources'>)=>content.sources.filter(source=>source.kind==='public');

const fail=():never=>{throw new Error('The project file is damaged.');};
const array=(value:unknown):unknown[]=>Array.isArray(value)?value:fail();
const strings=(value:unknown)=>array(value).map(item=>string(item));
const flag=(value:unknown):boolean=>typeof value==='boolean'?value:fail();
const optional=(value:unknown)=>value===undefined?undefined:identifier(value);
const count=(value:unknown)=>integer(value,0,Number.MAX_SAFE_INTEGER);

function readTable(source:SessionTable,stored:StoredTable|undefined,patches:readonly StoredPatch[]):{table:IdentifiedTable;history?:History}{
  const {id,name,decimal,columns,checksum,parsing}=source;
  if(!stored||stored.rows.some(row=>row.length>columns.length))return fail();
  const table={headers:columns.map(column=>column.name),rows:stored.rows},origin=localSourceRef(id),{ordinals}=stored;
  const identity={...sourceIdentity(id,{...table,rows:[]},checksum,parsing),ordinals,rows:ordinals.map(ordinal=>rowRef(origin,ordinal))};
  const units=Object.fromEntries(columns.flatMap(({quantity,unit},index)=>quantity===null?[]:[[index,{quantity,unit:unit!}]]));
  if(!source.history){if(patches.length)fail();return {table:{id,name,table,decimal,units,identity}};}
  const known=new Set(ordinals),byRevision=new Map<string,StoredPatch[]>(source.history.operations.map(({id})=>[id,[]]));
  for(const patch of patches){
    if(!known.has(patch.ordinal)||patch.field<0||patch.field>=columns.length)fail();
    (byRevision.get(patch.revision)??fail()).push(patch);
  }
  return {table:{id,name,table,decimal,units,identity},history:{current:source.history.current,redo:source.history.redo,
    operations:source.history.operations.map(({id,parent,author,reason,time,reset})=>({version:1,id,source:origin,parent,revision:id,author,reason,time,...reset&&{reset},
      patches:byRevision.get(id)!.map(({ordinal,field,original,previous,value,unit})=>{
        const row=rowRef(origin,ordinal),column=fieldRef(origin,field);
        return {row,field:column,measurementRef:localMeasurementRef(row,column),originalValue:original,previousValue:previous,newValue:value,unit,
          valueStatus:value.trim()?'valid' as const:'missing' as const};
      })}))}};
}
function readLog(source:SessionLog,curves:ReadonlyMap<string,Float64Array>):LogSource{
  const {id,name,fileName,checksum,spectra,curves:described,kind:_,...log}=source,at=(position:number)=>curves.get(id+'\n'+position)??fail();
  const depthsM=at(depthPosition),positions=new Set(described.map(curve=>curve.position));
  return {id,name,fileName,checksum,images:[],quantities:Object.fromEntries(described.flatMap(({position,quantity})=>quantity===null?[]:[[position,quantity]])),
    logs:{...log,depthsM,curves:described.map(({quantity:_,...curve})=>{
      const values=at(curve.position);
      if(values.length!==depthsM.length*curve.shape.reduce((size,part)=>size*part,1))fail();
      return {...curve,values};
    })},
    spectra:spectra.map(value=>{
      const spectrum=value as LogSpectrum;
      if(!array(spectrum.positions).every(position=>positions.has(position as number))||spectrum.kind!=='cumulative'&&spectrum.kind!=='separate'||
        spectrum.porosity!==null&&!positions.has(spectrum.porosity)||
        spectrum.edgesMs!==null&&(array(spectrum.edgesMs).length!==spectrum.positions.length+1||spectrum.edgesMs.some(edge=>edge!==null&&typeof edge!=='number')))fail();
      return {...spectrum,id:identifier(value.id),name:string(spectrum.name),unit:string(spectrum.unit)};
    })};
}
function readSubset(value:Record<string,unknown>,known:ReadonlySet<string>):Subset{
  const sourceId=string(value.sourceId);
  if(!known.has(sourceId))fail();
  return {id:identifier(value.id),sourceId,name:string(value.name),color:value.color===undefined?undefined:color(value.color),filters:array(value.filters).map(item=>{
    const filter=record(item);
    if(!Object.hasOwn(operators,string(filter.operator))||filter.domain!==undefined&&filter.domain!=='raw'&&filter.domain!=='normalized')fail();
    return {...filter,id:identifier(filter.id),field:string(filter.field,65536),value:string(filter.value,65536),upper:string(filter.upper,65536),categories:array(filter.categories).map(item=>string(item,65536)),
      lowerClosed:flag(filter.lowerClosed),upperClosed:flag(filter.upperClosed)} as Subset['filters'][number];
  })};
}
const color=(value:unknown)=>/^#[0-9a-f]{6}$/i.test(string(value))?value as string:fail();

/** Builds the whole session before any of it is shown. A broken reference is an error of the file. */
export function readSession(content:SessionContent,releases:ReadonlyMap<string,PublicSource>):SessionSnapshot{
  try{return restore(content,releases);}
  catch(error){throw new Error('The project file is damaged.',{cause:error});}
}
function restore(content:SessionContent,releases:ReadonlyMap<string,PublicSource>):SessionSnapshot{
  const sources=content.sources.map(readSessionSource),known=new Set(sources.map(source=>source.id));
  if(known.size!==sources.length||[...content.tables.keys()].some(id=>!known.has(id))||content.patches.some(patch=>!known.has(patch.source)))fail();
  const curves=new Map(content.curves.map(({source,position,values})=>[source+'\n'+position,values]));
  const histories:Record<string,History>={},datasets:IdentifiedTable[]=[],logs:LogSource[]=[],publicDatasets:PublicSource[]=[],missing:SessionRelease[]=[];
  for(const source of sources){
    if(source.kind==='local'){
      const {table,history}=readTable(source,content.tables.get(source.id),content.patches.filter(patch=>patch.source===source.id));
      datasets.push(table);
      if(history)histories[source.id]=history;
    }else if(source.kind==='log')logs.push(readLog(source,curves));
    else{
      const release=releases.get(source.id);
      if(release)publicDatasets.push(release);else missing.push(source);
    }
  }
  const bodies=(kind:string)=>content.objects.filter(object=>object.kind===kind).map(({id,body})=>({...record(JSON.parse(body)),id} as Record<string,unknown>&{id:string}));
  const ids=<T extends {id:string}>(items:T[])=>{const found=new Set(items.map(item=>identifier(item.id)));return found.size===items.length?found:fail();};
  const subsets=bodies('subset').map(value=>readSubset(value,known)),knownSubsets=ids(subsets);
  const categories=bodies('category').map(({id,name,color:value}):Category=>({id,name:string(name),color:color(value)})),knownCategories=ids(categories);
  const within=(values:unknown,known:ReadonlySet<string>)=>{const items=strings(values);return items.every(item=>known.has(item))?items:fail();};
  const set=(value:Record<string,unknown>):ViewSet=>({subsets:within(value.subsets,knownSubsets),off:within(value.off,knownCategories)});

  const layerings=bodies('layering').map(value=>readLayering(value,logs)),divided=ids(layerings),rocks=readRocks(bodies('rocks'));
  if(layerings.some(({beds})=>beds.some(({rock})=>rock!==null&&!rocks.some(item=>item.id===rock))))fail();
  const matches=bodies('depth-match').map(value=>readMatch(value,logs));
  if(ids(matches).size!==new Set(matches.map(match=>match.logId)).size)fail();
  const horizons=readUnits(bodies('horizons')),strata=bodies('stratigraphy').map(value=>readStrata(value,logs,horizons));
  if(ids(strata).size!==new Set(strata.map(item=>item.logId)).size)fail();
  const cores:Record<string,string>={},stored=bodies('chart'),models=new Map(stored.filter(value=>isModelKind(value.kind)).map(value=>[value.id,value])),storedScreens=bodies('screen'),knownScreens=ids(storedScreens);
  const items=stored.map((value):ChartObject=>{
    const sourceId=string(value.sourceId),kind=string(value.kind),{version,values}=record(value.settings),screen=optional(value.screen);
    const derived=readModelSource(sourceId),picked=readPickingSource(sourceId);
    if(!(derived?models.has(derived.model)&&!isModelKind(kind):picked?layerings.some(item=>item.id===picked.layering&&item.logId===picked.logId)&&['crossplot','histogram','table'].includes(kind):known.has(sourceId)||kind==='relativePermeability'&&!sourceId)||!Object.hasOwn(chartTitles,kind)||!value.id.startsWith('chart-'))fail();
    if(value.core!==null){const core=string(value.core);if(!known.has(core))fail();cores[value.id]=core;}
    const layering=value.layering===undefined||value.layering===''?value.layering:divided.has(string(value.layering))?value.layering as string:fail();
    return {id:value.id,kind:kind as ChartKind,...layering!==undefined&&{layering},number:count(value.number),name:string(value.name),sourceId,...screen!==undefined&&knownScreens.has(screen)&&{screen},...kind==='leverett'&&{model:readModel(value.model)},...kind==='shale'&&{shale:readShale(value.shale)},...kind==='porosity'&&{porosity:readPorosity(value.porosity)},...kind==='saturation'&&{saturation:readSaturation(value.saturation)},...kind==='permeability'&&{permeability:readPermeability(value.permeability)},...kind==='permeabilityLog'&&{permeabilityLog:readPermeabilityLog(value.permeabilityLog)},...kind==='nmrPermeability'&&{nmrPermeability:readNmr(value.nmrPermeability)},...kind==='chain'&&{chain:readChain(value.chain)},...kind==='calculator'&&{calculator:readCalculator(value.calculator,logs.find(log=>log.id===sourceId))},...kind==='joint'&&{joint:readJoint(value.joint)},...kind==='relativePermeability'&&{relativePermeability:readRelative(value.relativePermeability)},
      settings:readSettings({version,values:record(values)} as SavedSettings)};
  }),charts=ids(items);
  if(!soundChains({items,last:{}})||items.some(({id})=>findCircle(items,id,id)))fail();
  const results=new Map<string,StoredResult>();
  for(const value of bodies('model-result')){
    const model=models.get(value.id)??fail();
    // A chain calculates nothing of its own, and own formulas are calculated on opening.
    if(model.kind==='chain'||model.kind==='calculator')fail();
    const log=logs.find(log=>log.id===model.sourceId);
    const result=model.kind==='shale'?readShaleResult(value,log):model.kind==='porosity'?readPorosityResult(value,log):model.kind==='saturation'?readSaturationResult(value,log):model.kind==='permeabilityLog'?readPermeabilityLogResult(value,log):model.kind==='nmrPermeability'?readNmrResult(value,log):model.kind==='joint'?readJointResult(value,log):model.kind==='relativePermeability'?readRelativeResult(value):model.kind==='permeability'?readPermeabilityResult(value,items.find(item=>item.id===value.id)!.permeability!.equation):readResult(value);
    if(result)results.set(value.id,result);
  }
  const own=Object.fromEntries(bodies('own-set').map((value):[string,OwnSet]=>charts.has(value.id)?[value.id,{...set(value),detached:flag(value.detached),series:array(value.series).map((item):SeriesChoice=>{
    const series=record(item),subsetId=string(series.subsetId),sourceId=string(series.sourceId);
    if(!known.has(sourceId)||subsetId&&!knownSubsets.has(subsetId))fail();
    return {id:string(series.id),sourceId,subsetId,...series.color!==undefined&&{color:color(series.color)},...series.x!==undefined&&{x:string(series.x,65536)},...series.y!==undefined&&{y:string(series.y,65536)}};
  })}]:fail()));
  const sets:Record<string,ViewSet>={},memory=new Map<string,ScreenMemory>();
  const screens=storedScreens.map(({id,number,name,dataset,alone,layout,set:shown,height,axisLinks}):Screen=>{
    if(dataset!==undefined&&!known.has(string(dataset)))fail();
    sets[id]=set(record(shown));
    memory.set(id,{height:height===null?null:integer(height,100,10000),axisLinks:new Map(array(axisLinks).map((link):[string,string]=>{const [from,to]=strings(link);return [from??fail(),to??fail()];}))});
    return {id,number:count(number),name:string(name),...dataset!==undefined&&{dataset:dataset as string},...alone!==undefined&&{alone:flag(alone)},
      ...layout!==null&&{layout:parseLayout(layout,tab=>isChartTab(tab)?charts.has(tab):knownSubsets.has(tab.slice('subset-'.length)))??fail()}};
  });
  for(const image of bodies('image')){
    const log=logs.find(log=>log.id===image.logId)??fail(),manifest=record(image.manifest) as unknown as ImageManifest;
    const depths=array(manifest.levels).map((_,level)=>curves.get(image.id+'\n'+level)??fail());
    log.images=[...log.images,{id:image.id,name:string(image.name),fileName:string(image.fileName),parts:ImageParts.restore(manifest,depths,curves.get(image.id+'\n'+depthPosition)??null)}];
  }
  const assigned=new Map(content.assignments.map(([category,row])=>knownCategories.has(category)?[row,category]:fail()));
  const {relation,mapped}=readRelation(bodies('relation'),datasets);
  const workspace=record(JSON.parse(content.workspace)),units=typeof workspace.units==='string'?workspace.units:readDisplay(workspace.units)??fail(),last=record(workspace.charts);
  if(typeof units==='string'&&units!=='source'&&!Object.hasOwn(unitSystems,units))fail();
  const active=workspace.active===null?undefined:identifier(workspace.active);
  if(active!==undefined&&!knownScreens.has(active))fail();
  return {datasets,publicDatasets,logs,missing,histories,relation,mapped,units:units as WorkspaceUnits,subsets,categories,assigned,
    charts:{items,last:Object.fromEntries((Object.keys(chartTitles) as ChartKind[]).flatMap(kind=>last[kind]===undefined?[]:[[kind,count(last[kind])]]))},
    screens:{items:screens,last:count(workspace.screens)},views:{screens:sets,own},cores,memory,results,active,quantities:readQuantities(bodies('dictionary')),
    interpretation:{layerings,matches,units:horizons,strata,rocks,last:workspace.layerings===undefined?0:count(workspace.layerings)},unread:content.objects.filter(({kind})=>!knownKinds.has(kind)).length};
}
const knownKinds=new Set(['subset','category','chart','model-result','own-set','screen','relation','image','layering','rocks','depth-match','horizons','stratigraphy','dictionary']);
/** Only names and groups: the id of a quantity says its units. One without a name here is still readable. */
function readQuantities(objects:readonly Record<string,unknown>[]):OwnQuantity[]{
  if(objects.length>1)fail();
  const quantities=array(objects[0]?.quantities??[]).map((item):OwnQuantity=>{
    const {id,name,group}=record(item),quantity={id:string(id),name:string(name),group:string(group)};
    checkQuantity(quantity);
    return quantity;
  });
  return new Set(quantities.map(({id})=>id)).size===quantities.length?quantities:fail();
}
const maxBoundaries=10000;
function readLayering(value:Record<string,unknown>&{id:string},logs:readonly LogSource[]):Layering{
  const logId=string(value.logId),boundaries=array(value.boundaries).map(item=>{const {id,depth}=record(item);return {id:identifier(id),depth:typeof depth==='number'?depth:fail()};});
  if(!logs.some(log=>log.id===logId)||boundaries.length>maxBoundaries)fail();
  const beds=array(value.beds).map(item=>{const bed=record(item);return {id:identifier(bed.id),name:string(bed.name),rock:bed.rock===null?null:identifier(bed.rock),note:string(bed.note,65536),skip:flag(bed.skip)};});
  checkLayers({boundaries,beds});
  return {id:value.id,number:count(value.number),name:string(value.name),logId,boundaries,beds,readings:value.readings===undefined?noReadings:readReadings(record(value.readings),{boundaries,beds})};
}
const finite=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:fail();
/** A curve, a model or core that is gone is not an error: it only does not move. */
function readMatch(value:Record<string,unknown>&{id:string},logs:readonly LogSource[]):DepthMatch{
  const logId=string(value.logId),curve=(item:unknown):CurveRef=>{const {logId,position}=record(item);return {logId:string(logId),position:integer(position,1,Number.MAX_SAFE_INTEGER)};};
  const unique=(items:readonly string[])=>{if(new Set(items).size!==items.length)fail();};
  if(!logs.some(log=>log.id===logId))fail();
  const sets=array(value.sets).map(item=>{
    const set=record(item),ties=array(set.ties).map(item=>{const {id,source,depth}=record(item);return {id:identifier(id),source:finite(source),depth:finite(depth)};});
    if(ties.length>maxBoundaries)fail();
    checkTies(ties);
    return {id:identifier(set.id),curves:array(set.curves).map(curve),ties};
  });
  const cores=array(value.cores).map(item=>{
    const core=record(item),runs=array(core.runs).map((item):CoreRun=>{const {id,from,shift}=record(item);return {id:identifier(id),from:finite(from),shift:finite(shift)};});
    if(runs.length>maxBoundaries||runs.some((run,index)=>index>0&&run.from<=runs[index-1].from))fail();
    unique(runs.map(run=>run.id));
    return {sourceId:string(core.sourceId),wellField:string(core.wellField,65536),well:string(core.well,65536),runs};
  });
  unique(sets.map(set=>set.id));
  unique(sets.flatMap(set=>set.curves.map(({logId,position})=>position+':'+logId)));
  unique(cores.map(({sourceId,wellField,well})=>JSON.stringify([sourceId,wellField,well])));
  return {id:value.id,logId,on:flag(value.on),reference:value.reference===null?null:curve(value.reference),sets,cores};
}
/** A curve, a model or core that is gone is not an error: its column says so and keeps what was typed. */
function readReadings(value:Record<string,unknown>,{beds}:Layers):Readings{
  const inset=finite(value.inset),last=count(value.last),columns=array(value.columns).map((item):ReadingColumn=>{
    const column=record(item),method=readingMethods.includes(column.method as ReadingMethod)?column.method as ReadingMethod:fail(),own={id:integer(column.id,1,last),method,name:string(column.name),unit:string(column.unit)};
    if(column.core===undefined)return {...own,logId:string(column.logId),position:integer(column.position,1,Number.MAX_SAFE_INTEGER)};
    const core=record(column.core);
    return {...own,core:{sourceId:string(core.sourceId),field:string(core.field,65536),wellField:string(core.wellField,65536),well:string(core.well,65536)}};
  });
  const manual=array(value.manual).map(item=>{const {column,bed,value,top,base,match}=record(item);return {column:count(column),bed:string(bed),value:finite(value),top:finite(top),base:finite(base),...match!==undefined&&{match:array(match).map(finite)}};});
  if(inset<0||columns.length>maxColumns||new Set(columns.map(column=>column.id)).size!==columns.length||new Set(manual.map(({column,bed})=>column+'\n'+bed)).size!==manual.length||
    manual.some(({column,bed,top,base})=>top>=base||!beds.some(item=>item.id===bed)||!columns.some(item=>item.id===column&&!('core' in item))))fail();
  return {inset,columns,manual,last};
}
function readStrata(value:Record<string,unknown>&{id:string},logs:readonly LogSource[],units:readonly Unit[]):Strata{
  const logId=string(value.logId),base=value.base===null?null:finite(value.base),tops=array(value.tops).map(item=>{const {unit,depth,sure}=record(item);return {unit:identifier(unit),depth:finite(depth),sure:flag(sure)};});
  if(!logs.some(log=>log.id===logId)||tops.some(({unit})=>!units.some(({id})=>id===unit)))fail();
  checkTops(tops,base);
  return {id:value.id,logId,tops,base};
}
/** The order of the list is the order of ages. */
function readUnits([value,...more]:Record<string,unknown>[]):readonly Unit[]{
  if(!value)return initialUnits;
  const items=array(value.items).map((item):Unit=>{const unit=record(item);return {id:identifier(unit.id),index:string(unit.index),name:string(unit.name),color:color(unit.color),note:string(unit.note,65536),...unit.parent!==undefined&&{parent:identifier(unit.parent)}};});
  checkParents(items.map(({id})=>id),parentsOf(items));
  return more.length||new Set(items.map(item=>item.id)).size!==items.length?fail():items;
}
function readRocks([value,...more]:Record<string,unknown>[]):readonly Rock[]{
  if(!value)return initialRocks;
  const items=array(value.items).map((item):Rock=>{const rock=record(item);return {id:identifier(rock.id),...rock.code!==undefined&&{code:string(rock.code)},name:string(rock.name),color:color(rock.color),pattern:Object.hasOwn(patterns,string(rock.pattern))?rock.pattern as Pattern:fail()};});
  return more.length||new Set(items.map(item=>item.id)).size!==items.length?fail():items;
}
function readRelation([value,...more]:(Record<string,unknown>&{id:string})[],tables:readonly IdentifiedTable[]):Pick<SessionSnapshot,'relation'|'mapped'>{
  if(!value)return {};
  if(more.length)fail();
  const left=tables.find(table=>table.id===value.leftId)??fail(),right=tables.find(table=>table.id===value.rightId)??fail();
  const columns=(source:IdentifiedTable,value:unknown)=>array(value).map(column=>integer(column,0,source.table.headers.length-1));
  const rightColumns=columns(right,value.rightColumns),definition={id:value.id,revision:integer(value.revision,1,Number.MAX_SAFE_INTEGER)-1};
  // The next revision after the stored one less one is the stored one.
  const relation=previewRelation(left,right,columns(left,value.leftColumns),rightColumns,string(value.cardinality) as Cardinality,{index:{relation:definition}} as WorkspaceRelation);
  if(value.curves===null)return {relation};
  const {mapping,revision}=record(value.curves);
  const curves=record(mapping) as CurveMapping;
  return {relation,mapped:{mapping:curves,revision:identifier(revision),...mapLocalCurves(right,rightColumns,curves)}};
}
