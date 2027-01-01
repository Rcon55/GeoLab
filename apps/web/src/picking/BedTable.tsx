import {memo,useState} from 'react';
import {Button,Icon} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import {rockName} from './layering';
import {isCore,methodNames,problemText} from './readings';
import type {BedReading,ReadingColumn} from './readings';
import {Swatch} from './RockList';
import type {PickingTools} from './usePicking';

/** A field that is written when it is left. A refused value goes back. */
function Field({value,label,save,numeric,wide}:{value:string;label:string;save:(value:string)=>boolean;numeric?:boolean;wide?:boolean}){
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
const numberOf=(text:string)=>text.trim()===''?NaN:Number(text.trim().replace(',','.'));

const short=(value:number)=>String(Number(value.toPrecision(6)));
/** The value in use, with what the samples give under it. */
function ReadingCell({tools,column,bed,label,found}:{tools:PickingTools;column:ReadingColumn;bed:string;label:string;found:BedReading|undefined}){
  const {t}=useLanguage();
  if(!found)return <td/>;
  const {taken,manual,stale,value}=found,why=problemText(found,t),text=value===null?'':short(value),chosen=tools.reading?.column===column.id&&tools.reading.bed===bed;
  return <td className={'bed-reading'+(chosen?' bed-chosen':'')} onFocus={()=>{if(tools.mode==='readings'&&!isCore(column))tools.setReading({column:column.id,bed});}}>
    <span className="bed-depth">{isCore(column)?<output>{text||'—'}</output>:<Field numeric label={label} value={text} save={text=>{
      if(!text.trim()){if(manual)tools.readBySamples(column.id,bed);return true;}
      return tools.readByHand(column.id,bed,numberOf(text));
    }}/>}
      {manual&&<Button small minimal icon="reset" title={t('Return the value from samples')} aria-label={t('Return the value from samples')+': '+label} onClick={()=>tools.readBySamples(column.id,bed)}/>}</span>
    <small>{manual&&<strong>{t('By hand')}</strong>}{manual&&' · '}{taken?.value!=null?manual?t(methodNames[column.method]).toLocaleLowerCase()+' '+short(taken.value):'n = '+taken.count:why||(taken?.problem?problemText({...found,value:null},t):t('The curve is not in the session any more.'))}</small>
    {stale&&<Button small minimal intent="warning" icon={<Icon icon="warning-sign" size={12}/>} className="bed-stale" title={t('The bed had other boundaries when this value was chosen. Press to keep the value.')} onClick={()=>tools.readByHand(column.id,bed,manual!.value)}>{t('Boundaries changed')}</Button>}
  </td>;
}

/** Everything that the pointer does on the tracks can be done here. */
function BedTable({tools}:{tools:PickingTools}){
  const {t}=useLanguage();
  const {layers:{boundaries,beds},rocks,chosen,move,remove,edit,add,reveal,choose,clearChosen,readings:{columns},results}=tools;
  const [depth,setDepth]=useState('');
  const plain=(value:number)=>String(value);
  const at=(id:string,label:string,value:number)=><Field numeric label={label} value={plain(value)} save={text=>move(id,numberOf(text))}/>;
  const drop=(id:string,label:string)=><Button small minimal icon="trash" title={label} aria-label={label} onClick={()=>remove(id)}/>;
  return <details className="bed-table"><summary>{t('Bed table')}: {beds.length}</summary>
    {boundaries.length===1&&<p className="note">{fillMessage(t('One boundary at {depth} m. Add another one to get a bed.'),{depth:boundaries[0].depth})}</p>}
    {beds.length>0&&<div className="bed-scroll" tabIndex={0} role="region" aria-label={t('Bed table')}><table>
      <thead><tr><th>{t('No.')}</th><th>{t('Name')}</th><th>{t('Top, m')}</th><th>{t('Base, m')}</th><th>{t('Thickness, m')}</th><th>{t('Lithology')}</th>{columns.map(({id,name,unit,method})=><th key={id}>{name}{unit&&` [${unit}]`}<small>{t(methodNames[method])}</small></th>)}<th>{t('Note')}</th><th>{t('Not interpreted')}</th></tr></thead>
      <tbody>{beds.map((bed,index)=>{
        const number=index+1,top=boundaries[index],base=boundaries[index+1],label=(text:string)=>t(text)+': '+number;
        return <tr key={bed.id} aria-selected={chosen.includes(bed.id)}>
          <th scope="row"><Button small minimal title={t('Show on the tracks')} aria-label={label('Show on the tracks')} onClick={()=>{clearChosen();choose(bed.id,'one');reveal(top.depth,base.depth);}}>{number}</Button></th>
          <td><Field label={label('Name')} value={bed.name} save={name=>{edit([bed.id],{name:name.trim()});return true;}}/></td>
          <td><span className="bed-depth">{at(top.id,label('Top, m'),top.depth)}{drop(top.id,label('Delete the top boundary'))}</span></td>
          <td><span className="bed-depth">{at(base.id,label('Base, m'),base.depth)}{index===beds.length-1&&drop(base.id,label('Delete the base boundary'))}</span></td>
          <td className="bed-value">{plain(Number((base.depth-top.depth).toFixed(4)))}</td>
          <td><span className="bed-rock"><Swatch rock={rocks.find(rock=>rock.id===bed.rock)}/><select aria-label={label('Lithology')} value={bed.rock??''} onChange={event=>edit([bed.id],{rock:event.target.value||null})}><option value="">{t('Not set')}</option>{rocks.map(rock=><option key={rock.id} value={rock.id}>{rockName(rock,t)}</option>)}</select></span></td>
          {columns.map(column=><ReadingCell key={column.id} tools={tools} column={column} bed={bed.id} label={column.name+': '+number} found={results.get(column.id)?.get(bed.id)}/>)}
          <td><Field wide label={label('Note')} value={bed.note} save={note=>{edit([bed.id],{note:note.trim()});return true;}}/></td>
          <td><input type="checkbox" aria-label={label('Not interpreted')} checked={bed.skip} onChange={event=>edit([bed.id],{skip:event.target.checked})}/></td></tr>;
      })}</tbody></table></div>}
    <form className="bed-add" onSubmit={event=>{event.preventDefault();const value=numberOf(depth);if(Number.isFinite(value)&&add(value,true))setDepth('');}}>
      <label>{t('New boundary, m')}<input inputMode="decimal" value={depth} onChange={event=>setDepth(event.target.value)}/></label><Button small type="submit" disabled={!Number.isFinite(numberOf(depth))}>{t('Add boundary')}</Button></form>
  </details>;
}
export default memo(BedTable);
