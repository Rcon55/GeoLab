import {useEffect,useRef,useState} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {ownUnitCodeOf,quantityDimensions,readOwnUnit,unitCodes,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {fillMessage,useLanguage} from '../i18n';
import {removeUnit,saveUnit,SetError,showIn} from './set';
import type {DictionarySet,OwnUnitEntry} from './set';

/** A unit in the form. Numbers stay as they are typed. */
type Draft={/** The unit that the form changes. */before?:OwnUnitEntry;/** The factor is free: nothing open uses the unit, or the person asked for a new one. */free:boolean;dimension:string;symbol:string;factor:string;offset:string;spellings:string};
const anyOf=(dimension:string)=>'own:'+dimension+'::all';
const read=(text:string)=>text.trim()?Number(text.trim().replace(',','.')):NaN;
const split=(text:string)=>[...new Set(text.split(/[,;]/).map(item=>item.trim()).filter(Boolean))];

/** Own units of the set, and the unit in which each dimension is shown. */
export default function UnitsSection({set,used,locked,edit,fail}:{
  set?:DictionarySet;/** Codes of own units in the open data. */used:ReadonlySet<string>;/** Another tab changed the set. */locked:boolean;
  edit:(action:(set:DictionarySet)=>DictionarySet)=>boolean;/** Runs what can be wrong in the form and says so. */fail:(action:()=>void)=>void;
}){
  const {t,language}=useLanguage(),[draft,setDraft]=useState<Draft>(),first=useRef<HTMLInputElement>(null),start=useRef<HTMLButtonElement>(null),opened=!!draft;
  const was=useRef(false);
  useEffect(()=>{if(opened)first.current?.focus();else if(was.current)start.current?.focus();was.current=opened;},[opened]);
  const number=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:10});
  const canonical=(dimension:string)=>quantityDimensions.find(({id})=>id===dimension)!;
  const meaning=(code:string)=>{const {symbol,dimension,factor,offset}=readOwnUnit(code)!;return `1 ${symbol} = ${number(factor+offset)} ${canonical(dimension).unit}`;};
  const begin=(before?:OwnUnitEntry)=>{
    const own=before&&readOwnUnit(before.code);
    setDraft({before,free:!before||!used.has(before.code),dimension:own?.dimension??'pressure',symbol:own?.symbol??'',factor:own?String(own.factor):'',offset:own?.offset?String(own.offset):'',spellings:before?.spellings.join(', ')??''});
  };
  function save(form:Draft){
    fail(()=>{
      const factor=read(form.factor),offset=canonical(form.dimension).offsets&&form.offset.trim()?read(form.offset):0;
      if(!(factor>0)||!Number.isFinite(factor)||!Number.isFinite(offset))throw new SetError('The unit “{name}” needs a symbol, a known dimension and a positive factor.',{name:form.symbol});
      let code:string;
      try{code=form.free?ownUnitCodeOf({dimension:form.dimension,symbol:form.symbol.trim(),factor,offset}):form.before!.code;}
      catch{throw new SetError('The unit “{name}” needs a symbol, a known dimension and a positive factor.',{name:form.symbol});}
      if(edit(set=>saveUnit(set,{code,spellings:split(form.spellings)},form.before?.code)))setDraft(undefined);
    });
  }
  // The set has another factor under the same symbol by now.
  const differs=[...used].flatMap(code=>{
    const own=readOwnUnit(code)!,found=set?.units.find(unit=>{const other=readOwnUnit(unit.code)!;return other.dimension===own.dimension&&other.symbol===own.symbol&&(other.factor!==own.factor||other.offset!==own.offset);});
    return found?[{code,found:found.code}]:[];
  });
  return <section className="dictionary-units" aria-labelledby="dictionary-units"><h3 id="dictionary-units" tabIndex={-1}>{t('Units')}</h3>
    <p className="note">{t('Values are stored in the first unit of a dimension. The display system applies where you choose “Own system” on a screen, and a unit chosen on a chart goes before it.')}</p>
    {differs.map(({code,found})=><Callout compact key={code}>{fillMessage(t('Open data keep {present}, and the set has {other}. Their values stay as they are.'),{present:meaning(code),other:meaning(found)})}</Callout>)}
    <div className="dictionary-table" tabIndex={0} role="region" aria-label={t('Units')}><table><thead><tr><th scope="col">{t('Dimension')}</th><th scope="col">{t('Units')}</th><th scope="col">{t('Show in')}</th></tr></thead>
      <tbody>{quantityDimensions.filter(({unit})=>unit).map(({id,label})=>{
        const own=set?.units.filter(({code})=>readOwnUnit(code)!.dimension===id)??[],codes=[...unitCodes(anyOf(id)),...own.map(({code})=>code)];
        return <tr key={id}><th scope="row">{t(label)}</th><td>{unitCodes(anyOf(id)).join(', ')}
            {own.map(unit=><div key={unit.code} className="dictionary-unit"><strong>{unitLabel(unit.code)}</strong> <span>{meaning(unit.code)}{unit.spellings.length>0&&' · '+unit.spellings.join(', ')}</span>
              <Button small minimal disabled={locked} aria-label={fillMessage(t('Change the unit {name}'),{name:unitLabel(unit.code)})} onClick={()=>begin(unit)}>{t('Change')}</Button>
              <Button small minimal disabled={locked} aria-label={fillMessage(t('Delete the unit {name}'),{name:unitLabel(unit.code)})} onClick={()=>{
                if(window.confirm(fillMessage(t('Delete the unit “{name}” from the set? Open data stay as they are.'),{name:unitLabel(unit.code)}))&&edit(set=>removeUnit(set,unit.code)))setDraft(undefined);
              }}>{t('Delete')}</Button></div>)}</td>
          <td>{set?<select aria-label={t('Show in')+': '+t(label)} disabled={locked||codes.length<2} value={set.display.dimensions[id]??''} onChange={event=>{const unit=event.target.value;edit(set=>showIn(set,'dimensions',id,unit));}}>
            <option value="">{t('As in the source')}</option>{codes.map(code=><option key={code} value={code}>{unitLabel(code)}</option>)}</select>:'—'}</td></tr>;
      })}</tbody></table></div>
    {!set?<p className="note">{t('Choose or create a set to add units and a display system.')}</p>
      :draft?<form className="dictionary-form dictionary-unit-form" onSubmit={event=>{event.preventDefault();save(draft);}}>
        <h4>{t(draft.before?'Change the unit':'New unit')}</h4>
        <label>{t('Dimension')}<select value={draft.dimension} disabled={!!draft.before} onChange={event=>setDraft({...draft,dimension:event.target.value,offset:''})}>{quantityDimensions.filter(({unit})=>unit).map(({id,label})=><option key={id} value={id}>{t(label)}</option>)}</select></label>
        <label>{t('Symbol')}<input ref={first} required maxLength={20} value={draft.symbol} disabled={!draft.free} onChange={event=>setDraft({...draft,symbol:event.target.value})}/></label>
        <label>{fillMessage(t('Factor: value in {unit} = value × factor'),{unit:canonical(draft.dimension).unit})}<input required inputMode="decimal" value={draft.factor} disabled={!draft.free} onChange={event=>setDraft({...draft,factor:event.target.value})}/></label>
        {canonical(draft.dimension).offsets&&<label>{t('Offset, added after the factor')}<input inputMode="decimal" placeholder="0" value={draft.offset} disabled={!draft.free} onChange={event=>setDraft({...draft,offset:event.target.value})}/></label>}
        <label>{t('Other spellings in files, separated by commas')}<input ref={draft.free?undefined:first} value={draft.spellings} onChange={event=>setDraft({...draft,spellings:event.target.value})}/></label>
        {draft.before&&used.has(draft.before.code)&&<p className="note">{draft.free?t('This makes a new unit in the set. Open data keep the previous factor.')
          :<>{t('Open data use this unit, so its symbol and factor stay.')} <Button small onClick={()=>setDraft({...draft,free:true})}>{t('Make a new unit instead')}</Button></>}</p>}
        <div className="dictionary-buttons"><Button type="submit" small intent="primary" disabled={!draft.symbol.trim()||!draft.factor.trim()}>{t('Save')}</Button><Button small onClick={()=>setDraft(undefined)}>{t('Cancel')}</Button></div></form>
      :<Button small icon="plus" ref={start} disabled={locked} onClick={()=>begin()}>{t('New unit')}</Button>}
  </section>;
}
