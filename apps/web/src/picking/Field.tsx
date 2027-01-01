import {useState} from 'react';

/** A field that is written when it is left. A refused value goes back. */
export default function Field({value,label,save,numeric,wide}:{value:string;label:string;save:(value:string)=>boolean;numeric?:boolean;wide?:boolean}){
  const [draft,setDraft]=useState({value,text:value}),[refused,setRefused]=useState(false);
  if(draft.value!==value)setDraft({value,text:value});
  function finish(){
    if(draft.text===value){setRefused(false);return;}
    const done=save(draft.text);
    setRefused(!done);
    if(!done)setDraft({value,text:value});
  }
  return <input className={numeric?'bed-number':wide?'bed-wide':undefined} inputMode={numeric?'decimal':undefined} maxLength={wide?2000:80} aria-label={label} aria-invalid={refused} value={draft.text}
    onChange={event=>setDraft({value,text:event.target.value})} onBlur={finish}
    onKeyDown={event=>{if(event.key==='Enter')finish();else if(event.key==='Escape'){event.stopPropagation();setDraft({value,text:value});}}}/>;
}
export const numberOf=(text:string)=>text.trim()===''?NaN:Number(text.trim().replace(',','.').replace('−','-'));
