import {baseQuantity} from '../../../../src/geolab/units/dictionary.ts';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {addBoundary,mergeBoundary,moveBoundary,noLayers,removeBoundary,snapDepth} from '../../../../src/geolab/log_picking.ts';
import type {Bed,Layers,ReadingMethod} from '../../../../src/geolab/log_picking.ts';
import {fillMessage,useLanguage} from '../i18n';
import type {LogSource} from '../logs/logSource';
import {applyRule,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {displayRule,inverseRule,limitInterval,trackPosition} from '../logs/trackModel';
import type {DrawnTrack,Interval} from '../logs/trackModel';
import type {AnalysisSource} from '../subsets';
import {useKept} from '../visualization/useKept';
import type {KeptSettings} from '../workspace/chartSettings';
import {useSession} from '../workspace/dataSession';
import {bedRange,depthStep,newPlace} from './layering';
import type {CoreLink} from '../logs/coreOverlay';
import {matchWithin} from './matching';
import {useMatching} from './useMatching';
import {useStratigraphy} from './useStratigraphy';
import {addColumns,allReadings,boundsOf,changeMethod,dropManual,isCore,noReadings,putManual,removeColumn,seriesOf,valueAt} from './readings';
import type {Division,NewColumn,ReadingColumn,Readings} from './readings';

export type PickingMode='view'|'boundaries'|'readings'|'matching'|'stratigraphy';
const nothing:Division={...noLayers,readings:noReadings};
export type Snap={/** Position of the curve in the file. Zero turns snapping off. */position:number;reach:number};
export type PlaceBoundary=(pointer:number,free:boolean)=>number|null;
const gammaRay='gamma_ray_gapi';

/** Tools of one panel with tracks. Results belong to the log file, so other panels show them too. */
export function usePicking({kept,source,sources,cores,link,tracks,shown,show,interval,full,setInterval,cursor}:{
  kept:KeptSettings;source:LogSource;/** Files and calculated curves that tracks can show. */sources:readonly LogSource[];cores:readonly AnalysisSource[];/** Core on these tracks. */link:CoreLink|undefined;tracks:readonly DrawnTrack[];/** Chosen layering. Empty when none is shown. */shown:string|undefined;show:(id:string)=>void;
  interval:Interval;full:Interval;setInterval:(interval:Interval)=>void;cursor:number|null;
}){
  const {t,language}=useLanguage();
  const {interpretation,addLayering,changeLayers,undoLayers,redoLayers,layerSteps}=useSession();
  const [mode,setMode]=useState<PickingMode>('view'),[message,setMessage]=useState('');
  const [boundary,setBoundary]=useState<string|null>(null),[chosen,setChosen]=useState<readonly string[]>([]);
  const own=useMemo(()=>interpretation.layerings.filter(item=>item.logId===source.id),[interpretation.layerings,source.id]);
  const layering=shown===''?undefined:own.find(item=>item.id===shown)??own[0],layers:Division=layering??nothing;
  const curves=useMemo(()=>source.logs.curves.filter(curve=>curve.values.length===source.logs.depthsM.length),[source]);
  const [snap,setSnap]=useKept<Snap>(kept,'snap',()=>({position:curves.find(curve=>baseQuantity(source.quantities[curve.position])===gammaRay)?.position??0,reach:1}));
  const step=useMemo(()=>depthStep(source.logs.depthsM),[source]);
  const curve=curves.find(item=>item.position===snap.position);
  // A logarithmic track compares ratios, as the eye does.
  const logarithmic=!!curve&&(tracks.flatMap(track=>track.curves).find(view=>view.logId===source.id&&view.position===curve.position)?.scale.log??baseQuantity(source.quantities[curve.position])==='resistivity_ohm_m');
  const snapTo=useCallback((depth:number)=>curve?snapDepth(source.logs.depthsM,curve.values,depth,snap.reach,logarithmic):depth,[source,curve,snap.reach,logarithmic]);

  const match=interpretation.matches.find(item=>item.logId===source.id);
  const {readings}=layers,series=useMemo(()=>new Map(readings.columns.map(column=>[column.id,seriesOf(column,sources,cores,match)])),[readings.columns,sources,cores,match]);
  const [readingsShown,setReadingsShown]=useKept(kept,'readingLines',()=>true);
  const results=useMemo(()=>allReadings(layers,series),[layers,series]);
  const [reading,setReading]=useState<{column:number;bed:string}|null>(null);

  const at=useRef({layering,layers,interval,cursor,series});
  at.current={layering,layers,interval,cursor,series};
  // An object that is gone cannot stay selected.
  useEffect(()=>{
    if(boundary&&!layers.boundaries.some(item=>item.id===boundary))setBoundary(null);
    setChosen(previous=>{const left=previous.filter(id=>layers.beds.some(bed=>bed.id===id));return left.length===previous.length?previous:left;});
    setReading(previous=>previous&&layers.beds.some(bed=>bed.id===previous.bed)&&layers.readings.columns.some(column=>column.id===previous.column)?previous:null);
  },[layers,boundary]);

  const change=useCallback((edit:(layers:Division)=>Layers&{readings?:Readings})=>{
    const {layering}=at.current;
    // The first action makes the object.
    let id=layering?.id;
    if(!id){id=addLayering(source.id);show(id);}
    setMessage('');
    changeLayers(id,before=>{
      const after=edit(before),lost=before.beds.filter(bed=>(bed.name||bed.note||before.readings.manual.some(item=>item.bed===bed.id))&&!after.beds.some(item=>item.id===bed.id));
      if(lost.length){
        const names=lost.map(bed=>bed.name||bed.note).filter(Boolean).join(', ');
        setMessage(names?fillMessage(t('Removed with its name and note: {name}. Undo brings it back.'),{name:names}):t('Readings taken by hand left with the bed. Undo brings them back.'));
      }
      return after;
    });
  },[addLayering,changeLayers,show,source.id,t]);
  const place=useCallback<PlaceBoundary>((pointer,free)=>newPlace(at.current.layers,pointer,free?depth=>depth:snapTo,step),[snapTo,step]);
  const add=useCallback((pointer:number,free=false)=>{
    const depth=place(pointer,free);
    if(depth===null){setMessage(t('Another boundary is closer than one depth step.'));return false;}
    const id='boundary-'+crypto.randomUUID();
    change(layers=>addBoundary(layers,depth,id,'bed-'+crypto.randomUUID()));
    setBoundary(id);
    return true;
  },[change,place,t]);
  const move=useCallback((id:string,depth:number)=>{
    const {boundaries}=at.current.layers,index=boundaries.findIndex(item=>item.id===id);
    if(index<0||boundaries[index].depth===depth)return true;
    if(!Number.isFinite(depth)||depth-(boundaries[index-1]?.depth??-Infinity)<=0||(boundaries[index+1]?.depth??Infinity)-depth<=0)return false;
    change(layers=>moveBoundary(layers,id,depth));
    return true;
  },[change]);
  const merge=useCallback((id:string,neighbour:string)=>{change(layers=>mergeBoundary(layers,id,neighbour));setBoundary(null);},[change]);
  const remove=useCallback((id:string)=>{change(layers=>removeBoundary(layers,id));setBoundary(null);},[change]);
  const edit=useCallback((ids:readonly string[],patch:Partial<Omit<Bed,'id'>>)=>change(layers=>({...layers,beds:layers.beds.map(bed=>ids.includes(bed.id)?{...bed,...patch}:bed)})),[change]);
  const changeReadings=useCallback((edit:(readings:Readings)=>Readings)=>change(layers=>({...layers,readings:edit(layers.readings)})),[change]);
  const readCurves=useCallback((added:readonly NewColumn[])=>{setReadingsShown(true);changeReadings(readings=>addColumns(readings,added));},[changeReadings,setReadingsShown]);
  const dropColumn=useCallback((id:number)=>{
    const {readings}=at.current.layers,name=readings.columns.find(column=>column.id===id)?.name??'',count=readings.manual.filter(item=>item.column===id).length;
    changeReadings(readings=>removeColumn(readings,id));
    if(count)setMessage(fillMessage(t('Readings of {name} are removed, set by hand: {count}. Undo brings them back.'),{name,count}));
  },[changeReadings,t]);
  const setMethod=useCallback((id:number,method:ReadingMethod)=>changeReadings(readings=>changeMethod(readings,id,method)),[changeReadings]);
  const setInset=useCallback((inset:number)=>changeReadings(readings=>readings.inset===inset?readings:{...readings,inset}),[changeReadings]);
  /** The value stays until the person changes it, whatever happens to the curve. */
  const readByHand=useCallback((column:number,bed:string,value:number)=>{
    const {layers}=at.current,index=layers.beds.findIndex(item=>item.id===bed);
    if(index<0||!Number.isFinite(value))return false;
    const bounds=boundsOf(layers,index),match=matchWithin(at.current.series.get(column)?.ties??[],bounds.top,bounds.base);
    changeReadings(readings=>putManual(readings,{column,bed,value,...bounds,...match.length>0&&{match}}));
    return true;
  },[changeReadings]);
  const readBySamples=useCallback((column:number,bed:string)=>changeReadings(readings=>dropManual(readings,column,bed)),[changeReadings]);
  /** First place of a curve on the tracks, with the way from the file to the scale. */
  const placeOf=useCallback((column:ReadingColumn)=>{
    if(isCore(column))return undefined;
    const view=tracks.flatMap(track=>track.curves).find(item=>item.logId===column.logId&&item.position===column.position),from=sources.find(item=>item.id===column.logId);
    return view&&from&&{scale:view.scale,unit:unitLabel(view.unit||column.unit),rule:displayRule(from,view.position,view.unit)};
  },[tracks,sources]);
  const undo=useCallback(()=>{setMessage('');return !!at.current.layering&&undoLayers(at.current.layering.id);},[undoLayers]);
  const redo=useCallback(()=>{setMessage('');return !!at.current.layering&&redoLayers(at.current.layering.id);},[redoLayers]);
  /** A plain click takes one bed, unless it is already among the chosen ones. */
  const choose=useCallback((id:string,how:'one'|'range'|'toggle')=>setChosen(previous=>how==='range'&&previous.length?bedRange(at.current.layers,previous[0],id)
    :how==='toggle'?previous.includes(id)?previous.filter(item=>item!==id):[...previous,id]:previous.includes(id)?previous:[id]),[]);
  const clearChosen=useCallback(()=>setChosen([]),[]);
  /** Brings depths into the view and leaves the scale as it is where they fit. */
  const reveal=useCallback((from:number,to:number)=>{
    const {interval}=at.current,length=interval.to-interval.from;
    if(from>=interval.from&&to<=interval.to)return;
    const wanted=Math.max(length,(to-from)*1.4),middle=(from+to)/2;
    setInterval(limitInterval({from:middle-wanted/2,to:middle+wanted/2},full));
  },[full,setInterval]);
  const enter=useCallback((next:PickingMode)=>{setMode(next);setMessage('');if(next!=='boundaries')setBoundary(null);if(next!=='readings')setReading(null);},[]);

  const {tools:matching,onKey:onMatchKey}=useMatching({source,sources,match,link,cores,active:mode==='matching',interval,full,cursor,reveal,say:setMessage});
  const {tools:stratigraphy,onKey:onStrataKey}=useStratigraphy({source,layers,snapTo,step,interval,full,cursor,reveal,say:setMessage});

  /** Keys of the tracks. True when the key belongs to the tool. */
  function onKey(event:KeyboardEvent){
    if(mode==='matching'&&!event.ctrlKey&&!event.metaKey&&!chosen.length&&onMatchKey(event))return true;
    if(mode==='stratigraphy'&&!event.ctrlKey&&!event.metaKey&&!chosen.length&&onStrataKey(event))return true;
    if(event.key==='Escape'){
      if(chosen.length)clearChosen();
      else if(boundary)setBoundary(null);
      else if(reading)setReading(null);
      else if(mode!=='view')enter('view');
      else return false;
      return true;
    }
    if(mode==='view'||mode==='matching'||mode==='stratigraphy'||event.ctrlKey||event.metaKey)return false;
    if(mode==='readings'&&!readingsShown)return false;
    if(mode==='readings'){
      const column=reading&&readings.columns.find(item=>item.id===reading.column),found=column&&results.get(column.id)?.get(reading!.bed);
      if(!column||!found)return false;
      if(event.key==='Delete'||event.key==='Backspace'){if(found.manual)readBySamples(column.id,reading!.bed);return true;}
      const place=placeOf(column);
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight'||!place||found.value===null)return false;
      // A step is a pixel of a usual track.
      const now=trackPosition(place.scale)(applyRule(found.value,place.rule)),by=(event.key==='ArrowRight'?1:-1)*(event.shiftKey?10:1)/200;
      readByHand(column.id,reading!.bed,Number(applyRule(valueAt(place.scale,(Number.isNaN(now)?0:now)+by,200),inverseRule(place.rule)).toPrecision(10)));
      return true;
    }
    if(event.key==='Enter'){add(cursor??(interval.from+interval.to)/2,event.altKey);return true;}
    const selected=layers.boundaries.find(item=>item.id===boundary);
    if(!selected)return false;
    if(event.key==='Delete'||event.key==='Backspace'){remove(selected.id);return true;}
    if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return false;
    const depth=Number((selected.depth+(event.key==='ArrowDown'?step:-step)*(event.shiftKey?10:1)).toFixed(4));
    if(depth<full.from||depth>full.to||!move(selected.id,depth))setMessage(t('The boundary cannot pass its neighbour.'));
    else reveal(depth,depth);
    return true;
  }
  /** Undo works anywhere in the panel, except in a field that has its own. */
  function onPanelKey(event:KeyboardEvent){
    if(!(event.ctrlKey||event.metaKey)||event.altKey||event.code!=='KeyZ'&&event.code!=='KeyY'||event.target instanceof HTMLInputElement&&event.target.type!=='checkbox'||event.target instanceof HTMLTextAreaElement)return;
    const {undo:back,redo:forward}=mode==='matching'?matching:mode==='stratigraphy'?stratigraphy:{undo,redo};
    if(event.code==='KeyY'||event.shiftKey?forward():back())event.preventDefault();
  }
  const depthText=useCallback((depth:number)=>depth.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:3}),[language]);
  const steps=layering&&layerSteps(layering.id),canUndo=!!steps?.past.length,canRedo=!!steps?.future.length;
  const tools=useMemo(()=>({matching,stratigraphy,mode,enter,own,layering,layers,rocks:interpretation.rocks,curves,snap,setSnap,snapTo,step,place,boundary,setBoundary,chosen,choose,clearChosen,add,move,merge,remove,edit,undo,redo,canUndo,canRedo,
    message,depthText,reveal,readings,readingsShown,setReadingsShown,series,results,reading,setReading,readCurves,dropColumn,setMethod,setInset,readByHand,readBySamples}),[matching,stratigraphy,mode,enter,own,layering,layers,interpretation.rocks,curves,snap,setSnap,snapTo,step,place,boundary,chosen,choose,clearChosen,add,move,merge,remove,edit,undo,redo,canUndo,canRedo,message,depthText,reveal,readings,readingsShown,setReadingsShown,series,results,reading,readCurves,dropColumn,setMethod,setInset,readByHand,readBySamples]);
  return {tools,onKey,onPanelKey};
}
export type PickingTools=ReturnType<typeof usePicking>['tools'];
