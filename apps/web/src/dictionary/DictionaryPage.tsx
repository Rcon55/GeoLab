import {useEffect,useId,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Button,Callout,Dialog,DialogBody,DialogFooter,FormGroup} from '@blueprintjs/core';
import {dictionary,isOwnQuantity,ownQuantityId,baseQuantity,quantityDimensions,quantityGroups,quantityOf,unitCodes,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {chooseSaveTarget,copyFile} from '../adapters/browserFiles';
import {fillMessage,useLanguage} from '../i18n';
import russian from '../ru';
import type {LogSource} from '../logs/logSource';
import {addMnemonic,entryState,freeName,freshSet,groupOf,maxMnemonic,maxName,nameKey,readSetText,maxSetBytes,problemOf,removeMnemonic,removeQuantity,restoreEntry,sameMnemonic,saveQuantity,showIn,SetError,setExtension,writeSet} from './set';
import type {DictionarySet,Mnemonic,OwnQuantity,Problem} from './set';
import {mnemonicsCsv} from './csv';
import {groupName,useDictionary,useQuantities,useUnits} from './quantities';
import {dictionaryStore as store} from './store';
import {CsvDialog,SetFileDialog} from './ReviewDialogs';
import FileCheck from './FileCheck';
import UnitsSection from './UnitsSection';
import {ListSection} from './ListSection';
import './dictionary.css';

const places=[['dictionary-quantities','Quantities and mnemonics'],['dictionary-units','Units'],['dictionary-rocks','Lithology'],['dictionary-horizons','Stratigraphy'],['dictionary-check','Check on an open LAS file']] as const;
/** A quantity in the form. Its dimension and base are fixed once it exists. */
type Draft={id?:string;name:string;group:string;dimension:string;base:string};
const fileName=(name:string)=>name.replace(/[\\/:*?"<>|]/g,'_').slice(0,80);
async function save(name:string,type:string,text:string){
  const target=await chooseSaveTarget(name,type);
  await copyFile(new Blob([text],{type}),await target.open());
}

/** Own names and quantities of a person or a company next to the built-in ones. */
export default function DictionaryPage({logs,used,usedUnits,rename}:{logs:readonly LogSource[];/** Codes of own units in the open data. */usedUnits:ReadonlySet<string>;/** Own quantities of the open data. */used:readonly OwnQuantity[];/** Gives the open data the name and the group from the set. */rename:(quantity:OwnQuantity)=>void}){
  const {t,language}=useLanguage(),{sets,active,kept,conflict,undo,ready}=useDictionary(),{nameOf}=useQuantities();
  const stored=sets.find(({set})=>set.id===active),set=stored?.set;
  const [find,setFind]=useState(''),[chosen,setChosen]=useState('gamma_ray_gapi'),[draft,setDraft]=useState<Draft>();
  const [problem,setProblem]=useState<Problem>(),[naming,setNaming]=useState<{action:'new'|'rename'|'copy';name:string}>();
  const [loaded,setLoaded]=useState<DictionarySet>(),[table,setTable]=useState<{name:string;bytes:Uint8Array}>();
  /** A saved quantity takes the focus that the form had. */
  const arrived=useRef(false),list=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!arrived.current||draft)return;
    arrived.current=false;
    const row=list.current?.querySelector<HTMLElement>('[aria-current]');
    row?.scrollIntoView({block:'nearest'});row?.focus({preventScroll:true});
  });
  const setFile=useRef<HTMLInputElement>(null),csvFile=useRef<HTMLInputElement>(null);
  // A form lower on the page can be the one that is wrong.
  const alert=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(problem)alert.current?.scrollIntoView({block:'nearest'});},[problem]);
  const setNames=sets.map(({set})=>set.name);
  const own=set?.quantities??[];
  const name=(id:string)=>own.find(item=>item.id===id)?.name??nameOf(id);
  const exists=!isOwnQuantity(chosen)||own.some(item=>item.id===chosen),shown=exists?chosen:'gamma_ray_gapi';
  const before=draft?.id?own.find(item=>item.id===draft.id):undefined;
  const dirty=!!draft&&(before?draft.name!==before.name||draft.group!==groupName(before.group,t)&&groupOf(draft.group,t)!==before.group:!!draft.name.trim());

  /** Runs an edit and says what is wrong with it. */
  function edit(action:(set:DictionarySet)=>DictionarySet){
    setProblem(undefined);
    try{return set?store.change(set.id,action):false;}
    catch(error){setProblem(problemOf(error));return false;}
  }
  async function file(action:()=>Promise<void>){
    setProblem(undefined);
    try{await action();}catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))setProblem(problemOf(error));}
  }
  const leaveDraft=()=>!dirty||window.confirm(t('The quantity is not saved. Discard the changes?'));
  function show(id:string){
    if(id===shown&&!draft||!leaveDraft())return;
    setChosen(id);setDraft(undefined);setProblem(undefined);
  }
  function useSet(id:string){
    if(!leaveDraft())return;
    setDraft(undefined);setProblem(undefined);store.choose(id||undefined);
  }
  function remove(){
    if(!set||!window.confirm(fillMessage(t(stored!.unfiled?'Delete the dictionary “{name}”? Its last changes are not saved to a file. Open data stay as they are.':'Delete the dictionary “{name}”? Open data stay as they are.'),{name:set.name})))return;
    setDraft(undefined);store.remove(set.id);
  }
  const saveSet=()=>file(async()=>{
    if(!set)return;
    await save(fileName(set.name)+setExtension,'application/json',JSON.stringify(writeSet(set),null,1)+'\n');
    store.filed(set.id,set);
  });
  const openSet=(chosen:File)=>file(async()=>{
    if(chosen.size>maxSetBytes)throw new SetError('The dictionary file is larger than 5 MB.');
    setLoaded(readSetText(await chosen.text()));
  });
  const openTable=(chosen:File)=>file(async()=>{
    if(chosen.size>maxSetBytes)throw new SetError('The dictionary file is larger than 5 MB.');
    setTable({name:chosen.name,bytes:new Uint8Array(await chosen.arrayBuffer())});
  });

  const groups=useMemo(()=>{
    const wanted=nameKey(find),result=new Map<string,string[]>(Object.keys(quantityGroups).map(group=>[group,[]]));
    const names=new Map<string,string[]>();
    for(const item of set?.mnemonics??[])names.set(item.quantity,[...names.get(item.quantity)??[],item.name]);
    const add=(id:string,label:string,group:string)=>{
      const entry=dictionary[id];
      if(wanted&&![label,...entry?.las??[],...entry?.headers??[],...entry?.symbols??[],...names.get(id)??[]].some(text=>nameKey(text).includes(wanted)))return;
      result.set(group,[...result.get(group)??[],id]);
    };
    for(const [id,{label,group}] of Object.entries(dictionary))add(id,t(label),group);
    for(const {id,name,group} of set?.quantities??[])add(id,name,group);
    return [...result].filter(([,ids])=>ids.length);
  },[find,set,t]);
  const count=groups.reduce((sum,[,ids])=>sum+ids.length,0);
  const ownNames=(id:string)=>set?.mnemonics.filter(item=>item.quantity===id)??[];
  const states={'built-in':t('built-in'),changed:t('changed'),own:t('own')};
  const differs=used.filter(item=>{const mine=own.find(({id})=>id===item.id);return mine&&(mine.name!==item.name||mine.group!==item.group);});

  return <section className="panel dictionary" aria-labelledby="dictionary-heading">
    <div className="dictionary-head"><h2 id="dictionary-heading">{t('Dictionaries')}</h2>
      <label>{t('Set')}<select aria-label={t('Set')} value={active??''} disabled={!ready} onChange={event=>useSet(event.target.value)}>
        <option value="">{t('Built-in dictionary')}</option>{sets.map(({set,unfiled})=><option key={set.id} value={set.id}>{set.name}{unfiled?' *':''}</option>)}</select></label>
      <div className="dictionary-actions">
        <Button small icon="plus" disabled={!ready} onClick={()=>setNaming({action:'new',name:freeName(t('My set'),setNames)})}>{t('New set')}</Button>
        <Button small disabled={!set} onClick={()=>setNaming({action:'rename',name:set!.name})}>{t('Rename')}</Button>
        <Button small disabled={!set} onClick={()=>setNaming({action:'copy',name:freeName(set!.name,setNames)})}>{t('Copy')}</Button>
        <Button small disabled={!set} onClick={remove}>{t('Delete')}</Button>
        <Button small icon="floppy-disk" disabled={!set} onClick={()=>void saveSet()}>{t('Save to a file')}</Button>
        <Button small icon="folder-open" disabled={!ready} onClick={()=>setFile.current?.click()}>{t('Load from a file')}</Button>
        <Button small icon="undo" disabled={!undo||!!conflict} title={undo?t(undo==='deletion'?'Bring back the deleted set':'Take back the last change of the set'):undefined} onClick={()=>{if(leaveDraft()){setDraft(undefined);setProblem(undefined);store.undo();}}}>{t('Undo')}</Button>
      </div>
      <input ref={setFile} type="file" hidden accept=".json,application/json" aria-label={t('Dictionary file')} onChange={event=>{const [chosen]=event.target.files??[];if(chosen)void openSet(chosen);event.target.value='';}}/>
      <input ref={csvFile} type="file" hidden accept=".csv,.tsv,text/csv" aria-label={t('CSV with mnemonics')} onChange={event=>{const [chosen]=event.target.files??[];if(chosen)void openTable(chosen);event.target.value='';}}/>
    </div>
    <p className="note">{t('GeoLab suggests quantities at import by these names. Changing a set does not change open data, projects or results.')}{' '}
      {set&&(kept?t(stored!.unfiled?'Stored in this browser, and the last changes are not in a file yet.':'Stored in this browser and in a file.'):'')}</p>
    {!kept&&<Callout compact intent="warning">{t('This browser does not keep sets. They live until the tab closes, so save the set to a file.')}</Callout>}
    {conflict&&<Callout intent="warning" title={t('Another tab has a newer version of this set')}><p>{t('Your last change is not saved, and the other version is intact.')}</p>
      <Button small intent="primary" onClick={()=>void file(()=>store.resolve())}>{t('Read again')}</Button>{' '}
      {sets.some(({set})=>set.id===conflict)&&<Button small onClick={()=>void file(()=>store.resolve(mine=>({...mine,id:crypto.randomUUID(),name:freeName(mine.name,setNames)})))}>{t('Keep mine as another set')}</Button>}</Callout>}
    {problem&&<div ref={alert}><Callout compact intent="danger" role="alert">{fillMessage(t(problem.text),problem.values)}</Callout></div>}
    {differs.map(item=><Callout compact key={item.id}>{fillMessage(t('Open data call this quantity “{name}”, and the set “{other}”.'),{name:item.name,other:name(item.id)})}{' '}
      <Button small onClick={()=>rename(own.find(({id})=>id===item.id)!)}>{t('Use the name of the set')}</Button></Callout>)}
    <nav className="dictionary-places" aria-label={t('Parts of the dictionary')}>{places.map(([id,label])=><Button key={id} small minimal onClick={()=>{const heading=document.getElementById(id);heading?.scrollIntoView({block:'start'});heading?.focus({preventScroll:true});}}>{t(label)}</Button>)}</nav>
    <h3 id="dictionary-quantities" tabIndex={-1} className="dictionary-part">{t('Quantities and mnemonics')}</h3>
    <div className="dictionary-body">
      <div className="dictionary-list">
        <div className="dictionary-search"><input type="search" value={find} aria-label={t('Quantity or mnemonic')} placeholder={t('Quantity or mnemonic')} onChange={event=>setFind(event.target.value)}/>
          <span className="note" role="status">{t('Quantities')}: {count.toLocaleString(language)}</span>
          <Button small icon="plus" disabled={!set||!!conflict} onClick={()=>{if(leaveDraft()){setProblem(undefined);setDraft({name:'',group:'',dimension:'fraction',base:''});}}}>{t('New quantity')}</Button></div>
        <div className="dictionary-table" ref={list} tabIndex={0} role="region" aria-label={t('Quantities')}><table><thead><tr><th scope="col">{t('Quantity')}</th><th scope="col">{t('Mnemonics')}</th><th scope="col">{t('Unit')}</th><th scope="col">{t('Entry')}</th></tr></thead>
          {groups.map(([group,ids])=><tbody key={group}><tr className="dictionary-group"><th scope="rowgroup" colSpan={4}>{groupName(group,t)}</th></tr>
            {ids.map(id=>{const state=entryState(set,id),mine=ownNames(id);return <tr key={id} className={!draft&&id===shown||draft?.id===id?'dictionary-chosen':undefined}>
              <td><button type="button" className="dictionary-pick" aria-current={id===shown&&!draft||draft?.id===id||undefined} onClick={()=>show(id)}>{name(id)}</button></td>
              <td>{mine.map(item=><strong key={item.name+item.unit}>{item.name} </strong>)}<span>{dictionary[id]?.las?.slice(0,6).map(item=>item.toUpperCase()).join(', ')}{(dictionary[id]?.las?.length??0)>6&&'…'}</span></td>
              <td>{unitCodes(id)[0]}</td><td className={'dictionary-'+state}>{states[state]}</td></tr>;})}</tbody>)}
        </table>{!count&&<p className="note" role="status">{t('Nothing found.')}</p>}</div>
      </div>
      <div className="dictionary-side">{draft?<QuantityForm draft={draft} change={setDraft} groups={own.map(item=>item.group)} cancel={()=>{setDraft(undefined);setProblem(undefined);}}
          save={()=>{
            const id=draft.id??ownQuantityId(draft.dimension,draft.base,crypto.randomUUID()),key=nameKey(draft.name);
            if(Object.values(dictionary).some(({label})=>nameKey(label)===key||nameKey(russian[label]??'')===key)){setProblem({text:'A built-in quantity has this name. Choose another one.'});return;}
            if(edit(set=>saveQuantity(set,{id,name:draft.name,group:groupOf(draft.group,t)}))){arrived.current=true;setDraft(undefined);setChosen(id);}
          }}/>
        :<Entry key={shown} id={shown} name={name(shown)} set={set} locked={!!conflict} edit={edit} createSet={()=>setNaming({action:'new',name:freeName(t('My set'),setNames)})}
          change={()=>{const item=own.find(({id})=>id===shown)!;setProblem(undefined);setDraft({id:shown,name:item.name,group:groupName(item.group,t),dimension:quantityOf(shown)!.dimension,base:baseQuantity(shown)===shown?'':baseQuantity(shown)});}}
          remove={()=>{const names=ownNames(shown).length;if(window.confirm(fillMessage(t('Delete the quantity “{name}” and its mnemonics: {count}? Open data that use it stay as they are.'),{name:name(shown),count:names})))edit(set=>removeQuantity(set,shown));}}
          restore={()=>{if(window.confirm(fillMessage(t('Take away everything the set adds to “{name}”?'),{name:name(shown)})))edit(set=>restoreEntry(set,shown));}}/>}</div>
    </div>
    <div className="dictionary-csv"><strong>{t('Mnemonics as a table')}</strong>
      <Button small disabled={!set||!!conflict} onClick={()=>csvFile.current?.click()}>{t('Load from CSV')}</Button>
      <Button small disabled={!set?.mnemonics.length} onClick={()=>void file(()=>save(fileName(set!.name)+'.csv','text/csv;charset=utf-8',mnemonicsCsv(set!,name)))}>{t('Save as CSV')}</Button>
      <span className="note">{t('Columns: mnemonic, quantity, unit. The unit can be empty.')}</span></div>
    <UnitsSection set={conflict?undefined:set} used={usedUnits} locked={!!conflict} edit={edit} fail={action=>{setProblem(undefined);try{action();}catch(error){setProblem(problemOf(error));}}}/>
    {(['rocks','horizons'] as const).map(kind=><section key={kind} className="dictionary-lists" aria-labelledby={'dictionary-'+kind}><h3 id={'dictionary-'+kind} tabIndex={-1}>{t(kind==='rocks'?'Lithology':'Stratigraphy')}</h3>
      <ListSection kind={kind} wellName={id=>logs.find(log=>log.id===id)?.name??t('Not in the session')}/></section>)}
    <FileCheck logs={logs} set={conflict?undefined:set} edit={edit}/>
    {naming&&<NameDialog title={t(naming.action==='new'?'New set':naming.action==='copy'?'Copy of the set':'Rename the set')} name={naming.name} taken={naming.action==='rename'?setNames.filter(item=>item!==set?.name):setNames} close={()=>setNaming(undefined)}
      save={name=>{
        if(naming.action==='rename')edit(set=>({...set,name}));
        else if(leaveDraft()){setDraft(undefined);store.create(naming.action==='copy'?{...set!,id:crypto.randomUUID(),name}:freshSet(name));}
        setNaming(undefined);
      }}/>}
    {loaded&&<SetFileDialog file={loaded} sets={sets.map(({set})=>set)} close={()=>setLoaded(undefined)} load={(next,replaces)=>{
      setDraft(undefined);
      if(replaces){store.change(replaces,()=>next,false);store.choose(replaces);}else store.create(next,false);
      setLoaded(undefined);
    }}/>}
    {table&&set&&<CsvDialog name={table.name} bytes={table.bytes} set={set} nameOf={name} close={()=>setTable(undefined)} load={next=>{edit(()=>next);setTable(undefined);}}/>}
  </section>;
}

