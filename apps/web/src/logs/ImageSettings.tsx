import {useState} from 'react';
import {useLanguage} from '../i18n';
import {imageWindows,validColors} from './imageModel';
import type {ImageColors,ImageView} from './imageModel';
import type {ImageSource} from './logSource';

/** Colors and orientation of one image track. */
export default function ImageSettings({image,view,change}:{image:ImageSource;view:ImageView;change:(view:ImageView)=>void}){
  const {t,language}=useLanguage(),{colors}=view,{manifest}=image.parts;
  const [draft,setDraft]=useState({low:String(colors.low),high:String(colors.high)});
  const setColors=(next:Partial<ImageColors>)=>change({...view,colors:{...colors,...next}});
  const read=(text:string)=>text.trim()?Number(text.replace(',','.')):NaN;
  function limit(key:'low'|'high',text:string){
    const next={...draft,[key]:text},limits={low:read(next.low),high:read(next.high)};
    setDraft(next);
    if(validColors({...colors,...limits}))setColors(limits);
  }
  const invalid=colors.mode==='manual'&&!validColors({...colors,low:read(draft.low),high:read(draft.high)});
  return <div className="track-item">
    <div className="track-item-heading"><strong>{t('Image')}: {image.name}</strong></div>
    <label>{t('Colors')}<select aria-label={t('Colors')+': '+image.name} value={colors.mode} onChange={event=>setColors({mode:event.target.value as ImageColors['mode']})}>
      <option value="whole">{t('Same for the whole image')}</option><option value="window">{t('Sliding window')}</option><option value="manual">{t('My limits')}</option></select></label>
    {colors.mode==='window'&&<label>{t('Window height, m')}<select aria-label={t('Window height, m')+': '+image.name} value={colors.window} onChange={event=>setColors({window:Number(event.target.value)})}>{imageWindows.map(value=><option key={value}>{value}</option>)}</select></label>}
    {colors.mode==='manual'&&<div className="track-scale">
      <label>{t('From')}<input inputMode="decimal" aria-label={t('Lowest color')+': '+image.name} value={draft.low} aria-invalid={invalid} onChange={event=>limit('low',event.target.value)}/></label>
      <label>{t('To')}<input inputMode="decimal" aria-label={t('Highest color')+': '+image.name} value={draft.high} aria-invalid={invalid} onChange={event=>limit('high',event.target.value)}/></label>
      {invalid&&<p role="alert">{t('The second number is larger than the first.')}</p>}</div>}
    {manifest.bearing?<>
      <label>{t('Turn rows')}<select aria-label={t('Turn rows')+': '+image.name} value={view.turn} onChange={event=>change({...view,turn:Number(event.target.value) as ImageView['turn']})}>
        <option value={0}>{t('As recorded')}</option><option value={1}>{t('By plus bearing')}</option><option value={-1}>{t('By minus bearing')}</option></select></label>
      <span className="note">{manifest.bearing.channel}{manifest.bearing.description&&': '+manifest.bearing.description} · {t('rows without it')}: {manifest.bearing.rowsWithout.toLocaleString(language)}</span>
      {view.turn!==0&&<>
        <label>{t('Bearing is counted from')}<select aria-label={t('Bearing is counted from')+': '+image.name} value={view.north} onChange={event=>change({...view,north:event.target.value as ImageView['north']})}>
          <option value="">{t('Not confirmed')}</option><option value="true">{t('true north')}</option><option value="magnetic">{t('magnetic north')}</option><option value="grid">{t('grid north')}</option></select></label>
        <label>{t('Points seen from above run')}<select aria-label={t('Points seen from above run')+': '+image.name} value={view.order} onChange={event=>change({...view,order:event.target.value as ImageView['order']})}>
          <option value="">{t('Not confirmed')}</option><option value="clockwise">{t('clockwise')}</option><option value="counterclockwise">{t('counterclockwise')}</option></select></label>
        <p className="note">{t('Directions appear only when both are confirmed.')}</p></>}
    </>:<p className="note">{t('No bearing. The image cannot be turned.')}</p>}
  </div>;
}
