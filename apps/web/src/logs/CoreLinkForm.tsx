import {useMemo,useState} from 'react';
import {useLanguage} from '../i18n';
import type {AnalysisSource} from '../subsets';
import {coreFields,wellValues} from './coreOverlay';
import type {CoreLink} from './coreOverlay';

/** Asks which rows of a core dataset belong to this well. Similar names are never joined on their own. */
export default function CoreLinkForm({cores,preferred,well,confirm,cancel}:{cores:AnalysisSource[];preferred:string;well:string;confirm:(link:CoreLink)=>void;cancel:()=>void}){
  const {t}=useLanguage();
  const [sourceId,setSourceId]=useState(cores.some(core=>core.id===preferred)?preferred:cores[0].id);
  const source=cores.find(core=>core.id===sourceId)??cores[0],found=coreFields(source)!;
  const [field,setField]=useState<string>();
  const wellField=found.wellFields.some(item=>item.ref===field)||field===''?field!:found.guess;
  const wells=useMemo(()=>wellField?wellValues(source,wellField):[],[source,wellField]);
  const [chosen,setChosen]=useState('');
  const value=wells.includes(chosen)?chosen:'';
  return <form className="track-link" aria-label={t('Core of this well')} onSubmit={event=>{event.preventDefault();confirm({sourceId:source.id,wellField,well:value});}}>
    <strong>{t('Core of this well')}</strong> <span>{t('Well in the log file')}: {well||t('Well not named')}</span>
    <label>{t('Core dataset')}<select value={source.id} onChange={event=>{setSourceId(event.target.value);setField(undefined);setChosen('');}}>{cores.map(core=><option key={core.id} value={core.id}>{core.name}</option>)}</select></label>
    <label>{t('Well column')}<select value={wellField} onChange={event=>{setField(event.target.value);setChosen('');}}>
      <option value="">{t('No column, all rows are this well')}</option>{found.wellFields.map(item=><option key={item.ref} value={item.ref}>{item.name}</option>)}</select></label>
    {wellField&&<label>{t('Well in the core dataset')}<select value={value} onChange={event=>setChosen(event.target.value)}>
      <option value="">{t('Choose a well')}</option>{wells.map(item=><option key={item}>{item}</option>)}</select></label>}
    <button disabled={!!wellField&&!value}>{t('Confirm and show core')}</button>
    <button type="button" className="secondary" onClick={cancel}>{t('Cancel')}</button>
  </form>;
}
