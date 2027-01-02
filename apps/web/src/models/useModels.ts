import {createContext,useContext,useMemo,useRef} from 'react';
import {useTranslation} from '../i18n';
import {checkedRows} from '../subsets';
import type {AnalysisSource,CheckedRows} from '../subsets';
import {baseSource,bedsOf,chartName,findChart,findCircle,isModel,modelSourceId,readModelSource} from '../workspace/screens';
import type {DataSession} from '../workspace/dataSession';
import {localOrigins} from '../workspace/OriginDialog';
import type {SessionTables} from '../workspace/sessionTables';
import type {PanelSource} from '../workspace/DockWorkspace';
import {viewOf} from '../workspace/viewSets';
import {defaultSettings,hash,noRows,prepareModel,readRows} from './leverettModel';
import type {LeverettSettings,ModelResult,ModelRows,ModelSource,Prepared} from './leverettModel';
import {modelTable} from './modelTables';
import type {ModelPart} from './modelTables';
import {bedSource,bedSteps,bedTable,readBeds,sameBeds,withBeds} from './bedInput';
import type {BedRows} from './bedInput';
import {sourceDepth} from '../../../../src/geolab/log_picking';
import {coreShift,matchedDepths,tiesOf} from '../picking/matching';
import type {DepthMatch} from '../picking/matching';
import {layeringName,noInterpretation} from '../picking/layering';
import type {Layering} from '../picking/layering';
import {bedReading,boundsOf,findColumn,firstMethod,seriesOf} from '../picking/readings';
import {baseQuantity,logUnitFactor} from '../../../../src/geolab/units/dictionary';
import type {LogSource} from '../logs/logSource';
import type {TrackMark} from '../logs/trackModel';
import {defaultShale,prepareShale,shaleLog,shaleMarks,shaleTable} from './shaleModel';
import type {PreparedShale,ShaleSettings,ShaleStored} from './shaleModel';
import {compareCore,coreTable,defaultPorosity,inputLine,inputModel,methodCurves,porosityLog,porosityTable,preparePorosity} from './porosityModel';
import type {CoreComparison,PorositySettings,PorosityStored,PreparedPorosity,ModelSupply} from './porosityModel';
import {defaultSaturation,prepareSaturation,saturationLog,saturationMarks,saturationTable} from './saturationModel';
import type {PreparedSaturation,SaturationSettings,SaturationStored} from './saturationModel';
import {defaultPermeability,noCoreRows,permeabilityTable,preparePermeability,readCore} from './permeabilityModel';
import type {CoreRows,PermeabilitySettings,PermeabilityStored,PreparedPermeability} from './permeabilityModel';

import {comparedModel,defaultNmr,fromCore,nmrComparison,nmrLog,nmrMarks,nmrTable,prepareNmr,spectrumId} from './nmrModel';
import type {NmrSettings,NmrStored,PreparedNmr} from './nmrModel';
import {nmrCoreTable,readNmrCore} from './nmrCore';
import {defaultPermeabilityLog,permeabilityLog,permeabilityLogTable,preparePermeabilityLog} from './permeabilityLogModel';
import {placeValues} from './logTable';
import {defaultJoint,jointCore,jointCoreTable,jointLog,jointMarks,jointTable,prepareJoint} from './jointModel';
import type {JointSettings,JointStored,PreparedJoint} from './jointModel';
import {calculate,orders,bedFields,calculatorLog,calculatorTable,curveKey,describeCurve,emptyCalculator,formulaOf,handField,inputCurves,keyModel,modelKey,readsBeds,resultUnit,usedSources} from '../calculator/calculatorModel';
import type {Calculation,CalculatorCurves,CalculatorSettings,InputCurve,Supplied} from '../calculator/calculatorModel';
import {chainOf,chainResults,chainTable,fileColumn} from './chainModel';
import type {ChainColumn} from './chainModel';
import type {ClassSupply,PermeabilityLogSettings,PermeabilityLogStored,PreparedPermeabilityLog} from './permeabilityLogModel';
import {defaultRelative,noRelative,prepareRelative,readRelative,relativeTable} from './relativeModel';
import type {PreparedRelative,RelativeData,RelativeSettings,RelativeStored} from './relativeModel';

/** A finished calculation of any model. The kind of the model tells which one. */
export type StoredResult=ModelResult|ShaleStored|PorosityStored|SaturationStored|PermeabilityStored|PermeabilityLogStored|NmrStored|RelativeStored|JointStored;

export type ModelState={data?:ModelSource;settings:LeverettSettings;prepared:Prepared;checked?:CheckedRows;/** Last complete calculation. */stored?:ModelResult;/** The data or the settings have changed after it. */outdated:boolean};
export type ShaleState={kind:'shale';source?:LogSource;/** What the last result was made from: the file, or its beds as they were then. */drawn?:LogSource;settings:ShaleSettings;prepared:PreparedShale;stored?:ShaleStored;outdated:boolean};
export type PorosityState={kind:'porosity';source?:LogSource;/** What the last result was made from: the file, or its beds as they were then. */drawn?:LogSource;settings:PorositySettings;prepared:PreparedPorosity;stored?:PorosityStored;outdated:boolean};
export type SaturationState={kind:'saturation';source?:LogSource;/** What the last result was made from: the file, or its beds as they were then. */drawn?:LogSource;settings:SaturationSettings;prepared:PreparedSaturation;stored?:SaturationStored;outdated:boolean};
export type PermeabilityState={source?:AnalysisSource;settings:PermeabilitySettings;prepared:PreparedPermeability;checked?:CheckedRows;stored?:PermeabilityStored;outdated:boolean};
export type RelativeState={source?:AnalysisSource;settings:RelativeSettings;prepared:PreparedRelative;checked?:CheckedRows;stored?:RelativeStored;outdated:boolean};
export type PermeabilityLogState={kind:'permeabilityLog';source?:LogSource;settings:PermeabilityLogSettings;prepared:PreparedPermeabilityLog;stored?:PermeabilityLogStored;outdated:boolean};
export type NmrState={kind:'nmrPermeability';source?:LogSource;settings:NmrSettings;prepared:PreparedNmr;stored?:NmrStored;outdated:boolean};
export type JointState={kind:'joint';source?:LogSource;settings:JointSettings;prepared:PreparedJoint;stored?:JointStored;outdated:boolean};
/** Own formulas. They are calculated on the page at once, so no result is kept. */
export type CalculatorState={source?:LogSource;/** Rows of the calculation: the file, or the beds of the division with their readings. */rows?:LogSource;/** Why the chosen division cannot be read. */problem?:string;settings:CalculatorSettings;calculation:Calculation;/** An input is going to change. */outdated:boolean};
/** A line of a calculation that another model can take. */
export type LineOption={/** `model:<id>:<number>`. */setting:string;label:string;/** Names of the circle that the choice would close. */circle?:string};
export type LogModelState=ShaleState|PorosityState|SaturationState|PermeabilityLogState|NmrState|JointState;
export type Models={/** Tables and published datasets that a model can read. */sources:readonly AnalysisSource[];dataOf:(sourceId:string)=>ModelSource|undefined;stateOf:(id:string)=>ModelState|undefined;permeabilityOf:(id:string)=>PermeabilityState|undefined;relativeOf:(id:string)=>RelativeState|undefined;sourceOf:(id:string)=>PanelSource|undefined;
  /** Files that a model of logs can read. */logs:readonly LogSource[];shaleOf:(id:string)=>ShaleState|undefined;porosityOf:(id:string)=>PorosityState|undefined;saturationOf:(id:string)=>SaturationState|undefined;permeabilityLogOf:(id:string)=>PermeabilityLogState|undefined;nmrOf:(id:string)=>NmrState|undefined;jointOf:(id:string)=>JointState|undefined;logModelOf:(id:string)=>LogModelState|undefined;calculatorOf:(id:string)=>CalculatorState|undefined;/** Curves that a calculation can take. */calculatorCurves:(id:string)=>CalculatorCurves;/** The result of a model or a calculation no longer matches its input. */outdatedOf:(id:string)=>boolean;
  /** Declared lines of calculations with this quantity that read the same rows. */linesFor:(id:string,quantity:string,beds?:string)=>readonly LineOption[];
  /** Result of a model or a calculation for another model of the same file. */supplyFor:(sourceId:string,/** Division, when the models read beds. */beds?:string)=>ModelSupply;
  /** Core of the well against total porosity. Undefined while no core is chosen or nothing is calculated. */coreOf:(id:string)=>CoreComparison|undefined;
  /** Calculated curves of all models, on the depths of their files. */calculatedLogs:readonly LogSource[];marksOf:(sourceId:string)=>readonly TrackMark[];
  /** The model has a complete result. */hasResult:(id:string)=>boolean};
