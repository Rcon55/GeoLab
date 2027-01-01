import {useState} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {isInitialUnit,unitName} from './stratigraphy';
import type {Unit} from './stratigraphy';

/** The list belongs to the project, so a change acts in every well. */
export default function UnitsDialog({wellName,close}:{/** Name of a log file. */wellName:(logId:string)=>string;close:()=>void}){
  const {t}=useLanguage();
  const {interpretation,saveUnits}=useSession();
  const [units,setUnits]=useState(()=>interpretation.units.map(unit=>({...unit,name:unitName(unit,t)})));
  const names=units.map(unit=>unit.name.trim().toLocaleLowerCase()),wrong=(index:number)=>!names[index]||names.indexOf(names[index])!==index,valid=!units.some((_,index)=>wrong(index));
  const change=(id:string,patch:Partial<Unit>)=>setUnits(previous=>previous.map(unit=>unit.id===id?{...unit,...patch}:unit));
  const swap=(index:number,by:number)=>setUnits(previous=>{const next=[...previous];[next[index],next[index+by]]=[next[index+by],next[index]];return next;});
  const insert=(index:number)=>setUnits(previous=>[...previous.slice(0,index),{id:'unit-'+crypto.randomUUID(),index:'',name:'',color:previous[index-1]?.color??'#c9d3dc',note:''},...previous.slice(index)]);
  function drop(unit:Unit){
    const wells=interpretation.strata.filter(({tops})=>tops.some(top=>top.unit===unit.id)).map(({logId})=>wellName(logId));
    if(wells.length&&!window.confirm(fillMessage(t('“{name}” has tops in these wells: {wells}. Delete the horizon together with them?'),{name:unit.name,wells:wells.join(', ')})))return;
    setUnits(previous=>previous.filter(item=>item.id!==unit.id));
  }
  function save(){
    // A name that was not touched follows the language.
    saveUnits(units.map(unit=>({...unit,index:unit.index.trim(),note:unit.note.trim(),name:isInitialUnit(unit.id)&&unit.name.trim()===unitName({...unit,name:''},t)?'':unit.name.trim()})));
    close();
  }
  return <Dialog isOpen onClose={close} title={t('Horizons of the project')} className="rocks-dialog units-dialog"><form onSubmit={event=>{event.preventDefault();if(valid)save();}}>
    <DialogBody><p className="note">{t('From young to old, one list for all wells. Put local formations between the units of the scale.')}</p>
      <table><thead><tr><th>{t('Index')}</th><th>{t('Name')}</th><th>{t('Color')}</th><th>{t('Note')}</th><th/></tr></thead>
      <tbody>{units.map((unit,index)=>{
        const label=unit.name||String(index+1),named=(text:string)=>t(text)+': '+label;
        return <tr key={unit.id}><td><input className="unit-index" aria-label={named('Index')} value={unit.index} maxLength={12} onChange={event=>change(unit.id,{index:event.target.value})}/></td>
          <td><input aria-label={named('Name')} value={unit.name} maxLength={80} aria-invalid={wrong(index)} onChange={event=>change(unit.id,{name:event.target.value})}/></td>
          <td><input type="color" aria-label={named('Color')} value={unit.color} onChange={event=>change(unit.id,{color:event.target.value})}/></td>
          <td><input aria-label={named('Note')} value={unit.note} maxLength={2000} onChange={event=>change(unit.id,{note:event.target.value})}/></td>
          <td className="unit-actions"><Button small minimal icon="arrow-up" disabled={!index} title={t('Younger')} aria-label={named('Younger')} onClick={()=>swap(index,-1)}/>
            <Button small minimal icon="arrow-down" disabled={index===units.length-1} title={t('Older')} aria-label={named('Older')} onClick={()=>swap(index,1)}/>
            <Button small minimal icon="plus" title={t('Add a horizon below')} aria-label={named('Add a horizon below')} onClick={()=>insert(index+1)}/>
            <Button small minimal icon="trash" title={t('Delete')} aria-label={fillMessage(t('Delete: {name}'),{name:label})} onClick={()=>drop(unit)}/></td></tr>;
      })}</tbody></table>
      {!units.length&&<Button small icon="plus" onClick={()=>insert(0)}>{t('Add a horizon')}</Button>}
    </DialogBody>
    <DialogFooter actions={<>{!valid&&<span role="alert">{t('Every horizon needs its own name.')}</span>}<Button onClick={close}>{t('Cancel')}</Button><Button type="submit" intent="primary" disabled={!valid}>{t('Save')}</Button></>}/>
  </form></Dialog>;
}
