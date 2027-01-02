import {useEffect,useMemo,useRef,useState} from 'react';
import {Button,Callout,Dialog} from '@blueprintjs/core';
import {chooseSaveTarget,copyFile} from '../adapters/browserFiles';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {layeringName,patterns} from '../picking/layering';
import {dropUnit,levelsOf,neighbourOf,nestUnit,swapUnits} from '../picking/stratigraphy';
import {Swatch} from '../picking/RockList';
import {isInitialItem,itemName,key,maxCode,maxItemName,maxNote,sameList,takeItems} from './lists';
import type {ListKind,Lists,Pattern,Rock,Unit} from './lists';
import {ListCsvDialog,ReplaceDialog,TakeDialog} from './ListDialogs';
import {listCsv} from './listCsv';
import {listOf,maxSetBytes,problemOf,saveList,SetError} from './set';
import type {Problem} from './set';
import {useDictionary} from './quantities';
import {dictionaryStore as store} from './store';

type Item=Rock|Unit;
type Scope='project'|'set';
/** A list that is being changed. Nothing else sees it before it is saved. */
type Draft={/** The list that the draft started from. */base:readonly Item[];items:readonly Item[];/** Names as typed. The others follow the language. */typed:ReadonlyMap<string,string>;
  /** What takes the place of a deleted entry in the project. */moves:ReadonlyMap<string,string|null>};
const texts={rocks:{title:'Lithology',project:'Rocks of the project',add:'Add a rock',unnamed:'Every rock needs its own name.'},
  horizons:{title:'Stratigraphy',project:'Horizons of the project',add:'Add a horizon',unnamed:'Every horizon needs its own name.'}} as const;

