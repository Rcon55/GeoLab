import {useState} from 'react';
import {fillMessage,useLanguage} from '../i18n';
import {imageRamp,readImage} from './imageModel';
import type {ImageRaster,ImageView} from './imageModel';
import type {ImageSource,LogSource} from './logSource';

/** Names of the directions need the north and the order of the points. Without them the angle stays a number. */
export function directions({turn,north,order}:ImageView){
  return turn&&north&&order?order==='clockwise'?['N','E','S','W','N']:['N','W','S','E','N']:null;
}
const readingText={missing:'no value',waiting:'reading…',damaged:'damaged part','no-bearing':'no bearing'} as const;
const northText={true:'true north',magnetic:'magnetic north',grid:'grid north'} as const;

/** Heading of an image track: the recorded number at the cursor, the angle axis and the colors. */
export function ImageHeading({source,own,view,image,raster,cursor,across}:{
  source:LogSource;own:boolean;view:ImageView;image:ImageSource;raster:ImageRaster;cursor:number|null;across:number;
}){
  const {t,language}=useLanguage(),{manifest}=image.parts;
  const number=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:5});
  const reading=cursor===null?null:readImage(image.parts,view,cursor,across),named=directions(view),colors=view.colors,unit=manifest.unit||'—';
  const [low,high]=colors.mode==='manual'?[colors.low,colors.high]:[manifest.statistics.percentile2,manifest.statistics.percentile98];
  return <div className="track-legend track-spectrum">
    <span className="track-name"><strong>{image.name}</strong>{!own&&<small> {source.name}</small>}</span>
    <output>{!reading?'—':reading.state==='recorded'?number(reading.value!)+' '+unit:t(readingText[reading.state])}{reading&&<small> @ {reading.depth.toLocaleString(language,{maximumFractionDigits:3})}</small>}</output>
    <small className="image-angle">{reading&&!Number.isNaN(reading.recorded)?t('From the mark of the tool')+': '+number(reading.recorded)+'°'+(reading.shown===null?'':' · '+t('turned')+': '+number(reading.shown)+'°'):' '}</small>
    <div className="spectrum-ticks">{(named??[0,90,180,270,360]).map((label,index)=><span key={index} style={{left:index*25+'%',transform:`translateX(${-index*25}%)`}}>{typeof label==='string'?t(label):label+'°'}</span>)}</div>
    <span className="note">{!view.turn?t('Angle from the mark of the tool'):named?t('Direction from')+' '+t(northText[view.north as 'true']):t('Turned by the bearing, north is not confirmed')}</span>
    <span className="spectrum-colors" aria-hidden style={{background:`linear-gradient(to right,${imageRamp.join(',')})`}}/>
    {colors.mode==='window'?<small className="note">{fillMessage(t('Colors follow a window of {height} m. The same color at other depths means another value.'),{height:number(colors.window)})}</small>
      :<span className="track-scale-text"><span>{number(low)}</span><span>{unit}</span><span>{number(high)}</span></span>}
    <small className="note"><span className="image-missing" aria-hidden/> {t('no data')} · {raster.averaged>1?fillMessage(t('average of {count} rows, zoom in for thin features'),{count:raster.averaged.toLocaleString(language)}):t('every row')}{!raster.complete&&' · '+t('reading…')}</small>
  </div>;
}

/** What could not be read, and a way to choose a moved file again. */
export function ImageProblems({image}:{image:ImageSource}){
  const {t,language}=useLanguage(),{parts}=image;
  const [refused,setRefused]=useState(false);
  if(!parts.problems.size)return null;
  const gone=[...parts.problems.values()].includes('gone');
  const ranges=[...parts.problems.keys()].map(key=>{
    const [level,,index]=key.split('/'),depths=parts.depths[Number(level)],size=parts.manifest.partRows,first=Number(index)*size;
    return [depths[first],depths[Math.min(depths.length-1,first+size-1)]].map(depth=>depth.toLocaleString(language,{maximumFractionDigits:1})).join('–');
  });
  return <div role="alert" className="image-problem">{image.name}: {gone?<>{t(parts.absent?'The project does not hold the image file. Choose it on this device.':'The image file was moved or changed. Choose it again.')} <input type="file" accept=".geolab-image" aria-label={t('Choose the image file again')} onChange={async event=>{
    const file=event.target.files?.[0];
    if(file)setRefused(!await parts.replace(file).catch(()=>false));
  }}/>{refused&&' '+t('This is another file.')}</>:fillMessage(t('A part of the file is damaged: {ranges} m.'),{ranges:[...new Set(ranges)].join(', ')})}</div>;
}
