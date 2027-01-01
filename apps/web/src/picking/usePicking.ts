import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {addBoundary,mergeBoundary,moveBoundary,noLayers,removeBoundary,snapDepth} from '../../../../src/geolab/log_picking.ts';
import type {Bed,Layers} from '../../../../src/geolab/log_picking.ts';
import {fillMessage,useLanguage} from '../i18n';
import type {LogSource} from '../logs/logSource';
import {limitInterval} from '../logs/trackModel';
import type {Interval,Track} from '../logs/trackModel';
import {useKept} from '../visualization/useKept';
import type {KeptSettings} from '../workspace/chartSettings';
import {useSession} from '../workspace/dataSession';
import {bedRange,depthStep,newPlace} from './layering';

export type PickingMode='view'|'boundaries';
export type Snap={/** Position of the curve in the file. Zero turns snapping off. */position:number;reach:number};
export type PlaceBoundary=(pointer:number,free:boolean)=>number|null;
const gammaRay='gamma_ray_gapi';

/** Tools of one panel with tracks. Results belong to the log file, so other panels show them too. */
export function usePicking({kept,source,tracks,shown,show,interval,full,setInterval,cursor}:{
  kept:KeptSettings;source:LogSource;tracks:readonly Track[];/** Chosen layering. Empty when none is shown. */shown:string|undefined;show:(id:string)=>void;
  interval:Interval;full:Interval;setInterval:(interval:Interval)=>void;cursor:number|null;
}){
  const {t,language}=useLanguage();
  const {interpretation,addLayering,changeLayers,undoLayers,redoLayers,layerSteps}=useSession();
  const [mode,setMode]=useState<PickingMode>('view'),[message,setMessage]=useState('');
  const [boundary,setBoundary]=useState<string|null>(null),[chosen,setChosen]=useState<readonly string[]>([]);
  const own=useMemo(()=>interpretation.layerings.filter(item=>item.logId===source.id),[interpretation.layerings,source.id]);
  const layering=shown===''?undefined:own.find(item=>item.id===shown)??own[0],layers:Layers=layering??noLayers;
  const curves=useMemo(()=>source.logs.curves.filter(curve=>curve.values.length===source.logs.depthsM.length),[source]);
  const [snap,setSnap]=useKept<Snap>(kept,'snap',()=>({position:curves.find(curve=>source.quantities[curve.position]===gammaRay)?.position??0,reach:1}));
  const step=useMemo(()=>depthStep(source.logs.depthsM),[source]);
  const curve=curves.find(item=>item.position===snap.position);
  // A logarithmic track compares ratios, as the eye does.
  const logarithmic=!!curve&&(tracks.flatMap(track=>track.curves).find(view=>view.logId===source.id&&view.position===curve.position)?.scale.log??source.quantities[curve.position]==='resistivity_ohm_m');
  const snapTo=useCallback((depth:number)=>curve?snapDepth(source.logs.depthsM,curve.values,depth,snap.reach,logarithmic):depth,[source,curve,snap.reach,logarithmic]);

  const at=useRef({layering,layers,interval,cursor});
  at.current={layering,layers,interval,cursor};
  // An object that is gone cannot stay selected.
  useEffect(()=>{
    if(boundary&&!layers.boundaries.some(item=>item.id===boundary))setBoundary(null);
    setChosen(previous=>{const left=previous.filter(id=>layers.beds.some(bed=>bed.id===id));return left.length===previous.length?previous:left;});
  },[layers,boundary]);

  const change=useCallback((edit:(layers:Layers)=>Layers)=>{
    const {layering}=at.current;
    // The first action makes the object.
    let id=layering?.id;
    if(!id){id=addLayering(source.id);show(id);}
    setMessage('');
    changeLayers(id,before=>{
      const after=edit(before),lost=before.beds.filter(bed=>(bed.name||bed.note)&&!after.beds.some(item=>item.id===bed.id));
      if(lost.length)setMessage(fillMessage(t('Removed with its name and note: {name}. Undo brings it back.'),{name:lost.map(bed=>bed.name||bed.note).join(', ')}));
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
  const enter=useCallback((next:PickingMode)=>{setMode(next);setMessage('');if(next==='view')setBoundary(null);},[]);

  /** Keys of the tracks. True when the key belongs to the tool. */
  function onKey(event:KeyboardEvent){
    if(event.key==='Escape'){
      if(chosen.length)clearChosen();
      else if(boundary)setBoundary(null);
      else if(mode!=='view')enter('view');
      else return false;
      return true;
    }
    if(mode==='view'||event.ctrlKey||event.metaKey)return false;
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
    if(event.code==='KeyY'||event.shiftKey?redo():undo())event.preventDefault();
  }
  const depthText=useCallback((depth:number)=>depth.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:3}),[language]);
  const steps=layering&&layerSteps(layering.id),canUndo=!!steps?.past.length,canRedo=!!steps?.future.length;
  const tools=useMemo(()=>({mode,enter,own,layering,layers,rocks:interpretation.rocks,curves,snap,setSnap,snapTo,step,place,boundary,setBoundary,chosen,choose,clearChosen,add,move,merge,remove,edit,undo,redo,canUndo,canRedo,
    message,depthText,reveal}),[mode,enter,own,layering,layers,interpretation.rocks,curves,snap,setSnap,snapTo,step,place,boundary,chosen,choose,clearChosen,add,move,merge,remove,edit,undo,redo,canUndo,canRedo,message,depthText,reveal]);
  return {tools,onKey,onPanelKey};
}
export type PickingTools=ReturnType<typeof usePicking>['tools'];