/** One list of the project or of the set, with the exchange between them. The same editor stands on the page and over the tracks. */
export function ListSection({kind,wellName,done}:{kind:ListKind;/** Name of a log file. */wellName:(logId:string)=>string;/** Closes the window around the editor. */done?:()=>void}){
  const {t,language}=useLanguage(),{sets,active,conflict}=useDictionary(),set=conflict?undefined:sets.find(({set})=>set.id===active)?.set;
  const {interpretation,saveRocks,saveUnits,undoLists,canUndoLists}=useSession(),{layerings,strata}=interpretation,rocks=kind==='rocks',words=texts[kind];
  const project:readonly Item[]=rocks?interpretation.rocks:interpretation.units,own:readonly Item[]=listOf(set,kind);
  const [wanted,setWanted]=useState<Scope>('project'),scope:Scope=set?wanted:'project',current=scope==='set'?own:project,other=scope==='set'?project:own;
  const [draft,setDraft]=useState<Draft>(),[problem,setProblem]=useState<Problem>(),[deleting,setDeleting]=useState<Item>(),[taking,setTaking]=useState(false),[csv,setCsv]=useState<{name:string;bytes:Uint8Array}>();
  const file=useRef<HTMLInputElement>(null),table=useRef<HTMLDivElement>(null),added=useRef(''),acted=useRef<{id:string;icon:string}|undefined>(undefined);
  const {items,typed,moves}=draft??{items:current,typed:new Map<string,string>(),moves:new Map<string,string|null>()};
  const shown=(item:Item)=>typed.get(item.id)??itemName(kind,item,t),nameKeys=items.map(item=>key(shown(item))),codeKeys=items.map(item=>key((item as Rock).code??''));
  const times=(keys:readonly string[])=>{const count=new Map<string,number>();for(const item of keys)count.set(item,(count.get(item)??0)+1);return count;},nameTimes=times(nameKeys),codeTimes=times(codeKeys);
  const wrongName=(index:number)=>!nameKeys[index]||nameTimes.get(nameKeys[index])!>1,wrongCode=(index:number)=>!!codeKeys[index]&&codeTimes.get(codeKeys[index])!>1;
  const clash=rocks?items.findIndex((_,index)=>wrongCode(index)):-1,unnamed=items.some((_,index)=>wrongName(index)),moved=!!draft&&draft.base!==current&&!sameList(kind,draft.base,current);
  const put=(patch:Partial<Draft>)=>{setProblem(undefined);setDraft(previous=>({...previous??{base:current,items,typed,moves},...patch}));};
  const change=(id:string,patch:Partial<Rock>&Partial<Unit>)=>put({items:items.map(item=>item.id===id?{...item,...patch} as Item:item)});
  const leave=()=>!draft||window.confirm(t('The list is not saved. Discard the changes?'));
  /** The list as it will be stored. A name that was not touched follows the language. */
  const settled=()=>items.map((item):Item=>{
    const name=typed.has(item.id)?typed.get(item.id)!.trim():item.name,own={...item,name:isInitialItem(kind,item.id)&&name===itemName(kind,{...item,name:''},t)?'':name};
    if(!rocks)return {...own,index:(item as Unit).index.trim(),note:(item as Unit).note.trim()} as Unit;
    const {code,...rest}=own as Rock;
    return {...rest,...code?.trim()&&{code:code.trim()}};
  });
  // A moved row or a button that goes off would drop the focus to the page.
  useEffect(()=>{
    if(!acted.current)return;
    const {id,icon}=acted.current,row=table.current?.querySelector(`[data-item="${id}"]`);
    acted.current=undefined;
    const target=row?.querySelector<HTMLElement>(`[data-act="${icon}"]:not(:disabled)`)??row?.querySelector<HTMLElement>('input[data-name]')??table.current;
    target?.focus();
  });
  useEffect(()=>{
    if(!added.current)return;
    const row=table.current?.querySelector<HTMLInputElement>(`[data-item="${added.current}"] input[data-name]`);
    added.current='';
    row?.scrollIntoView({block:'nearest'});row?.focus({preventScroll:true});
  });

  /** Places of the project that use an entry, also after replacements that wait for saving. */
  const now=(id:string|null)=>id===null?null:moves.get(id)===undefined?id:moves.get(id)!;
  const uses=(id:string):string[]=>scope==='set'?[]:rocks?layerings.flatMap(layering=>{const count=layering.beds.filter(({rock})=>now(rock)===id).length;return count?[`${wellName(layering.logId)}, ${layeringName(layering,t)}: ${count.toLocaleString(language)}`]:[];})
    :strata.flatMap(({logId,tops})=>tops.some(({unit})=>now(unit)===id)?[wellName(logId)]:[]);
  /** A well has one top of a horizon, so a horizon that stands beside the deleted one in a well cannot take its place. */
  const taken=(id:string,instead:string)=>!rocks&&strata.some(({tops})=>{const units=tops.map(({unit})=>now(unit));return units.includes(id)&&units.includes(instead);});
  const without=(list:readonly Item[],id:string)=>rocks?list.filter(item=>item.id!==id):dropUnit(list as readonly Unit[],id);
  function remove(item:Item,instead?:string|null){
    const next=new Map(moves);
    if(instead!==undefined){for(const [id,target] of next)if(target===item.id)next.set(id,instead);next.set(item.id,instead);}
    acted.current={id:item.id,icon:''};
    put({items:without(items,item.id),moves:next});
    setDeleting(undefined);
  }
  function insert(index:number){
    const shared={name:'',color:items[index-1]?.color??'#c9d3dc'},id=(rocks?'rock-':'unit-')+crypto.randomUUID(),above=items[index-1] as Unit|undefined;
    added.current=id;
    if(rocks)put({items:[...items,{...shared,id,color:'#c9d3dc',pattern:'solid'}],typed:new Map(typed).set(id,'')});
    else{
      const unit:Unit={...shared,id,index:'',note:'',...above?.parent&&{parent:above.parent}},list=[...items.slice(0,index),unit,...items.slice(index)] as Unit[];
      put({items:nestUnit(list,id,unit.parent??''),typed:new Map(typed).set(id,'')});
    }
  }
  function save(){
    const list=settled();
    if(scope==='set'){
      try{if(!store.change(set!.id,set=>saveList(set,kind,list as Lists[typeof kind])))return;}catch(error){setProblem(problemOf(error));return;}
    }else if(rocks)saveRocks(list as Rock[],moves);else saveUnits(list as Unit[],moves);
    setDraft(undefined);setProblem(undefined);done?.();
  }
  async function attempt(action:()=>Promise<void>){
    setProblem(undefined);
    try{await action();}catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))setProblem(problemOf(error));}
  }
  const open=(chosen:File)=>attempt(async()=>{
    if(chosen.size>maxSetBytes)throw new SetError('The dictionary file is larger than 5 MB.');
    setCsv({name:chosen.name,bytes:new Uint8Array(await chosen.arrayBuffer())});
  });
  const write=()=>attempt(async()=>{
    const target=await chooseSaveTarget(t(words.title)+'.csv','text/csv;charset=utf-8');
    await copyFile(new Blob([listCsv(kind,current as Lists[typeof kind],t)],{type:'text/csv;charset=utf-8'}),await target.open());
  });
  const named=(text:string,item:Item,index:number)=>t(text)+': '+(shown(item)||String(index+1)),levels=useMemo(()=>rocks?undefined:levelsOf(items as readonly Unit[]),[items,rocks]);
  const nameCell=(item:Item,index:number)=><input data-name aria-label={named('Name',item,index)} value={shown(item)} maxLength={maxItemName} aria-invalid={wrongName(index)} onChange={event=>put({typed:new Map(typed).set(item.id,event.target.value)})}/>;
  const colorCell=(item:Item,index:number)=><input type="color" aria-label={named('Color',item,index)} value={item.color} onChange={event=>change(item.id,{color:event.target.value})}/>;
  const bin=(item:Item)=><Button small minimal icon="trash" title={t('Delete')} aria-label={fillMessage(t('Delete: {name}'),{name:shown(item)||String(items.indexOf(item)+1)})} onClick={()=>{if(uses(item.id).length)setDeleting(item);else remove(item);}}/>;
  const nameOf=(id:string|undefined)=>{const item=items.find(item=>item.id===id);return item?shown(item):'';};

  return <form className="list-editor" onSubmit={event=>{event.preventDefault();if(draft&&!unnamed&&clash<0&&!moved)save();else if(!draft)done?.();}}>
    <div className="list-tools">
      <label>{t('List')}<select aria-label={t('List')+': '+t(words.title)} value={scope} disabled={!set} onChange={event=>{const next=event.target.value as Scope;if(leave()){setDraft(undefined);setProblem(undefined);setWanted(next);}}}>
        <option value="project">{t('of the project')}</option>{set&&<option value="set">{fillMessage(t('of the set “{name}”'),{name:set.name})}</option>}</select></label>
      {set&&<Button small onClick={()=>setTaking(true)}>{t(scope==='set'?'Take from the project…':'Take from the set…')}</Button>}
      <Button small onClick={()=>file.current?.click()}>{t('Load from CSV')}</Button>
      <Button small disabled={!!draft||!current.length} onClick={()=>void write()}>{t('Save as CSV')}</Button>
      {scope==='project'&&<Button small icon="undo" disabled={!canUndoLists||!!draft} title={t('Take back the last change of rocks or horizons')} onClick={()=>setProblem(undoLists()?undefined:{text:'Beds or tops already use what this step added. Give them another entry first.'})}>{t('Undo the change')}</Button>}
      <input ref={file} type="file" hidden accept=".csv,.tsv,text/csv" aria-label={t('CSV')+': '+t(words.title)} onChange={event=>{const [chosen]=event.target.files??[];if(chosen)void open(chosen);event.target.value='';}}/>
    </div>
    <p className="note">{t(scope==='set'?'New projects start with this list. Open and saved projects keep their own.':'The list belongs to the project and acts in every well. Changes do not reach the set.')}{!rocks&&' '+t('From young to old. Put local formations between the units of the scale, or inside them.')}</p>
    {problem&&<Callout compact intent="danger" role="alert">{fillMessage(t(problem.text),problem.values)}</Callout>}
    {moved&&<Callout compact intent="warning" role="alert">{t('This list was changed elsewhere while you were editing it.')} <Button small onClick={()=>{setDraft(undefined);setProblem(undefined);}}>{t('Show the present list')}</Button></Callout>}
    <div className="dictionary-table list-table" ref={table} tabIndex={0} role="region" aria-label={t(words.title)}><table>
      <thead>{rocks?<tr><th scope="col" aria-label={t('Sign')}/><th scope="col">{t('Code')}</th><th scope="col">{t('Name')}</th><th scope="col">{t('Color')}</th><th scope="col">{t('Pattern')}</th><th aria-label={t('Actions')}/></tr>
        :<tr><th scope="col">{t('Index')}</th><th scope="col">{t('Name')}</th><th scope="col">{t('Inside')}</th><th scope="col">{t('Color')}</th><th scope="col">{t('Note')}</th><th aria-label={t('Actions')}/></tr>}</thead>
      <tbody>{items.map((item,index)=>{
        if(rocks){
          const rock=item as Rock;
          return <tr key={item.id} data-item={item.id}><td><Swatch rock={rock}/></td>
            <td><input className="list-short" aria-label={named('Code',item,index)} value={rock.code??''} maxLength={maxCode} aria-invalid={wrongCode(index)} onChange={event=>change(item.id,{code:event.target.value})}/></td>
            <td>{nameCell(item,index)}</td><td>{colorCell(item,index)}</td>
            <td><select aria-label={named('Pattern',item,index)} value={rock.pattern} onChange={event=>change(item.id,{pattern:event.target.value as Pattern})}>{Object.entries(patterns).map(([id,name])=><option key={id} value={id}>{t(name)}</option>)}</select></td>
            <td>{bin(item)}</td></tr>;
        }
        const unit=item as Unit,units=items as readonly Unit[],younger=neighbourOf(units,unit.id,-1),older=neighbourOf(units,unit.id,1);
        const act=(icon:'arrow-up'|'arrow-down'|'arrow-right'|'arrow-left'|'plus',text:string,disabled:boolean,run:()=>void)=><Button small minimal icon={icon} disabled={disabled} title={t(text)} aria-label={named(text,item,index)} data-act={icon} onClick={()=>{if(icon!=='plus')acted.current={id:item.id,icon};run();}}/>;
        return <tr key={item.id} data-item={item.id} data-level={levels!.get(item.id)}><td><input className="list-short" aria-label={named('Index',item,index)} value={unit.index} maxLength={maxCode} onChange={event=>change(item.id,{index:event.target.value})}/></td>
          <td style={{paddingLeft:6+Math.min(6,levels!.get(item.id)!)*18}}>{nameCell(item,index)}</td><td className="note">{nameOf(unit.parent)}</td><td>{colorCell(item,index)}</td>
          <td><input aria-label={named('Note',item,index)} value={unit.note} maxLength={maxNote} onChange={event=>change(item.id,{note:event.target.value})}/></td>
          <td className="list-actions">{act('arrow-up','Younger',!younger,()=>put({items:swapUnits(units,unit.id,-1)}))}{act('arrow-down','Older',!older,()=>put({items:swapUnits(units,unit.id,1)}))}
            {act('arrow-left','Take out of its parent',!unit.parent,()=>put({items:nestUnit(units,unit.id,units.find(({id})=>id===unit.parent)?.parent??'')}))}
            {act('arrow-right','Put inside the horizon above',!younger,()=>put({items:nestUnit(units,unit.id,younger!.id)}))}
            {act('plus','Add a horizon below',false,()=>insert(index+1))}{bin(item)}</td></tr>;
      })}</tbody></table></div>
    {(rocks||!items.length)&&<Button small icon="plus" onClick={()=>insert(0)}>{t(words.add)}</Button>}
    {unnamed&&<p role="alert">{t(words.unnamed)}</p>}
    {clash>=0&&<p role="alert">{fillMessage(t('The code “{code}” belongs to two rocks: “{name}” and “{other}”.'),{code:(items[clash] as Rock).code!,name:shown(items[clash]),other:shown(items[codeKeys.lastIndexOf(codeKeys[clash])])})}</p>}
    <div className="dictionary-buttons"><Button type="submit" intent="primary" disabled={!draft||unnamed||clash>=0||moved}>{t('Save')}</Button><Button disabled={!draft&&!done} onClick={()=>{setDraft(undefined);setProblem(undefined);done?.();}}>{t('Cancel')}</Button>
      {draft&&<span className="note" role="status">{t('The list is not saved yet.')}</span>}</div>
    {deleting&&<ReplaceDialog kind={kind} name={shown(deleting)} uses={uses(deleting.id)} choices={items.filter(item=>item.id!==deleting.id).map(item=>({id:item.id,name:shown(item),blocked:taken(deleting.id,item.id)}))} close={()=>setDeleting(undefined)} choose={instead=>remove(deleting,instead)}/>}
    {taking&&<TakeDialog kind={kind} present={settled()} other={other} fromSet={scope==='project'} used={id=>uses(id).length>0} close={()=>setTaking(false)} take={chosen=>{
      let list:readonly Item[]=takeItems(kind,settled() as Lists[typeof kind],other as Lists[typeof kind],chosen);
      for(const {id} of settled())if(chosen.has(id)&&!other.some(item=>item.id===id))list=without(list,id);
      put({items:list,typed:new Map()});setTaking(false);
    }}/>}
    {csv&&<ListCsvDialog kind={kind} name={csv.name} bytes={csv.bytes} present={settled()} close={()=>setCsv(undefined)} load={list=>{put({items:list,typed:new Map()});setCsv(undefined);}}/>}
  </form>;
}

/** The editor over the tracks, so that the place on them is not lost. */
export function ListDialog({kind,wellName,close}:{kind:ListKind;wellName:(logId:string)=>string;close:()=>void}){
  const {t}=useLanguage();
  return <Dialog isOpen onClose={close} canOutsideClickClose={false} title={t(texts[kind].project)} className="list-dialog"><ListSection kind={kind} wellName={wellName} done={close}/></Dialog>;
}
