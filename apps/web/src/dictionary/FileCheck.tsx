import {useMemo,useState} from 'react';
import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {fillMessage,useTranslation} from '../i18n';
import {quantitiesFor} from '../logs/logSource';
import type {LogSource} from '../logs/logSource';
import {meantUnit,remember,suggestCurve} from './set';
import type {DictionarySet} from './set';
import {useQuantities} from './quantities';

const maxRows=300;
/** What the dictionary makes of an open LAS file. The file itself stays as it was loaded. */
export default function FileCheck({logs,set,edit}:{logs:readonly LogSource[];set?:DictionarySet;edit:(action:(set:DictionarySet)=>DictionarySet)=>boolean}){
  const t=useTranslation(),{nameOf,choices}=useQuantities(),[wanted,setWanted]=useState('');
  const files=logs.filter(log=>log.logs.curves.length),log=files.find(item=>item.id===wanted)??files[0];
  const rows=useMemo(()=>log?.logs.curves.map(curve=>({curve,suggestion:suggestCurve(set,curve.name,curve.unit)}))??[],[log,set]);
  const label=new Map(choices.map(item=>[item.id,item.label])),ids=choices.map(item=>item.id);
  return <section className="dictionary-check" aria-labelledby="dictionary-check"><h3 id="dictionary-check" tabIndex={-1}>{t('Check on an open LAS file')}</h3>
    {!log?<p className="note">{t('Open a LAS file to see which of its curves the dictionary recognizes.')}</p>:<>
      <p><label>{t('File')} <select value={log.id} onChange={event=>setWanted(event.target.value)}>{files.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{' '}
        <span role="status">{fillMessage(t('Recognized: {count} of {total}'),{count:rows.filter(row=>row.suggestion?.quantity).length,total:rows.length})}</span></p>
      <p className="note">{t(set?'Choose a quantity, and the set will remember the name for the next files. The open file does not change.':'Choose or create a set to remember names of this file.')}</p>
      <div className="dictionary-table" tabIndex={0} role="region" aria-label={t('Curves of the file')}><table><thead><tr><th scope="col">{t('Curve')}</th><th scope="col">{t('Unit')}</th><th scope="col">{t('Description')}</th><th scope="col">{t('Quantity')}</th><th scope="col">{t('Entry')}</th></tr></thead>
        <tbody>{rows.slice(0,maxRows).map(({curve,suggestion})=>{
          const fits=quantitiesFor(curve.unit,ids,set);
          return <tr key={curve.position}><th scope="row">{curve.name}</th><td>{unitLabel(curve.unit)||'—'}</td><td>{curve.description}</td>
            <td>{!fits.length?<span className="note">{t('Unit not recognized')}</span>:!set?suggestion?.quantity?nameOf(suggestion.quantity):'—'
              :<select aria-label={t('Quantity')+': '+curve.name+' '+curve.position} value={suggestion?.quantity??''} onChange={event=>{
                const quantity=event.target.value;
                if(quantity)edit(set=>remember(set,[{name:curve.name,quantity,unit:meantUnit(set,quantity,curve.unit)!}]));
              }}><option value="" disabled>{t('Not recognized')}</option>{fits.map(id=><option key={id} value={id}>{label.get(id)}</option>)}</select>}</td>
            <td>{suggestion?.several?t('Several')+': '+suggestion.several.map(nameOf).join(', '):suggestion&&t(suggestion.from==='set'?'from the set':'built-in')}</td></tr>;
        })}</tbody></table></div>
      {rows.length>maxRows&&<p className="note">{fillMessage(t('Showing the first {count}.'),{count:maxRows})}</p>}</>}
  </section>;
}
