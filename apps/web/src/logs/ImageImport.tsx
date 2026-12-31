import {useEffect,useRef,useState} from 'react';
import {fillMessage,useLanguage} from '../i18n';
import {ImageError} from '../../../../src/geolab/borehole_image.ts';
import type {ImageProblem} from '../../../../src/geolab/borehole_image.ts';
import {ImageParts} from './imageModel';
import type {ImageSource,LogSource} from './logSource';
import './logs.css';

const imageProblems:Record<ImageProblem,string>={
  format:'This is not a borehole image file. Prepare it from DLIS with GeoLab Core.',
  version:'This file was prepared by another version of GeoLab. Prepare it again with geolab.ingest.dlis.',
  damaged:'The description of the image is damaged. Prepare the file again.',
  gone:'The image file was moved or changed. Choose it again.',
};

/** Shows what an image file holds before it joins a well. Only its description is read here. */
export default function ImageImport({file,logs,add,close}:{file:File;logs:readonly LogSource[];add:(image:Omit<ImageSource,'id'>,logId:string)=>void;close:()=>void}){
  const {t,language}=useLanguage();
  const [parts,setParts]=useState<ImageParts>(),[problem,setProblem]=useState<ImageProblem>(),[chosen,setChosen]=useState<string>();
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    let current=true;
    heading.current?.focus();
    ImageParts.open(file).then(value=>{if(current)setParts(value);},error=>{if(current)setProblem(error instanceof ImageError?error.code:'damaged');});
    return ()=>{current=false;};
  },[file]);
  const manifest=parts?.manifest,number=(value:number,digits=6)=>value.toLocaleString(language,{maximumSignificantDigits:digits});
  // Only an equal name is offered. A similar one is left to the person.
  const equal=logs.filter(log=>manifest?.well&&log.logs.well.trim().toLowerCase()===manifest.well.trim().toLowerCase());
  const target=chosen??(equal.length===1?equal[0].id:'');
  const depths=parts?.depths[0],stated=manifest?.source.headerDepthsM,differs=!!depths&&!!stated&&(Math.abs(Math.min(...stated)-depths[0])>.5||Math.abs(Math.max(...stated)-depths[depths.length-1])>.5);
  return <div className="import-draft" data-testid="image-import">
    <h3 ref={heading} tabIndex={-1}>{t('Check the borehole image')}: {file.name}</h3>
    {!parts&&!problem&&<p role="status">{t('Reading local file…')}</p>}
    {problem&&<p role="alert">{t(imageProblems[problem])}</p>}
    {parts&&manifest&&depths&&<>
      <p className="las-summary"><strong>{manifest.well||t('Well not named')}</strong> · {fillMessage(t('{from}–{to} m, {rows} rows of {points} points'),{from:number(depths[0]),to:number(depths[depths.length-1]),rows:depths.length.toLocaleString(language),points:manifest.points})}</p>
      <dl className="image-facts">
        <dt>{t('Channel')}</dt><dd>{manifest.source.channel??'—'}{manifest.source.description&&' · '+manifest.source.description}</dd>
        <dt>{t('Step')}</dt><dd>{number((depths[depths.length-1]-depths[0])/(depths.length-1)*1000,4)} {t('mm on average')}</dd>
        <dt>{t('Range')}</dt><dd>{number(manifest.statistics.min)} … {number(manifest.statistics.max)} {manifest.unit||'—'}</dd>
        <dt>{t('Missing')}</dt><dd>{number(manifest.statistics.missingValues/depths.length/manifest.points*100,3)} %, {t('empty rows')}: {manifest.statistics.emptyRows.toLocaleString(language)}</dd>
        <dt>{t('Bearing')}</dt><dd>{manifest.bearing?(manifest.bearing.channel??'')+(manifest.bearing.description?' · '+manifest.bearing.description:'')+'. '+t('rows without it')+': '+manifest.bearing.rowsWithout.toLocaleString(language):t('No bearing. The image cannot be turned.')}</dd>
        <dt>{t('Source file')}</dt><dd>{manifest.source.name??'—'}</dd>
      </dl>
      {differs&&<p className="note">{fillMessage(t('The header of the source states {from}–{to} m. The depths of the rows are used.'),{from:number(Math.min(...stated!)),to:number(Math.max(...stated!))})}</p>}
      <label className="image-target">{t('Show with')}<select value={target} onChange={event=>setChosen(event.target.value)}><option value="">{t('On its own')}</option>{logs.map(log=><option key={log.id} value={log.id}>{log.name}</option>)}</select></label>
      <p className="note">{t('Depths of the image and of the logs are used as recorded. No depth shift is applied. The file stays where it is, so keep it until you finish.')}</p>
    </>}
    <div className="import-confirm">
      {parts&&manifest&&<button type="button" onClick={()=>add({name:manifest.source.channel||file.name,fileName:file.name,parts},target)}>{t('Add and open the image')}</button>}
      <button type="button" className="secondary" onClick={close}>{t(parts?'Cancel':'Close')}</button>
    </div>
  </div>;
}
