import {useState} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {isInitialRock,patterns,rockName,usedRocks} from './layering';
import type {Pattern,Rock} from './layering';
import {Swatch} from './RockList';

/** The list belongs to the project. A rock that beds use cannot leave it. */
export default function RocksDialog({close}:{close:()=>void}){
  const {t}=useLanguage();
  const {interpretation,saveRocks}=useSession();
  const [rocks,setRocks]=useState(()=>interpretation.rocks.map(rock=>({...rock,name:rockName(rock,t)})));
  const used=usedRocks(interpretation.layerings),names=rocks.map(rock=>rock.name.trim().toLocaleLowerCase());
  const wrong=(index:number)=>!names[index]||names.indexOf(names[index])!==index,valid=!rocks.some((_,index)=>wrong(index));
  const change=(id:string,patch:Partial<Rock>)=>setRocks(previous=>previous.map(rock=>rock.id===id?{...rock,...patch}:rock));
  function save(){
    // A name that was not touched follows the language.
    saveRocks(rocks.map(rock=>({...rock,name:isInitialRock(rock.id)&&rock.name.trim()===rockName({...rock,name:''},t)?'':rock.name.trim()})));
    close();
  }
  return <Dialog isOpen onClose={close} title={t('Rocks of the project')} className="rocks-dialog"><form onSubmit={event=>{event.preventDefault();if(valid)save();}}>
    <DialogBody><table><thead><tr><th aria-label={t('Sign')}/><th>{t('Name')}</th><th>{t('Color')}</th><th>{t('Pattern')}</th><th/></tr></thead>
      <tbody>{rocks.map((rock,index)=>{
        const label=rock.name||String(index+1);
        return <tr key={rock.id}><td><Swatch rock={rock}/></td>
          <td><input aria-label={t('Name')+': '+label} value={rock.name} maxLength={80} aria-invalid={wrong(index)} onChange={event=>change(rock.id,{name:event.target.value})}/></td>
          <td><input type="color" aria-label={t('Color')+': '+label} value={rock.color} onChange={event=>change(rock.id,{color:event.target.value})}/></td>
          <td><select aria-label={t('Pattern')+': '+label} value={rock.pattern} onChange={event=>change(rock.id,{pattern:event.target.value as Pattern})}>{Object.entries(patterns).map(([key,name])=><option key={key} value={key}>{t(name)}</option>)}</select></td>
          <td><Button small minimal icon="trash" disabled={used.has(rock.id)} title={used.has(rock.id)?t('Beds use this rock.'):t('Delete')} aria-label={fillMessage(t('Delete: {name}'),{name:label})} onClick={()=>setRocks(previous=>previous.filter(item=>item!==rock))}/></td></tr>;
      })}</tbody></table>
      <Button small icon="plus" onClick={()=>setRocks(previous=>[...previous,{id:'rock-'+crypto.randomUUID(),name:'',color:'#c9d3dc',pattern:'solid'}])}>{t('Add a rock')}</Button>
      {!valid&&<p role="alert">{t('Every rock needs its own name.')}</p>}
    </DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button type="submit" intent="primary" disabled={!valid}>{t('Save')}</Button></>}/>
  </form></Dialog>;
}