function Entry({id,name,set,locked,edit,createSet,change,remove,restore}:{
  id:string;name:string;set?:DictionarySet;/** Another tab changed the set. */locked:boolean;edit:(action:(set:DictionarySet)=>DictionarySet)=>boolean;createSet:()=>void;change:()=>void;remove:()=>void;restore:()=>void;
}){
  const {t}=useLanguage(),[typed,setTyped]=useState(''),[unit,setUnit]=useState('');
  const entry=quantityOf(id)!,own=set?.quantities.find(item=>item.id===id),state=entryState(set,id),base=baseQuantity(id),units=unitCodes(id),offered=useUnits()(id),general=set?.display.dimensions[entry.dimension];
  const mine=set?.mnemonics.filter(item=>item.quantity===id)??[];
  const clash=set?.mnemonics.find(item=>nameKey(item.name)===nameKey(typed)&&item.quantity!==id&&quantityOf(item.quantity)?.dimension===entry.dimension&&(item.unit??'')===unit);
  const {nameOf}=useQuantities();
  return <><h3>{name}</h3><dl>
      <dt>{t('Group')}</dt><dd>{groupName(own?.group??entry.group,t)}</dd>
      <dt>{t('Dimension')}</dt><dd>{t(quantityDimensions.find(item=>item.id===entry.dimension)!.label)}</dd>
      {own&&<><dt>{t('Kind of')}</dt><dd>{base===id?t('No built-in quantity'):nameOf(base)}</dd></>}
      <dt>{t('Stored in')}</dt><dd>{units[0]}</dd>
      <dt>{t('Units')}</dt><dd>{offered.map(({label})=>label).join(', ')}</dd>
      {set&&<><dt><label htmlFor="dictionary-shown">{t('Show in')}</label></dt><dd><select id="dictionary-shown" disabled={locked||offered.length<2} value={set.display.quantities[id]??''} onChange={event=>{const unit=event.target.value;edit(set=>showIn(set,'quantities',id,unit));}}>
        <option value="">{t('As its dimension')+(general?': '+unitLabel(general):'')}</option>{offered.map(({code,label})=><option key={code} value={code}>{label}</option>)}</select></dd></>}</dl>
    {own&&<div className="dictionary-buttons"><Button small disabled={locked} onClick={change}>{t('Change')}</Button><Button small disabled={locked} onClick={remove}>{t('Delete')}</Button></div>}
    {!own&&<><h4>{t('Built-in names')}</h4><p className="dictionary-chips">{entry.las?.map(item=><span key={item}>{item.toUpperCase()}</span>)}{entry.headers?.map(item=><span key={'-'+item}>{item}</span>)}</p></>}
    <h4>{t('Own mnemonics')}</h4>
    {mine.length>0?<p className="dictionary-chips">{mine.map(item=><span key={item.name+'\n'+item.unit} className="dictionary-mine">{item.name}{item.unit&&<small>{unitLabel(item.unit)}</small>}
      <button type="button" disabled={locked} aria-label={fillMessage(t('Remove the mnemonic {name}'),{name:item.name})} onClick={()=>edit(set=>removeMnemonic(set,item))}>×</button></span>)}</p>:<p className="note">{t('None yet.')}</p>}
    {set?<form className="dictionary-add" onSubmit={event=>{event.preventDefault();const item:Mnemonic={name:typed.trim(),quantity:id,...unit&&{unit}};if(edit(set=>addMnemonic(set,item))){setTyped('');setUnit('');}}}>
      <label>{t('Name in files')}<input value={typed} maxLength={maxMnemonic} onChange={event=>setTyped(event.target.value)}/></label>
      <label>{t('Only in the unit')}<select value={unit} onChange={event=>setUnit(event.target.value)}><option value="">{t('any')}</option>{offered.map(({code,label})=><option key={code} value={code}>{label}</option>)}</select></label>
      <Button small type="submit" disabled={locked||!typed.trim()||mine.some(item=>sameMnemonic(item,{name:typed,quantity:id,...unit&&{unit}}))}>{t('Add')}</Button>
      {clash&&<p className="note" role="status">{fillMessage(t('The set also gives this name to “{name}”. With both of them nothing will be suggested.'),{name:nameOf(clash.quantity)})}</p>}
    </form>:<p>{t('The built-in dictionary does not change. Create a set to add your own names and quantities.')} <Button small onClick={createSet}>{t('New set')}</Button></p>}
    {state==='changed'&&<Button small disabled={locked} onClick={restore}>{t('Restore the built-in entry')}</Button>}</>;
}

