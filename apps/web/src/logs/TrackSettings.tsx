import {useContext,useState} from 'react';
import {Button} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {displayUnits,readOwnUnit,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {WorkspaceUnitsContext} from '../workspace/unitSystem';
import {useUnits} from '../dictionary/quantities';
import {curveSystemUnit,curveView,defaultScale,drawnCore,drawnCurve,keptCoreScale,keptScale,imageTrack,inMilliseconds,maxTracks,spectrumTrack,timeScale,trackColors,validScale} from './trackModel';
import type {CurveView,Track,TrackScale} from './trackModel';
import {curveHeights,defaultColorScale} from './spectrumModel';
import type {SpectrumView} from './spectrumModel';
import type {LogSource} from './logSource';
import ImageSettings from './ImageSettings';
import type {CoreField,CoreView} from './coreOverlay';

/** With `color` the two numbers are the ends of a color ramp. */
function ScaleFields({name,scale,change,color}:{name:string;color?:boolean;scale:TrackScale;change:(scale:TrackScale)=>void}){
  const t=useTranslation();
  const [draft,setDraft]=useState({from:scale,left:String(scale.left),right:String(scale.right),log:scale.log});
  if((['left','right','log'] as const).some(key=>draft.from[key]!==scale[key]))setDraft({from:scale,left:String(scale.left),right:String(scale.right),log:scale.log});
  const read=(value:typeof draft):TrackScale=>({left:value.left.trim()?Number(value.left):NaN,right:value.right.trim()?Number(value.right):NaN,log:value.log});
  const valid=(value:TrackScale)=>validScale(value)&&(!color||value.left<value.right);
  function update(next:typeof draft){
    const result=read(next);
    if(valid(result)){change(result);setDraft({...next,from:result});}
    else setDraft(next);
  }
  const invalid=!valid(read(draft));
  return <div className="track-scale">
    <label>{t(color?'From':'Left')}<input inputMode="decimal" aria-label={t(color?'Lowest color':'Left edge')+': '+name} value={draft.left} aria-invalid={invalid} onChange={event=>update({...draft,left:event.target.value})}/></label>
    <label>{t(color?'To':'Right')}<input inputMode="decimal" aria-label={t(color?'Highest color':'Right edge')+': '+name} value={draft.right} aria-invalid={invalid} onChange={event=>update({...draft,right:event.target.value})}/></label>
    {!color&&<label className="check"><input type="checkbox" aria-label={t('Logarithmic scale')+': '+name} checked={draft.log} onChange={event=>update({...draft,log:event.target.checked})}/>{t('Log')}</label>}
    {invalid&&<p role="alert">{color?t('The second number is larger than the first.'):t(draft.log?'A logarithmic scale needs two different positive numbers.':'Enter two different numbers.')}</p>}
  </div>;
}

const colorTrackScale=({scale:{low,high}}:SpectrumView):TrackScale=>({left:low,right:high,log:false});

/** Amplitude drawn at the full height of a curve. */
function HeightField({name,value,change}:{name:string;value:number;change:(value:number)=>void}){
  const t=useTranslation();
  const [draft,setDraft]=useState({value,text:String(value)});
  if(draft.value!==value)setDraft({value,text:String(value)});
  const read=(text:string)=>text.trim()?Number(text.replace(',','.')):NaN,valid=(number:number)=>Number.isFinite(number)&&number>0,invalid=!valid(read(draft.text));
  return <div className="track-scale"><label>{t('Amplitude at this height')}<input inputMode="decimal" aria-label={t('Amplitude at this height')+': '+name} value={draft.text} aria-invalid={invalid}
    onChange={event=>{const next=read(event.target.value);if(valid(next)){change(next);setDraft({value:next,text:event.target.value});}else setDraft({...draft,text:event.target.value});}}/></label>
    {invalid&&<p role="alert">{t('Enter a number above zero.')}</p>}</div>;
}

const bySystem='system';
/** The customary units of a track and own ones. */
const trackUnits=(quantity:string,units:readonly {code:string;label:string}[])=>{const usual=displayUnits(quantity);return [...usual.flatMap(unit=>units.find(({code})=>code===unit)??[]),...units.filter(({code})=>readOwnUnit(code))];};

/** Contents of the tracks. It holds no state of its own, so it can be placed next to any chart. */
export default function TrackSettings({tracks,setTracks,sources,ownId,coreFields,addCore}:{
  tracks:Track[];setTracks:(update:(tracks:Track[])=>Track[])=>void;sources:readonly LogSource[];ownId:string;
  coreFields:readonly CoreField[];addCore:(field:CoreField,color:string)=>CoreView;
}){
  const t=useTranslation(),system=useContext(WorkspaceUnitsContext),unitsOf=useUnits();
  const change=(id:string,update:(track:Track)=>Track)=>setTracks(previous=>previous.map(track=>track.id===id?update(track):track));
  const changeCurve=(track:string,curve:CurveView)=>change(track,item=>({...item,curves:item.curves.map(old=>old.id===curve.id?curve:old)}));
  return <div className="track-settings">
    {tracks.map((track,index)=>{
      const title=t('Track')+' '+(index+1),color=trackColors[(track.curves.length+track.core.length+Number(!!track.spectrum))%trackColors.length];
      const view=track.spectrum,owner=view&&sources.find(source=>source.id===view.logId),spectrum=owner?.spectra.find(item=>item.id===view?.spectrumId);
      const picture=track.image,shown=picture&&sources.find(source=>source.id===picture.logId)?.images.find(item=>item.id===picture.imageId);
      if(view&&!spectrum||picture&&!shown)return null;
      const scale=spectrum&&timeScale(spectrum),changeSpectrum=(next:Partial<SpectrumView>)=>change(track.id,item=>({...item,spectrum:{...view!,...next}}));
      const addable=(source:LogSource)=>view?scale?source.logs.curves.filter(inMilliseconds):[]:source.logs.curves.filter(/** A model keeps a place for what it has not calculated. */({origin,values})=>origin!=='derived'||values.some(value=>!Number.isNaN(value)));
      return <fieldset key={track.id}><legend>{title}</legend>
        {picture&&shown&&<ImageSettings image={shown} view={picture} change={image=>change(track.id,item=>({...item,image}))}/>}
        {view&&owner&&spectrum&&<div className="track-item">
          <div className="track-item-heading"><strong>{t('Spectrum')}: {spectrum.name}</strong></div>
          <label>{t('Display')}<select aria-label={t('Display')+': '+spectrum.name} value={view.display} onChange={event=>changeSpectrum({display:event.target.value as SpectrumView['display'],scale:{...view.scale,low:0}})}>
            <option value="curves">{t('Curve at each depth')}</option><option value="map">{t('Color map')}</option></select></label>
          <label>{t('Amplitude')}<select aria-label={t('Amplitude')+': '+spectrum.name} value={view.density?'density':'bin'} onChange={event=>{
            const density=event.target.value==='density';changeSpectrum({density,scale:defaultColorScale(owner.logs,spectrum,density)});
          }}><option value="bin">{t('Of a bin')}</option><option value="density" disabled={!scale}>{t('Per decade of T2')}</option></select></label>
          {view.display==='curves'?<>
            <label>{t('Curve height')}<select aria-label={t('Curve height')+': '+spectrum.name} value={view.height} onChange={event=>changeSpectrum({height:Number(event.target.value)})}>{curveHeights.map(height=><option key={height} value={height}>{height} px</option>)}</select></label>
            <HeightField name={spectrum.name} value={view.scale.high} change={high=>changeSpectrum({scale:{low:0,high}})}/>
          </>:<ScaleFields color name={spectrum.name} scale={colorTrackScale(view)} change={({left,right})=>changeSpectrum({scale:{low:left,high:right}})}/>}
          {!scale&&<p className="note">{t('T2 boundaries are not known, so curves in milliseconds cannot be shown here.')}</p>}
        </div>}
        {track.curves.map(curve=>{
          const source=sources.find(item=>item.id===curve.logId);
          if(!source)return null;
          const own=source.logs.curves[curve.position-1],name=own.name+(source.id===ownId?'':' · '+source.name),quantity=source.quantities[curve.position],shown=drawnCurve(source,curve,system);
          return <div key={curve.id} className="track-item">
            <div className="track-item-heading"><input type="color" aria-label={t('Color')+': '+name} value={curve.color} onChange={event=>changeCurve(track.id,{...curve,color:event.target.value})}/>
              <strong title={own.description}>{name}</strong>
              <Button small minimal icon="cross" aria-label={t('Remove')+': '+name} onClick={()=>change(track.id,item=>({...item,curves:item.curves.filter(old=>old.id!==curve.id)}))}/></div>
            {quantity?<label>{t('Unit')}<select aria-label={t('Unit')+': '+name} value={curve.unit??bySystem} onChange={event=>{const unit=event.target.value===bySystem?null:event.target.value;changeCurve(track.id,{...curve,unit,scale:defaultScale(source,curve.position,unit)});}}>
              <option value={bySystem}>{t('By the unit system')+': '+unitLabel(curveSystemUnit(source,curve.position,system)||own.unit)}</option><option value="">{t('As in the file')+': '+unitLabel(own.unit)}</option>
              {trackUnits(quantity,unitsOf(quantity,curve.unit)).map(({code,label})=><option key={code} value={code}>{label}</option>)}</select></label>
              :<span className="note">{t('Unit')}: {unitLabel(own.unit)||'—'}</span>}
            {view?<span className="note">{t('On the T2 axis')}</span>:<ScaleFields name={name} scale={shown.scale} change={scale=>changeCurve(track.id,keptScale(source,curve,shown,scale))}/>}
          </div>;
        })}
        {track.core.map(core=>{
          const field=coreFields.find(field=>field.ref===core.field);
          if(!field)return null;
          const {name}=field,shown=drawnCore(field,core,system);
          return <div key={core.id} className="track-item">
            <div className="track-item-heading"><input type="color" aria-label={t('Color')+': '+name} value={core.color} onChange={event=>change(track.id,item=>({...item,core:item.core.map(old=>old.id===core.id?{...core,color:event.target.value}:old)}))}/>
              <strong title={name}>{t('Core')}: {name}</strong>
              <Button small minimal icon="cross" aria-label={t('Remove')+': '+name} onClick={()=>change(track.id,item=>({...item,core:item.core.filter(old=>old.id!==core.id)}))}/></div>
            <ScaleFields name={name} scale={shown.scale} change={scale=>change(track.id,item=>({...item,core:item.core.map(old=>old.id===core.id?keptCoreScale(core,shown,scale):old)}))}/>
          </div>;
        })}
        {!picture&&(!view||sources.some(source=>addable(source).length>0))&&<label>{t('Add')}<select aria-label={t('Add to track')+' '+(index+1)} value="" onChange={event=>{
          const [kind,first,second]=JSON.parse(event.target.value) as [string,string,number];
          if(kind==='core'){const field=coreFields.find(item=>item.ref===first);if(field)change(track.id,item=>({...item,core:[...item.core,addCore(field,color)]}));}
          else{
            const source=sources.find(item=>item.id===first);
            if(source&&kind==='spectrum'){const own=source.spectra[second];if(own)change(track.id,item=>({...spectrumTrack(source,own),id:item.id}));}
            else if(source&&kind==='image'){const own=source.images[second];if(own)change(track.id,item=>({...imageTrack(source,own),id:item.id}));}
            else if(source){const curve=curveView(source,second,color);change(track.id,item=>({...item,curves:[...item.curves,scale?{...curve,scale}:curve]}));}
          }
        }}><option value="">{t('Choose a curve…')}</option>
          {[...sources].sort((a,b)=>Number(b.id===ownId)-Number(a.id===ownId)).map(source=><optgroup key={source.id} label={source.name}>
            {!view&&!track.curves.length&&!track.core.length&&source.spectra.map((item,index)=><option key={item.id} value={JSON.stringify(['spectrum',source.id,index])}>{t('Spectrum')}: {item.name}</option>)}
            {!view&&!track.curves.length&&!track.core.length&&source.images.map((item,index)=><option key={item.id} value={JSON.stringify(['image',source.id,index])}>{t('Image')}: {item.name}</option>)}
            {addable(source).map(curve=><option key={curve.position} value={JSON.stringify(['log',source.id,curve.position])}>{curve.name}{curve.unit&&' ['+unitLabel(curve.unit)+']'}</option>)}</optgroup>)}
          {!view&&coreFields.length>0&&<optgroup label={t('Core')}>{coreFields.map(field=><option key={field.ref} value={JSON.stringify(['core',field.ref])}>{field.name}</option>)}</optgroup>}
        </select></label>}
        <Button small minimal icon="trash" onClick={()=>setTracks(previous=>previous.filter(item=>item.id!==track.id))}>{t('Remove track')}</Button>
      </fieldset>;
    })}
    <Button small icon="plus" disabled={tracks.length>=maxTracks} onClick={()=>setTracks(previous=>[...previous,{id:crypto.randomUUID(),curves:[],core:[]}])}>{t('Add track')}</Button>
  </div>;
}
