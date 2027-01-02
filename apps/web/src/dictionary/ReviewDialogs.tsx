import {useMemo} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import russian from '../ru';
import {applyMnemonics,reviewMnemonics} from './csv';
import type {CsvReview,CsvRow} from './csv';
import {compareSets,freeName,nameKey,problemOf} from './set';
import type {DictionarySet,Problem} from './set';

/** Says what the file brings before anything changes. */
export function SetFileDialog({file,sets,load,close}:{file:DictionarySet;sets:readonly DictionarySet[];load:(set:DictionarySet,replaces?:string)=>void;close:()=>void}){
  const {t}=useLanguage(),present=sets.find(set=>set.id===file.id)??sets.find(set=>nameKey(set.name)===nameKey(file.name));
  const {added,changed,same,absent}=useMemo(()=>compareSets(present,file),[present,file]),names=sets.map(set=>set.name);
  const another=()=>load({...file,...present&&{id:crypto.randomUUID()},name:freeName(file.name,names)});
  return <Dialog isOpen onClose={close} title={t('Load a dictionary')}><DialogBody>
    <p><strong>{file.name}</strong></p>
    <ul><li>{t('New entries')}: {added}</li>{present&&<><li>{t('Changed')}: {changed}</li><li>{t('The same')}: {same}</li>{absent>0&&<li>{t('Only in the present set, lost if you replace it')}: {absent}</li>}</>}</ul>
    {present&&<p>{fillMessage(t('This browser already has the set “{name}”.'),{name:present.name})}</p>}</DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button>
      {present&&<Button onClick={()=>load({...file,id:present.id,name:names.some(name=>name!==present.name&&nameKey(name)===nameKey(file.name))?present.name:file.name},present.id)}>{fillMessage(t('Replace “{name}”'),{name:present.name})}</Button>}
      <Button intent="primary" onClick={another}>{t(present?'Add as another set':'Add')}</Button></>}/></Dialog>;
}

const statuses:Record<CsvRow['status'],string>={new:'new',changed:'changes a mapping',same:'already known',error:'error'};
export function CsvDialog({name,bytes,set,nameOf,load,close}:{name:string;bytes:Uint8Array;set:DictionarySet;nameOf:(quantity:string)=>string;load:(set:DictionarySet)=>void;close:()=>void}){
  const {t,language}=useLanguage();
  const result=useMemo(():{review:CsvReview;next:DictionarySet}|{problem:Problem}=>{
    try{const review=reviewMnemonics(set,bytes,[label=>russian[label]??label]);return {review,next:applyMnemonics(set,review)};}
    catch(error){return {problem:problemOf(error)};}
  },[set,bytes]);
  const rows='review' in result?result.review.rows:[],count=(status:CsvRow['status'])=>rows.filter(row=>row.status===status).length;
  const ready=count('new')+count('changed'),errors=count('error');
  return <Dialog isOpen onClose={close} className="dictionary-review" title={t('Check the mnemonics')+': '+name}><DialogBody>
    {'problem' in result?<p role="alert">{fillMessage(t(result.problem.text),result.problem.values)}</p>:<>
      <p role="status">{(Object.keys(statuses) as CsvRow['status'][]).map(status=>t(statuses[status])+': '+count(status).toLocaleString(language)).join(' · ')}</p>
      {errors>0&&<p>{t('Rows with errors will not be loaded. Fix them in the file, or load the others now.')}</p>}
      {result.review.ignored.length>0&&<p className="note">{t('Columns that are not loaded')}: {result.review.ignored.join(', ')}</p>}
      <div className="dictionary-table" tabIndex={0} role="region" aria-label={t('Rows of the file')}><table><thead><tr><th scope="col">{t('Row')}</th><th scope="col">{t('Mnemonic')}</th><th scope="col">{t('Quantity')}</th><th scope="col">{t('Unit')}</th><th scope="col">{t('Check')}</th></tr></thead>
        <tbody>{[...rows].sort((a,b)=>Number(b.status==='error')-Number(a.status==='error')||a.row-b.row).slice(0,500).map(row=><tr key={row.row}><td>{row.row}</td><td>{row.name}</td><td>{row.status==='error'?row.quantity:nameOf(row.mnemonic.quantity)}</td><td>{row.unit}</td>
          <td className={row.status==='error'?'dictionary-error':undefined}>{row.status==='error'?fillMessage(t(row.message),row.values):row.status==='changed'?t('instead of')+' '+row.replaces.map(item=>nameOf(item.quantity)).join(', '):t(row.status==='new'?'will be added':'already in the dictionary')}</td></tr>)}</tbody></table></div>
      {rows.length>500&&<p className="note">{fillMessage(t('Showing the first {count}.'),{count:500})}</p>}</>}</DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button intent="primary" disabled={!ready} onClick={()=>{if('next' in result)load(result.next);}}>{fillMessage(t('Load rows: {count}'),{count:ready})}</Button></>}/></Dialog>;
}