export const ModelsContext=createContext<Models|null>(null);
export const useModelContext=()=>useContext(ModelsContext)!;

/** Models read the same tables as charts, and their results are sources of other charts. */
export function useModels(session:DataSession,tables:SessionTables,logs:readonly LogSource[]):Models{
  const t=useTranslation();
  const {charts,subsets,views,results}=session,{analysisSources,activeRelation}=tables;
  // An input is built again only when something it is made of has changed.
  const cache=useRef(new Map<string,{parts:unknown[];state:ModelState}>());
  // Reading a large release takes longer than typing a number, so rows are kept while only conditions change.
  const read=useRef(new Map<string,{parts:unknown[];rows:ModelRows;checked?:CheckedRows}>());
  const divided=useRef(new Map<string,{parts:unknown[];source:LogSource}>()),stepped=useRef(new WeakMap<LogSource,LogSource>()),drawnBeds=useRef(new WeakMap<BedRows,{file:LogSource;source:LogSource}>());
  // Without models that read beds or matched core an edit of a boundary changes nothing here.
  const interpreted=charts.items.some(chart=>bedsOf(chart)!==undefined||chart.calculator?.division!==undefined||!!chart.nmrPermeability?.fit||!!chart.joint?.core)||[...results.values()].some(result=>'input' in result&&'beds' in result.input&&!!result.input.beds),{layerings,matches,rocks}=interpreted?session.interpretation:noInterpretation;
  const cores=useRef(new Map<string,{parts:unknown[];state:PermeabilityState}>()),coreRows=useRef(new Map<string,{parts:unknown[];rows:CoreRows;checked?:CheckedRows}>());
  const relatives=useRef(new Map<string,{parts:unknown[];state:RelativeState}>()),relativeRows=useRef(new Map<string,{parts:unknown[];rows:RelativeData;checked?:CheckedRows}>());
  const shales=useRef(new Map<string,{parts:unknown[];state:ShaleState}>()),porosities=useRef(new Map<string,{parts:unknown[];state:PorosityState}>()),saturations=useRef(new Map<string,{parts:unknown[];state:SaturationState}>()),flows=useRef(new Map<string,{parts:unknown[];state:PermeabilityLogState}>()),resonances=useRef(new Map<string,{parts:unknown[];state:NmrState}>()),joints=useRef(new Map<string,{parts:unknown[];state:JointState}>()),comparisons=useRef(new Map<string,{parts:unknown[];comparison:CoreComparison}>()),curves=useRef(new Map<string,{parts:unknown[];log:LogSource}>()),calculations=useRef(new Map<string,{parts:unknown[];state:CalculatorState}>()),bedValues=useRef(new Map<string,{parts:unknown[];values:Float64Array;manual:number[]}>()),prints=useRef(new WeakMap<Float64Array,string>());
  return useMemo(()=>{
    const drawn=new Map<string,PanelSource|undefined>();
    function dataOf(sourceId:string):ModelSource|undefined{
      const source=analysisSources.find(item=>item.id===sourceId),linked=activeRelation&&[activeRelation.leftId,activeRelation.rightId];
      const table=linked?.includes(sourceId)?analysisSources.find(item=>item.id===linked.find(id=>id!==sourceId))?.local:undefined;
      return source&&{source,...table&&{related:{table,relation:activeRelation!}}};
    }
    /** A copy of a model, or a model that is as it was before, needs no new calculation. */
    function resultFor(id:string,fingerprint:string|undefined){
      const own=results.get(id);
      return {own,same:own?.fingerprint===fingerprint?own:fingerprint?[...results.values()].find(item=>item.fingerprint===fingerprint):undefined};
    }
    /** The file of a model, or the readings of its beds. */
    function inputOf(sourceId:string,beds:string|undefined):{source?:LogSource;problem?:string}{
      const file=logs.find(item=>item.id===sourceId);
      if(!file||beds===undefined)return {source:file};
      const layering=layerings.find(item=>item.id===beds&&item.logId===sourceId),match=matches.find(item=>item.logId===sourceId);
      if(!layering)return {source:file,problem:'The division into beds is deleted. Choose another source of values.'};
      const parts=[layering.boundaries,layering.beds,layering.readings,file,match],known=divided.current.get(beds);
      if(known?.parts.every((part,index)=>part===parts[index]))return {source:known.source};
      const source=bedSource(file,readBeds(layering,file,match));
      divided.current.set(beds,{parts,source});
      return {source};
    }
    function drawnFrom(stored:{input:{source:string;beds?:BedRows}}|undefined){
      const file=stored&&logs.find(item=>item.id===stored.input.source),beds=stored?.input.beds;
      if(!file||!beds)return file;
      const known=drawnBeds.current.get(beds);
      if(known?.file===file)return known.source;
      const source=bedSource(file,beds);
      drawnBeds.current.set(beds,{file,source});
      return source;
    }
    const refused=<Prepared extends {problem?:string;fingerprint?:string;input?:object}>(prepared:Prepared,problem:string|undefined):Prepared=>problem?{...prepared,problem,fingerprint:undefined,input:undefined}:prepared;
    function shaleOf(id:string):ShaleState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='shale')return undefined;
      const {source,problem}=inputOf(chart.sourceId,chart.shale?.beds),parts=[chart.shale,source,problem,results],known=shales.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.state;
      const settings=chart.shale??defaultShale,prepared=refused(withBeds(source,prepareShale(source,settings)),problem),{own,same}=resultFor(id,prepared.fingerprint);
      // A result of another file says nothing about this one.
      const kept=(same??own) as ShaleStored|undefined,stored=kept?.input.source===source?.id?kept:undefined,state:ShaleState={kind:'shale',source,drawn:drawnFrom(stored),settings,prepared,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      shales.current.set(id,{parts,state});
      return state;
    }
    /** Equal for equal values. Seven digits leave out what differs between browsers. */
    function printOf(values:Float64Array){
      const known=prints.current.get(values)??hash(new Uint32Array(Float32Array.from(values).buffer).join());
      prints.current.set(values,known);
      return known;
    }
    /** A complete and current result of another model or calculation of the same file. */
    const supplyFor=(sourceId:string,beds?:string):ModelSupply=>(model,what,line)=>{
      if(line!==undefined){
        const state=calculatorOf(model),quantity=what==='shale'?'shale_volume_fraction':'porosity_fraction',own=state?.settings.results.find(({number})=>number===line);
        if(!state||!own)return {problem:'The calculation of this curve is deleted. Choose another source.'};
        if(state.source?.id!==sourceId)return {problem:'The calculation belongs to another file. Choose another source.'};
        if(state.settings.beds!==beds)return {problem:'The calculation reads other values than this model: a curve or another division into beds. Choose another source.'};
        const factor=baseQuantity(own.quantity)===quantity?logUnitFactor(quantity,resultUnit(own.quantity,own.unit)):undefined,found=state.calculation.lines.find(({number})=>number===line);
        if(factor===undefined)return {problem:'The quantity of this curve has changed on the page of its calculation. Choose another source.'};
        if(!found?.count)return {problem:'The line of the calculation has no result. Open its page and check the formula.'};
        if(state.outdated)return {problem:'The calculation reads a model that is not calculated again yet. This model waits for it.'};
        return {fingerprint:'line:'+printOf(found.values)+':'+factor,values:factor===1?found.values:found.values.map(value=>value*factor)};
      }
      const shale=what==='shale',state=shale?shaleOf(model):porosityOf(model);
      if(!state)return {problem:shale?'The shale volume model is deleted. Choose another source of shale volume.':'The porosity model is deleted. Choose another source of porosity.'};
      if(state.source?.id!==sourceId)return {problem:shale?'The shale volume model belongs to another file. Choose another source of shale volume.':'The porosity model belongs to another file. Choose another source of porosity.'};
      if(state.settings.beds!==beds)return {problem:shale?'The shale volume model reads other values than this model: a curve or another division into beds. Choose another source of shale volume.':'The porosity model reads other values than this model: a curve or another division into beds. Choose another source of porosity.'};
      if(!state.stored)return {problem:shale?'The shale volume model has no result yet. Open its page and finish it.':'The porosity model has no result yet. Open its page and finish it.'};
      if(state.outdated)return {problem:shale?'The shale volume model has changed and is not calculated again yet. This model waits for it.':'The porosity model has changed and is not calculated again yet. This model waits for it.'};
      return {fingerprint:state.stored.fingerprint+(what==='effective'?':effective':''),values:rowsOf(model)!.logs.curves[what==='effective'?1:0].values};
    };
    const inputState=(model:string|undefined)=>model===undefined?undefined:shaleOf(model)??porosityOf(model)??calculatorOf(model);
    function porosityOf(id:string):PorosityState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='porosity')return undefined;
      const settings=chart.porosity??defaultPorosity('density'),{source,problem}=inputOf(chart.sourceId,settings.beds),model=inputModel(settings.shale);
      const parts=[chart.porosity,source,problem,results,inputState(model)],known=porosities.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.state;
      const prepared=refused(withBeds(source,preparePorosity(source,settings,supplyFor(chart.sourceId,settings.beds))),problem),{own,same}=resultFor(id,prepared.fingerprint);
      // A result of an equal model names other models.
      const found=(same??own) as PorosityStored|undefined,kept=found&&found!==own?{...found,input:{...found.input,shale:settings.shale}}:found,stored=kept?.input.source===source?.id?kept:undefined,state:PorosityState={kind:'porosity',source,drawn:drawnFrom(stored),settings,prepared,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      porosities.current.set(id,{parts,state});
      return state;
    }
    function saturationOf(id:string):SaturationState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='saturation')return undefined;
      const settings=chart.saturation??defaultSaturation,{source,problem}=inputOf(chart.sourceId,settings.beds),porosity=inputModel(settings.porosity),shale=inputModel(settings.shale);
      const parts=[chart.saturation,source,problem,results,inputState(porosity),inputState(shale)],known=saturations.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.state;
      const prepared=refused(withBeds(source,prepareSaturation(source,settings,supplyFor(chart.sourceId,settings.beds))),problem),{own,same}=resultFor(id,prepared.fingerprint);
      const found=(same??own) as SaturationStored|undefined,kept=found&&found!==own?{...found,input:{...found.input,porosity:settings.porosity,shale:settings.equation==='simandoux'?settings.shale:'none'}}:found,stored=kept?.input.source===source?.id?kept:undefined,state:SaturationState={kind:'saturation',source,drawn:drawnFrom(stored),settings,prepared,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      saturations.current.set(id,{parts,state});
      return state;
    }
    /** Classes of a complete and current model for core. */
    const classesOf:ClassSupply=model=>{
      const state=permeabilityOf(model);
      return !state?{problem:'The permeability model for core is deleted. Choose another one.'}:!state.stored?{problem:'The permeability model for core has no result yet. Open its page and finish it.'}:
        state.outdated?{problem:'The permeability model for core has changed. Open its page and finish it.'}:{equation:state.settings.equation,classes:state.stored.result.classes};
    };
    function permeabilityLogOf(id:string):PermeabilityLogState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='permeabilityLog')return undefined;
      const settings=chart.permeabilityLog??defaultPermeabilityLog,source=logs.find(item=>item.id===chart.sourceId),porosity=inputModel(settings.porosity),core=inputModel(settings.core);
      const parts=[chart.permeabilityLog,source,results,inputState(porosity),core!==undefined&&permeabilityOf(core)],known=flows.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.state;
      const prepared=preparePermeabilityLog(source,settings,supplyFor(chart.sourceId),classesOf),{own,same}=resultFor(id,prepared.fingerprint);
      const kept=(same??own) as PermeabilityLogStored|undefined,stored=kept?.input.source===source?.id?kept:undefined,state:PermeabilityLogState={kind:'permeabilityLog',source,settings,prepared,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      flows.current.set(id,{parts,state});
      return state;
    }
    function nmrOf(id:string):NmrState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='nmrPermeability')return undefined;
      const settings=chart.nmrPermeability??defaultNmr,{well,fit}=settings,source=logs.find(item=>item.id===chart.sourceId),core=fit&&well&&analysisSources.find(item=>item.id===well.sourceId),match=core&&matches.find(item=>item.logId===chart.sourceId);
      const parts=[settings,source,results,core?.local,core?.scientific,match],known=resonances.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.state;
      // A match moves core and the curves of the log. The model stays at the depths of the file, so core comes to them.
      const spectrum=source?.spectra.find(item=>item.id===spectrumId(settings.input)),ties=tiesOf(match,{logId:chart.sourceId,position:spectrum?.positions[0]??settings.porosity});
      const prepared=prepareNmr(source,settings,readNmrCore(core,well,fit,depth=>sourceDepth(ties,depth+coreShift(match,well!,depth)))),{own,same}=resultFor(id,prepared.fingerprint);
      const kept=(same??own) as NmrStored|undefined,stored=kept?.input.source===source?.id?kept:undefined,state:NmrState={kind:'nmrPermeability',source,settings,prepared,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      resonances.current.set(id,{parts,state});
      return state;
    }
    function jointOf(id:string):JointState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='joint')return undefined;
      const settings=chart.joint??defaultJoint,source=logs.find(item=>item.id===chart.sourceId),parts=[settings,source,results],known=joints.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.state;
      const prepared=prepareJoint(source,settings),{own,same}=resultFor(id,prepared.fingerprint);
      const kept=(same??own) as JointStored|undefined,stored=kept?.input.source===source?.id?kept:undefined,state:JointState={kind:'joint',source,settings,prepared,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      joints.current.set(id,{parts,state});
      return state;
    }
    const logModelOf=(id:string):LogModelState|undefined=>shaleOf(id)??porosityOf(id)??saturationOf(id)??permeabilityLogOf(id)??nmrOf(id)??jointOf(id);
    function coreOf(id:string){
      const joint=jointOf(id);
      if(joint){
        const {settings:{core:choice},source,stored}=joint,core=choice&&analysisSources.find(item=>item.id===choice.sourceId);
        if(!source||!stored||!core)return undefined;
        const match=matches.find(item=>item.logId===source.id),parts=[core.local,core.scientific,choice,source,stored,match],known=comparisons.current.get(id);
        if(known?.parts.every((part,index)=>part===parts[index]))return known.comparison;
        // The model stays at the depths of the file, so core comes to them.
        const ties=tiesOf(match,{logId:source.id,position:Object.values(stored.input.curves)[0]}),comparison=jointCore(core,choice,source,stored,depth=>sourceDepth(ties,depth+coreShift(match,choice,depth)));
        comparisons.current.set(id,{parts,comparison});
        return comparison;
      }
      const state=porosityOf(id),choice=state?.settings.core,core=choice&&analysisSources.find(item=>item.id===choice.sourceId);
      if(!state?.drawn||!state.stored||!core)return undefined;
      const match=state.drawn.beds&&matches.find(item=>item.logId===state.drawn!.id),parts=[core.local,core.scientific,choice,state.drawn,state.stored,match],known=comparisons.current.get(id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.comparison;
      const comparison=compareCore(core,choice,state.drawn,state.stored,depth=>coreShift(match,choice,depth));
      comparisons.current.set(id,{parts,comparison});
      return comparison;
    }
    /** Results in the rows of their input. */
    function rowsOf(id:string):LogSource|undefined{
      const chart=findChart(charts,id)!,state=logModelOf(id),from=state&&('drawn' in state?state.drawn:state.source);
      if(!from||!state.stored)return undefined;
      const name=chartName(chart,t),chain=chainOf(charts,id),chainName=chain&&chartName(chain,t),parts=[from,state.stored,name,chainName,t],known=curves.current.get(chart.id);
      if(known?.parts.every((part,index)=>part===parts[index]))return known.log;
      const log:LogSource=state.kind==='shale'?shaleLog(chart.id,name,from,state.stored!,t):state.kind==='porosity'?porosityLog(chart.id,name,from,state.stored!,t):state.kind==='saturation'?saturationLog(chart.id,name,from,state.stored!,t):state.kind==='nmrPermeability'?nmrLog(chart.id,name,from,state.stored!,t):state.kind==='joint'?jointLog(chart.id,name,from,state.stored!,t):permeabilityLog(chart.id,name,from,state.stored!,t);
      if(chainName)log.chain=chainName;
      curves.current.set(chart.id,{parts,log});
      return log;
    }
    /** Results on the depths of the file, as tracks draw them. */
    function logOf(id:string){
      const rows=rowsOf(id),state=rows&&logModelOf(id),beds=state&&'drawn' in state?state.drawn?.beds:undefined,file=beds&&logs.find(item=>item.id===state!.stored!.input.source);
      if(!rows||!beds||!file)return rows;
      let steps=stepped.current.get(rows);
      if(!steps){
        steps=bedSteps(rows,beds,file);
        for(const curve of steps.logs.curves)curve.description+=' · '+t('by beds');
        stepped.current.set(rows,steps);
      }
      return steps;
    }
    const named=(id:string)=>chartName(findChart(charts,id)!,t);
    const circleOf=(id:string,model:string)=>{const way=model===id?[id]:findCircle(charts,model,id);return way&&[id,...way].map(named).join(' → ');};
    /** Readings of one curve by the beds of a division, together with those set by hand. */
    function readingsOf(layering:Layering,rows:LogSource,log:LogSource,position:number,match:DepthMatch|undefined):Pick<Supplied,'values'|'manual'|'unread'|'problem'>{
      const curve=log.logs.curves[position-1],column=findColumn(layering.readings,{logId:log.id,position});
      if(!column)return {problem:'This division has no readings of the curve.',unread:{logId:log.id,position,name:curve.name,unit:curve.unit,method:firstMethod(log.quantities[position])}};
      const key=layering.id+' '+column.id,parts=[rows,layering,match,curve.values],known=bedValues.current.get(key);
      if(known?.parts.every((part,index)=>part===parts[index]))return known;
      const series=seriesOf(column,[log],[],match),found=layering.beds.flatMap((bed,index)=>bed.skip?[]:[bedReading(layering,index,column,series)]);
      const read={parts,values:Float64Array.from(found,({value})=>value??NaN),manual:found.flatMap(({manual},index)=>manual?[index]:[])};
      bedValues.current.set(key,read);
      return read;
    }
    /** The source of an input with its values. */
    function supplied(id:string,file:LogSource,key:string,/** By readings of beds. */by?:{rows:LogSource;layering:Layering}):Supplied{
      const model=keyModel(key),position=Number(key.slice(key.lastIndexOf(':')+1)),gone={problem:'The chosen source is gone. Choose another one.'},match=matches.find(item=>item.logId===file.id);
      /** Values of a curve that stands on the depths of the file. */
      const from=(log:LogSource):Supplied=>{
        if(by){const {values,manual,unread,problem}=readingsOf(by.layering,by.rows,log,position,match);return {values,manual,unread,problem};}
        const {depthsM}=file.logs,places=matchedDepths(depthsM,tiesOf(match,{logId:log.id,position}));
        return {values:log.logs.curves[position-1].values,...places!==depthsM&&{places}};
      };
      if(model===undefined){const curve=inputCurves(file,file.logs.depthsM.length,curveKey).find(item=>item.key===key);return curve?{curve,...from(file)}:gone;}
      const chart=findChart(charts,model);
      if(!chart||baseSource(charts,chart.sourceId)!==file.id)return gone;
      if(circleOf(id,model))return {problem:'The choice closes a circle. Choose another source.'};
      const own=calculatorOf(model),state=own?undefined:logModelOf(model),beds=bedsOf(chart),log=own?calculatorLogOf(model):logOf(model),curve=log?.logs.curves[position-1];
      if(own&&!own.calculation.lines.some(({number})=>number===position))return {problem:'The line of the other calculation has no result.'};
      if(!log||!curve)return {problem:own?'The line of the other calculation has no result.':'The model has no result yet. Open its page and finish it.'};
      const found={curve:describeCurve(key,curve.name,curve.unit,log.quantities[position],log.name),outdated:outdatedOf(model)};
      if(!by||beds===undefined)return {...found,...from(log)};
      if(beds!==by.layering.id)return {...found,problem:'This source reads another division into beds.'};
      if(own)return {...found,values:own.calculation.lines.find(({number})=>number===position)!.values};
      // The model keeps the beds that it was calculated for.
      return state&&'drawn' in state&&sameBeds(state.drawn?.beds,by.rows.beds)?{...found,values:rowsOf(model)!.logs.curves[position-1].values}:{...found,problem:'This source has changed and is not calculated again yet.'};
    }
    function calculatorOf(id:string):CalculatorState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='calculator')return undefined;
      const settings=chart.calculator??emptyCalculator,source=logs.find(item=>item.id===chart.sourceId),known=calculations.current.get(id);
      const {source:read,problem}=inputOf(chart.sourceId,settings.beds),wanted=settings.beds??(readsBeds(settings.text)?settings.division:undefined),layering=wanted===undefined?undefined:layerings.find(item=>item.id===wanted&&item.logId===chart.sourceId);
      const by=settings.beds!==undefined&&layering&&read?.beds?{rows:read,layering}:undefined,rows=settings.beds===undefined?source:by?.rows;
      const sources=new Map(source&&rows?usedSources(settings).map(key=>[key,supplied(id,source,key,by)]):[]);
      const parts=[settings,source,rows,problem,layering?.boundaries,layering?.beds,layering?.readings.inset,...[...sources.values()].flatMap(({curve,values,outdated,problem,places,manual,unread})=>[curve?.name,curve?.unit,curve?.quantity,curve?.model,values,outdated,problem,places,manual,!!unread])];
      if(known?.parts.length===parts.length&&known.parts.every((part,index)=>part===parts[index]))return known.state;
      const division=settings.beds===undefined&&layering?{bounds:layering.beds.flatMap((bed,index)=>{const {top,base}=boundsOf(layering,index);return bed.skip?[]:[[top,base] as const];}),inset:layering.readings.inset}:undefined;
      const calculation=calculate(rows?.logs.depthsM??new Float64Array(),rows?settings:{...settings,inputs:[]},key=>sources.get(key)??{},division),state={source,rows,problem,settings,calculation,outdated:calculation.outdated};
      calculations.current.set(id,{parts,state});
      return state;
    }
    function calculatorLogOf(id:string):LogSource|undefined{
      const state=calculatorOf(id);
      if(!state?.source||!state.rows)return undefined;
      const name=named(id),parts=[state,name,t],known=curves.current.get(id);
      if(known?.parts.length===parts.length&&known.parts.every((part,index)=>part===parts[index]))return known.log;
      const own=calculatorLog(id,name,state.rows,state.settings,state.calculation,t),log=state.rows.beds?bedSteps(own,state.rows.beds,state.source):own;
      curves.current.set(id,{parts,log});
      return log;
    }
    const outdatedOf=(id:string)=>!!(logModelOf(id)??calculatorOf(id))?.outdated;
    function calculatorCurves(id:string):CalculatorCurves{
      const own=findChart(charts,id),file=logs.find(item=>item.id===own?.sourceId),circular=new Map<string,string>(),beds=own&&bedsOf(own);
      if(!file)return {options:[],circular};
      const size=file.logs.depthsM.length,options:InputCurve[]=inputCurves(file,size,curveKey);
      for(const chart of charts.items){
        // A model of another division has no value for a bed of this one.
        if(chart.id===id||!isModel(chart)||chart.sourceId!==file.id||beds!==undefined&&bedsOf(chart)!==undefined&&bedsOf(chart)!==beds)continue;
        const {calculator}=chart,circle=circleOf(id,chart.id);
        // Another calculation is described without being calculated.
        const added=calculator?formulaOf(calculator.text).lines.flatMap(({name})=>{
          const own=calculator.results.find(item=>item.name===name);
          return own?describeCurve(modelKey(chart.id,own.number),name,resultUnit(own.quantity,own.unit),own.quantity||undefined,named(chart.id)):[];
        }):[logOf(chart.id)].flatMap(log=>log?inputCurves(log,size,position=>modelKey(chart.id,position),log.name):[]);
        options.push(...added);
        if(circle)added.forEach(({key})=>circular.set(key,circle));
      }
      return {options,circular};
    }
    function linesFor(id:string,quantity:string,beds?:string):LineOption[]{
      const sourceId=findChart(charts,id)?.sourceId;
      return charts.items.flatMap(chart=>{
        const {calculator}=chart;
        if(!calculator||chart.sourceId!==sourceId||calculator.beds!==beds)return [];
        const names=new Set(formulaOf(calculator.text).lines.map(({name})=>name)),circle=circleOf(id,chart.id);
        return calculator.results.filter(item=>names.has(item.name)&&baseQuantity(item.quantity)===quantity).map(({name,number})=>({setting:modelKey(chart.id,number),label:name+' · '+named(chart.id),...circle&&{circle}}));
      });
    }
    const calculatedLogs=charts.items.flatMap(chart=>logOf(chart.id)??calculatorLogOf(chart.id)??[]);
    function marksOf(sourceId:string){
      const found=readModelSource(sourceId),state=found&&logModelOf(found.model);
      return !state?.source||!state.stored?[]:state.kind==='shale'?state.drawn?shaleMarks(state.drawn,state.stored):[]:state.kind==='saturation'?saturationMarks(found!.model,state.stored):state.kind==='nmrPermeability'?nmrMarks(state.stored):state.kind==='joint'?jointMarks(found!.model,state.source,state.stored):[];
    }
    function stateOf(id:string):ModelState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='leverett')return undefined;
      const data=dataOf(chart.sourceId),source=data?.source;
      const view=viewOf(views,{screen:chart.screen??'',panel:id});
      const chosen=subsets.filter(subset=>subset.sourceId===chart.sourceId&&view.subsets.includes(subset.id));
      const parts=[chart.model,source?.local,source?.scientific,data?.related?.table,data?.related&&activeRelation,results.get(id),...chosen.map(subset=>subset.filters)];
      const known=cache.current.get(id);
      if(known&&known.parts.length===parts.length&&known.parts.every((part,index)=>part===parts[index]))return known.state;
      const settings=chart.model??defaultSettings;
      const inputs=[settings.roles,...parts.slice(1,5),...chosen.map(subset=>subset.filters)];
      let kept=read.current.get(id);
      if(!kept||kept.parts.length!==inputs.length||kept.parts.some((part,index)=>part!==inputs[index])){
        const checked=checkedRows(source,chosen);
        kept={parts:inputs,checked,rows:data?readRows(data,settings,checked?.ids):noRows()};
        read.current.set(id,kept);
      }
      const {checked,rows}=kept,prepared=prepareModel(data,settings,checked?.ids,()=>rows);
      // A copy of a model, or a model that is as it was before, needs no new calculation.
      const {own,same}=resultFor(id,prepared.fingerprint);
      const stored=(same??own) as ModelResult|undefined,state={data,settings,prepared,checked,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      cache.current.set(id,{parts,state});
      return state;
    }
    function permeabilityOf(id:string):PermeabilityState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='permeability')return undefined;
      const source=analysisSources.find(item=>item.id===chart.sourceId),settings=chart.permeability??defaultPermeability,view=viewOf(views,{screen:chart.screen??'',panel:id});
      const chosen=subsets.filter(subset=>subset.sourceId===chart.sourceId&&view.subsets.includes(subset.id)),same=(before:unknown[]|undefined,now:unknown[])=>before?.length===now.length&&before.every((part,index)=>part===now[index]);
      const inputs=[settings.roles,source?.local,source?.scientific,...chosen.map(subset=>subset.filters)],parts=[settings,results,...inputs],known=cores.current.get(id);
      if(known&&same(known.parts,parts))return known.state;
      let kept=coreRows.current.get(id);
      if(!kept||!same(kept.parts,inputs)){
        const checked=checkedRows(source,chosen);
        kept={parts:inputs,checked,rows:source?readCore(source,settings,checked?.ids):noCoreRows()};
        coreRows.current.set(id,kept);
      }
      const prepared=preparePermeability(source,settings,kept.rows),found=resultFor(id,prepared.fingerprint),stored=(found.same??found.own) as PermeabilityStored|undefined;
      const state={source,settings,prepared,checked:kept.checked,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      cores.current.set(id,{parts,state});
      return state;
    }
    function relativeOf(id:string):RelativeState|undefined{
      const chart=findChart(charts,id);
      if(chart?.kind!=='relativePermeability')return undefined;
      const source=analysisSources.find(item=>item.id===chart.sourceId),settings=chart.relativePermeability??defaultRelative,view=viewOf(views,{screen:chart.screen??'',panel:id});
      const chosen=subsets.filter(subset=>subset.sourceId===chart.sourceId&&view.subsets.includes(subset.id)),same=(before:unknown[]|undefined,now:unknown[])=>before?.length===now.length&&before.every((part,index)=>part===now[index]);
      const inputs=[settings.roles,settings.ends,source?.local,source?.scientific,...chosen.map(subset=>subset.filters)],parts=[settings,results,...inputs],known=relatives.current.get(id);
      if(known&&same(known.parts,parts))return known.state;
      let kept=relativeRows.current.get(id);
      if(!kept||!same(kept.parts,inputs)){
        const checked=checkedRows(source,chosen);
        kept={parts:inputs,checked,rows:source?readRelative(source,settings,checked?.ids):noRelative()};
        relativeRows.current.set(id,kept);
      }
      const prepared=prepareRelative(source,settings,kept.rows),found=resultFor(id,prepared.fingerprint),stored=(found.same??found.own) as RelativeStored|undefined;
      const state={source,settings,prepared,checked:kept.checked,stored,outdated:!!stored&&stored.fingerprint!==prepared.fingerprint};
      relatives.current.set(id,{parts,state});
      return state;
    }
    const divisionOf=(log:LogSource)=>layerings.find(item=>item.id===log.beds?.layering);
    /** Conditions for an exported file. Beds stand in its rows. */
    const told=({beds,...input}:{beds?:BedRows})=>({...input,...beds&&{readings:'beds',beds:beds.rows.length}});
    const placeOf=(log:LogSource,at:number,position:number)=>{
      const bed=log.beds?.rows[at],manual=log.beds?.curves.find(curve=>curve.position===position)?.manual.includes(at);
      return {locator:bed?bed.top+'–'+bed.base+' m':log.logs.depthsM[at]+' m',...bed&&{context:t('Reading of the bed')+(manual?' · '+t('By hand'):'')}};
    };
    /** Results of the models that saturation was made from, beside its own, in the same rows. */
    function wholeTable(id:string,name:string,log:LogSource,stored:SaturationStored){
      const print=(source:LogSource|undefined)=>JSON.stringify(source?.beds?.rows.map(({id,top,base})=>[id,top,base])),rows=print(log);
      /** A result of another division has other rows. */
      const column=(model:string|undefined,position:number):ChainColumn=>{const state=model===undefined?undefined:logModelOf(model),from=state&&'drawn' in state?state.drawn:undefined;return from?.id===log.id&&print(from)===rows?rowsOf(model!)?.logs.curves[position]:undefined;};
      const curve=(setting:string)=>setting.startsWith('curve:')?Number(setting.slice('curve:'.length)):undefined,pores=inputModel(stored.input.porosity),ready=curve(stored.input.porosity),readyColumn=fileColumn(log,'porosity_fraction',ready),shaly=stored.result.equation==='simandoux';
      /** Values of a line as the result was made from them. */
      const behind=pores===undefined?undefined:porosityOf(pores),sameRows=behind?.drawn?.id===log.id&&print(behind.drawn)===rows?behind.stored?.input:undefined;
      const lineOf=(setting:string,start:number,given:readonly (number|null)[]|undefined):ChainColumn=>inputLine(setting)===undefined||!given?undefined:{values:placeValues(log,start,given)},poresLine=lineOf(stored.input.porosity,stored.input.start,stored.input.porosityValues);
      const chosen=shaly?stored.input.shale:pores===undefined?'none':porosityOf(pores)?.stored?.input.shale??'none',shale=inputModel(chosen);
      return chainTable(id,name,log,stored.input.start,stored.result.saturation.length,[fileColumn(log,'gamma_ray_gapi',shale===undefined?undefined:shaleOf(shale)?.stored?.input.curve),fileColumn(log,'resistivity_ohm_m',stored.input.resistivity),
        (shaly?lineOf(chosen,stored.input.start,stored.input.shaleVolume):lineOf(chosen,sameRows?.start??0,sameRows?.shaleVolume))??(shale===undefined?fileColumn(log,'shale_volume_fraction',curve(chosen)):column(shale,0)),poresLine?shaly?undefined:poresLine:ready?shaly?undefined:readyColumn:column(pores,0),poresLine?shaly?poresLine:undefined:ready?shaly?readyColumn:undefined:column(pores,1),rowsOf(id)?.logs.curves[0]],t);
    }
    function sourceOf(id:string):PanelSource|undefined{
      const found=readModelSource(id);
      if(!found)return tables.sourceOf(id);
      if(drawn.has(id))return drawn.get(id);
      const model=findChart(charts,found.model),state=stateOf(found.model),shale=shaleOf(found.model),porosity=porosityOf(found.model),saturation=saturationOf(found.model);
      let source:PanelSource|undefined;
      if(model&&shale){
        const {stored,drawn:log}=shale,name=chartName(model,t),made=stored&&log&&bedTable(shaleTable(model.id,name,log,stored,t),log,stored.input.start,{depth:1,results:[2]},divisionOf(log),rocks,t),table=made?.table;
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated:shale.outdated,lines:[],marks:made?.marks,describe:stored&&{model:'shale-volume',formulas:stored.result.version,relation:stored.result.relation,...told(stored.input),outdated:shale.outdated},
            // A calculated value leads to the reading it was made from.
            origins:row=>{
              if(!log||!stored)return [];
              const {name:field,unit,values}=log.logs.curves[stored.input.curve-1],at=stored.input.start+row;
              return [{source:log.fileName,...placeOf(log,at,stored.input.curve),field,value:Number.isNaN(values[at])?null:values[at],unit,id:table!.identity.rows[row],checksum:log.checksum||null}];
            }}};
      }
      if(model&&porosity){
        const {stored,drawn:log,settings,outdated}=porosity,name=chartName(model,t),comparison=found.part==='core'?coreOf(model.id):undefined;
        const made=!stored||!log?undefined:found.part==='core'?comparison&&coreTable(model.id,name,comparison,t,!!log.beds):bedTable(porosityTable(model.id,name,log,stored,t),log,stored.input.start,{depth:0,results:[5,6]},divisionOf(log),rocks,t),table=made?.table;
        const {shaleVolume:_,...input}=stored?.input??{};
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:made?.lines??[],describe:stored&&{model:'log-porosity',formulas:stored.result.version,method:stored.result.method,...told(input),outdated},
            origins:row=>{
              if(!log||!stored)return [];
              const pair=comparison?.pairs[row],at=pair?pair.row:stored.input.start+row,ref=table!.identity.rows[row];
              const base=pair&&analysisSources.find(item=>item.id===settings.core?.sourceId),local=base?.original??base?.local;
              const field=local?.identity.fields.findIndex(item=>item===settings.core!.field)??-1;
              return [...local&&field>=0?localOrigins(local,local.identity.rows.findIndex(item=>item===ref),[field]):[],...methodCurves[stored.result.method].map(curve=>{
                const {name:field,unit,values}=log.logs.curves[stored.input.curves[curve]!-1];
                return {source:log.fileName,...placeOf(log,at,stored.input.curves[curve]!),field,value:Number.isNaN(values[at])?null:values[at],unit,id:ref,checksum:log.checksum||null};
              })];
            }}};
      }
      if(model&&saturation){
        const {stored,drawn:log,outdated}=saturation,whole=found.part==='chain',name=chartName(whole?chainOf(charts,model.id)??model:model,t),made=stored&&log&&(whole?bedTable(wholeTable(model.id,name,log,stored),log,stored.input.start,{depth:0,results:chainResults},divisionOf(log),rocks,t):bedTable(saturationTable(model.id,name,log,stored,t),log,stored.input.start,{depth:0,results:[4],marks:[5]},divisionOf(log),rocks,t)),table=made?.table;
        const {shaleVolume:_,porosityValues:__,...input}=stored?.input??{};
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:made?.lines??[],describe:stored&&{model:'water-saturation',formulas:stored.result.version,equation:stored.result.equation,...told(input),outdated},
            origins:row=>{
              if(!log||!stored)return [];
              const {name:field,unit,values}=log.logs.curves[stored.input.resistivity-1],at=stored.input.start+row;
              return [{source:log.fileName,...placeOf(log,at,stored.input.resistivity),field,value:Number.isNaN(values[at])?null:values[at],unit,id:table!.identity.rows[row],checksum:log.checksum||null}];
            }}};
      }
      const formulas=calculatorOf(found.model);
      if(model&&formulas){
        const {source:file,rows:log,calculation,settings,outdated}=formulas,name=chartName(model,t),own=log&&calculation.lines.length?calculatorTable(model.id,name,log,settings,calculation,t):undefined;
        const table=own&&log?bedTable({table:own},log,0,{depth:0,results:calculation.lines.map(({number})=>number),marks:[handField,...settings.results.filter(({number})=>!calculation.lines.some(line=>line.number===number)).map(({number})=>number)],first:bedFields},divisionOf(log),rocks,t).table:undefined,division=layerings.find(item=>item.id===(settings.beds??settings.division));
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:[],describe:{model:'curve-calculator',formulas:settings.language,text:settings.text,inputs:calculation.inputs.map(({name,curve,unit})=>({name,curve:curve?.name,calculatedBy:curve?.model,unit:unit||curve?.unit})),results:calculation.lines.map(({name,quantity,unit})=>({name,quantity:quantity||undefined,unit:unit||undefined})),...division&&(settings.beds!==undefined||readsBeds(settings.text))&&{beds:layeringName(division,t),order:t(settings.beds!==undefined?orders.readings:orders.depths)},outdated},
            // A calculated value leads to the readings that it was made from.
            origins:row=>!log||!table||!file?[]:calculation.inputs.flatMap(({source:key,curve,values,manual,unit:wanted})=>{
              if(!curve)return [];
              const at=log.beds?row:Number(table.identity.ordinals[row])-1,model=keyModel(key),from=model===undefined?file:logOf(model)??calculatorLogOf(model),position=Number(key.slice(key.lastIndexOf(':')+1)),own=from?.logs.curves[position-1],bed=log.beds?.rows[at],value=own&&(bed?values?.[at]:own.values[at]);
              return own?[{source:model===undefined?file.fileName:from!.name,locator:bed?bed.top+'–'+bed.base+' m':String(log.logs.depthsM[at])+' m',...bed&&{context:t('Reading of the bed')+(manual?.includes(at)?' · '+t('By hand'):'')},field:own.name,value:value===undefined||Number.isNaN(value)?null:value,unit:bed&&wanted||own.unit,id:table.identity.rows[row],checksum:model===undefined?file.checksum||null:null}]:[];
            })}};
      }
      const flow=permeabilityLogOf(found.model);
      if(model&&flow){
        const {stored,source:log,outdated}=flow,name=chartName(model,t),table=stored&&log&&permeabilityLogTable(model.id,name,log,stored,t),{porosityValues:_,...input}=stored?.input??{};
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:[],describe:stored&&{model:'permeability-log',formulas:stored.result.version,equation:stored.result.equation,...input,outdated}}};
      }
      const resonance=nmrOf(found.model);
      if(model&&resonance){
        const {stored,source:log,outdated}=resonance,name=chartName(model,t),other=comparedModel(found.part),against=other===undefined?undefined:nmrOf(other),second=against?.source===log?against?.stored:undefined;
        const compared=other!==undefined&&stored&&log&&second?nmrComparison(model.id,other,name,[name,chartName(findChart(charts,other)!,t)],log,stored,second,t):found.part==='core'&&stored?.fit?nmrCoreTable(model.id,name,stored.fit,t):undefined,table=other!==undefined||found.part==='core'?compared?.table:stored&&log&&nmrTable(model.id,name,log,stored,t);
        const {pairs,...fit}=stored?.fit??{},base=found.part==='core'?analysisSources.find(item=>item.id===stored?.fit?.source):undefined,local=base?.original??base?.local,measured=local?.identity.fields.indexOf(stored!.fit!.field)??-1,taken=fromCore(resonance.settings);
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated:outdated||!!second&&against!.outdated,lines:compared?.lines??[],describe:stored&&{model:'nmr-permeability',formulas:stored.result.version,equation:stored.result.equation,basis:stored.result.basis,...stored.input,...!outdated&&taken&&{coefficientFrom:{core:taken.core,samples:taken.pairs}},...pairs&&{fit:{...fit,pairs:pairs.length}},outdated,
              ...second&&{against:{equation:second.result.equation,basis:second.result.basis,...second.input,outdated:against!.outdated}}},
            origins:row=>!log||!stored?[]:found.part==='core'?[...local&&measured>=0?localOrigins(local,local.identity.rows.indexOf(table!.identity.rows[row]),[measured]):[],...pairs?.slice(row,row+1).map(({ref,logDepth,calculated,count})=>(
              {source:log.fileName,locator:[-1,1].map(side=>Number((logDepth+side*stored.fit!.window/2).toFixed(4))).join('–')+' m',context:t('Mean by logarithm')+' · '+t('depth samples')+': '+count,field:t('Permeability, calculated'),value:calculated/9.869233e-16,unit:'mD',id:ref,checksum:log.checksum||null}))??[]]:[...new Set([...stored.input.positions,...second?.input.positions??[]])].map(position=>{
              const {name:field,unit,values}=log.logs.curves[position-1],at=Number(table!.identity.ordinals[row])-1;
              return {source:log.fileName,locator:String(log.logs.depthsM[at])+' m',field,value:Number.isNaN(values[at])?null:values[at],unit,id:table!.identity.rows[row],checksum:log.checksum||null};
            })}};
      }
      const joint=jointOf(found.model);
      if(model&&joint){
        const {stored,source:log,outdated}=joint,name=chartName(model,t),comparison=found.part==='core'?coreOf(model.id):undefined,made=comparison&&jointCoreTable(model.id,name,comparison,t),table=found.part==='core'?made?.table:stored&&log&&jointTable(model.id,name,log,stored,t),choice=joint.settings.core;
        const base=made&&analysisSources.find(item=>item.id===choice?.sourceId),measured=base?.original??base?.local,coreField=measured?.identity.fields.findIndex(item=>item===choice!.field)??-1;
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:made?.lines??[],describe:stored&&{model:'joint-log-model',formulas:stored.result.version,...stored.input,outdated},
            origins:row=>!log||!stored?[]:[...measured&&coreField>=0?localOrigins(measured,measured.identity.rows.findIndex(item=>item===table!.identity.rows[row]),[coreField]):[],...[...Object.values(stored.input.curves),...stored.input.resistivity?[stored.input.resistivity.position]:[]].map(position=>{
              const {name:field,unit,values}=log.logs.curves[position-1],at=comparison?comparison.pairs[row].row:stored.input.start+row;
              return {source:log.fileName,locator:String(log.logs.depthsM[at])+' m',field,value:Number.isNaN(values[at])?null:values[at],unit,id:table!.identity.rows[row],checksum:log.checksum||null};
            })]}};
      }
      if(model&&state){
        const {stored,data,settings}=state,name=chartName(model,t);
        const made=stored&&modelTable(model.id,name,found.part as ModelPart,stored,t),table=made?.table,base=data?.source.local;
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated:state.outdated,lines:made?.lines??[],
            describe:stored&&{model:'leverett',formulas:stored.result.version,conditions:settings,forms:stored.result.forms.map(({form,parameters,flags})=>({form,parameters,flags})),outdated:state.outdated},
            // Calculated values lead to the measurements they were made from.
            ...base&&{origins:row=>{
              const at=base.identity.rows.indexOf(table!.identity.rows[row]),original=data.source.original??base;
              const columns=['pressure','saturation','porosity','permeability'].map(role=>base.identity.fields.indexOf(settings.roles[role as keyof LeverettSettings['roles']])).filter(column=>column>=0);
              return localOrigins(original,at,columns);
            }}}};
      }
      const core=permeabilityOf(found.model);
      if(model&&core){
        const {stored,outdated,settings}=core,name=chartName(model,t),made=stored&&permeabilityTable(model.id,name,stored,t),table=made?.table,base=core.source?.local;
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:made?.lines??[],marks:made?.marks,
            describe:stored&&{model:'core-permeability',formulas:stored.result.version,equation:settings.equation,permeabilityKind:stored.result.permeabilityKind??undefined,condition:settings.condition||undefined,classes:stored.result.classes.map(({line:_,...item})=>item),outdated},
            ...base&&{origins:row=>localOrigins(core.source!.original??base,base.identity.rows.indexOf(table!.identity.rows[row]),(['porosity','permeability'] as const).map(role=>base.identity.fields.indexOf(settings.roles[role])).filter(column=>column>=0))}}};
      }
      const relative=relativeOf(found.model);
      if(model&&relative){
        const {stored,outdated,settings}=relative,name=chartName(model,t),made=stored&&relativeTable(model.id,name,found.part,stored,t),table=made?.table,base=relative.source?.local,points=/^(points|compare|common)/.test(found.part);
        source={id,name,table:table?.table??null,decimal:'.',rowIds:table?.identity.rows??[],local:table,
          model:{id:model.id,outdated,lines:made?.lines??[],
            describe:stored&&{model:'relative-permeability',formulas:stored.result.version,equation:stored.result.equation,phases:stored.pair,dividedBy:stored.reference||undefined,fit:stored.weights,curves:stored.result.curves.map(({line:_,...curve})=>curve),...stored.result.common&&{common:stored.result.common.map(group=>({...group,line:undefined}))},outdated},
            ...base&&points&&{origins:row=>localOrigins(relative.source!.original??base,base.identity.rows.indexOf(table!.identity.rows[row]),(['saturation','kr1','kr2'] as const).map(role=>base.identity.fields.findIndex(item=>item===settings.roles[role])).filter(column=>column>=0))}}};
      }
      drawn.set(id,source);
      return source;
    }
    return {sources:analysisSources,dataOf,stateOf,permeabilityOf,relativeOf,sourceOf,logs,shaleOf,porosityOf,saturationOf,permeabilityLogOf,nmrOf,jointOf,logModelOf,calculatorOf,calculatorCurves,linesFor,outdatedOf,supplyFor,coreOf,calculatedLogs,marksOf,hasResult:id=>{const chain=findChart(charts,id)?.chain;return !!(chain?saturationOf(chain.saturation)?.stored:results.has(id)||calculatorOf(id)?.calculation.lines.some(({count})=>count)||(logModelOf(id)??permeabilityOf(id)??relativeOf(id)??stateOf(id))?.stored);}};
  },[logs,charts,subsets,views,results,layerings,matches,rocks,analysisSources,activeRelation,tables.sourceOf,t]);
}