function QuantityForm({draft,change,groups,save,cancel}:{draft:Draft;change:(draft:Draft)=>void;/** Groups of the person. */groups:readonly string[];save:()=>void;cancel:()=>void}){
  const {t}=useLanguage(),list=useId(),first=useRef<HTMLInputElement>(null);
  useEffect(()=>{first.current?.focus();},[]);
  const options=[...new Set([...Object.values(quantityGroups).map(t),...groups.map(group=>groupName(group,t))])];
  return <form className="dictionary-form" onSubmit={event=>{event.preventDefault();save();}}><h3>{t(draft.id?'Change the quantity':'New quantity')}</h3>
    <label>{t('Name')}<input ref={first} required value={draft.name} maxLength={maxName} onChange={event=>change({...draft,name:event.target.value})}/></label>
    <label>{t('Kind of')}<select value={draft.base} disabled={!!draft.id} onChange={event=>{
      const base=event.target.value,entry=dictionary[base];
      change({...draft,base,...entry&&{dimension:entry.dimension,group:draft.group||groupName(entry.group,t)}});
    }}><option value="">{t('No built-in quantity')}</option>{Object.entries(dictionary).map(([id,{label}])=><option key={id} value={id}>{t(label)}</option>)}</select></label>
    <p className="note">{t('Models accept a kind wherever they accept the built-in quantity.')}</p>
    <label>{t('Dimension')}<select value={draft.dimension} disabled={!!draft.id||!!draft.base} onChange={event=>change({...draft,dimension:event.target.value})}>
      {quantityDimensions.map(({id,label,unit})=><option key={id} value={id}>{t(label)}{unit&&', '+unit}</option>)}</select></label>
    {draft.id&&<p className="note">{t('The dimension stays as it was created, so that values keep their meaning.')}</p>}
    <label>{t('Group')}<input required list={list} value={draft.group} maxLength={maxName} onChange={event=>change({...draft,group:event.target.value})}/></label>
    <datalist id={list}>{options.map(option=><option key={option} value={option}/>)}</datalist>
    <div className="dictionary-buttons"><Button type="submit" small intent="primary" disabled={!draft.name.trim()||!draft.group.trim()}>{t('Save')}</Button><Button small onClick={cancel}>{t('Cancel')}</Button></div></form>;
}

function NameDialog({title,name,taken,save,close}:{title:string;name:string;taken:readonly string[];save:(name:string)=>void;close:()=>void}):ReactNode{
  const {t}=useLanguage(),[value,setValue]=useState(name),id=useId(),repeated=taken.some(item=>nameKey(item)===nameKey(value));
  return <Dialog isOpen onClose={close} title={title}><form className="dictionary-name" onSubmit={event=>{event.preventDefault();if(value.trim()&&!repeated)save(value.trim());}}>
    <DialogBody><FormGroup label={t('Name of the set')} labelFor={id} helperText={repeated?<span role="alert">{t('A set with this name exists.')}</span>:undefined}><input id={id} autoFocus className="bp6-input bp6-fill" value={value} maxLength={maxName} onChange={event=>setValue(event.target.value)}/></FormGroup></DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button type="submit" intent="primary" disabled={!value.trim()||repeated}>{t('Save')}</Button></>}/></form></Dialog>;
}
