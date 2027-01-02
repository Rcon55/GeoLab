import {useMemo,useState} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import russian from '../ru';
import {patterns} from '../picking/layering';
import {Swatch} from '../picking/RockList';
import {differences,itemName} from './lists';
import type {ListDifference,ListKind,Lists,Rock,Unit} from './lists';
import {listColumns,reviewList} from './listCsv';
import type {ListReview,ListRow} from './listCsv';
import {problemOf} from './set';
import type {Problem} from './set';

type Item=Rock|Unit;
const labels={code:'Code',name:'Name',color:'Color',pattern:'Pattern',index:'Index',parent:'Inside',note:'Note'} as const;
const Sign=({kind,item}:{kind:ListKind;item:Item})=>kind==='rocks'?<Swatch rock={item as Rock}/>:<span className="strata-swatch" aria-hidden style={{backgroundColor:item.color}}/>;

/** An entry that the project uses leaves only with an answer about the places that use it. */
export function ReplaceDialog({kind,name,uses,choices,close,choose}:{kind:ListKind;name:string;/** Names of these places. */uses:readonly string[];
  choices:readonly {id:string;name:string;/** Some well has both horizons. */blocked:boolean}[];close:()=>void;/** Null leaves the places empty. */choose:(id:string|null)=>void}){
  const {t}=useLanguage(),[answer,setAnswer]=useState(''),blocked=choices.some(item=>item.blocked),rocks=kind==='rocks';
  return <Dialog isOpen onClose={close} title={fillMessage(t('Delete: {name}'),{name})} className="list-dialog-small"><DialogBody>
    <p>{fillMessage(t(rocks?'Beds use the rock “{name}”:':'“{name}” has tops in these wells:'),{name})}</p><ul>{uses.slice(0,20).map(item=><li key={item}>{item}</li>)}{uses.length>20&&<li>…</li>}</ul>
    <label className="list-answer">{t('Replace with')}<select value={answer} onChange={event=>setAnswer(event.target.value)}><option value="">{t('Choose…')}</option>
      <option value="none">{t(rocks?'Leave these beds without a rock':'Delete these tops')}</option>{choices.map(item=><option key={item.id} value={'id:'+item.id} disabled={item.blocked}>{item.name}</option>)}</select></label>
    {blocked&&<p className="note">{t('A horizon that is already marked in the same well cannot take the place: a well has one top of a horizon.')}</p>}</DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button intent="primary" disabled={!answer} onClick={()=>choose(answer==='none'?null:answer.slice(3))}>{t('Delete')}</Button></>}/></Dialog>;
}

const ways:Record<ListDifference['way'],string>={new:'will be added',changed:'will change',gone:'will be deleted',order:'will change'};
/** Differences of another list. Only the chosen ones come. */
export function TakeDialog({kind,present,other,fromSet,used,close,take}:{kind:ListKind;present:readonly Item[];other:readonly Item[];/** Otherwise from the project. */fromSet:boolean;/** The project uses the entry. */used:(id:string)=>boolean;close:()=>void;take:(chosen:ReadonlySet<string>)=>void}){
  const {t}=useLanguage(),found=useMemo(()=>differences(kind,present as Lists[typeof kind],other as Lists[typeof kind]),[kind,present,other]);
  const [chosen,setChosen]=useState<ReadonlySet<string>>(()=>new Set(found.flatMap(({id,way})=>way==='new'?[id]:[])));
  const mine=new Map(present.map(item=>[item.id,item])),theirs=new Map(other.map(item=>[item.id,item])),toggle=(id:string)=>setChosen(previous=>{const next=new Set(previous);if(!next.delete(id))next.add(id);return next;});
  const value=(item:Item,column:keyof typeof labels,list:ReadonlyMap<string,Item>)=>{
    if(column==='name')return itemName(kind,item,t);
    if(column==='parent'){const parent=list.get((item as Unit).parent??'');return parent?itemName(kind,parent,t):'';}
    const text=String((item as Record<string,unknown>)[column]??'');
    return column==='pattern'?t(patterns[text as keyof typeof patterns]):text;
  };
  const changes=(id:string)=>{const a=mine.get(id)!,b=theirs.get(id)!;return listColumns[kind].flatMap(column=>{const [from,to]=[value(a,column,mine),value(b,column,theirs)];return from===to?[]:[`${t(labels[column])}: ${from||'—'} → ${to||'—'}`];}).join('; ');};
  const free=found.filter(({id,way})=>way!=='gone'||!used(id));
  return <Dialog isOpen onClose={close} className="dictionary-review" title={t(fromSet?'Take from the set':'Take from the project')}><DialogBody>
    {!found.length?<p role="status">{t('The lists are the same.')}</p>:<>
      <p>{t('Choose what comes to the list. It changes when you save it.')}{kind==='horizons'&&' '+t('A new horizon brings its parents.')}</p>
      <p><Button small onClick={()=>setChosen(new Set(free.map(({id})=>id)))}>{t('Choose all')}</Button> <Button small onClick={()=>setChosen(new Set())}>{t('Clear the choice')}</Button></p>
      <div className="dictionary-table" tabIndex={0} role="region" aria-label={t('Differences')}><table><thead><tr><th aria-label={t('Take')}/><th scope="col">{t('Name')}</th><th scope="col">{t('Difference')}</th><th scope="col">{t('What happens')}</th></tr></thead>
        <tbody>{found.map(({id,way})=>{
          const item=theirs.get(id)??mine.get(id),name=item?itemName(kind,item,t):t('Order of horizons'),kept=way==='gone'&&used(id);
          return <tr key={way+id}><td><input type="checkbox" aria-label={t('Take')+': '+name} disabled={kept} checked={chosen.has(id)} onChange={()=>toggle(id)}/></td>
            <td>{item&&<><Sign kind={kind} item={item}/> </>}{name}</td><td>{way==='changed'?changes(id):way==='new'?t(fromSet?'only in the set':'only in the project'):way==='gone'?t(fromSet?'only in the project':'only in the set'):t('Another order of ages')}</td>
            <td>{kept?t('stays: the project uses it'):t(ways[way])}</td></tr>;
        })}</tbody></table></div></>}</DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button intent="primary" disabled={!chosen.size} onClick={()=>take(chosen)}>{t('Take')}</Button></>}/></Dialog>;
}

const statuses:Record<ListRow['status'],string>={new:'new',changed:'with changes',same:'the same',error:'error'};
export function ListCsvDialog({kind,name,bytes,present,close,load}:{kind:ListKind;name:string;bytes:Uint8Array;present:readonly Item[];close:()=>void;load:(list:readonly Item[])=>void}){
  const {t,language}=useLanguage(),[start]=useState(present);
  const result=useMemo(():{review:ListReview}|{problem:Problem}=>{
    try{return {review:reviewList(kind,start as Lists[typeof kind],bytes,[label=>russian[label]??label])};}catch(error){return {problem:problemOf(error)};}
  },[bytes,kind,start]);
  const rows='review' in result?result.review.rows:[],count=(status:ListRow['status'])=>rows.filter(row=>row.status===status).length,ready=count('new')+count('changed');
  return <Dialog isOpen onClose={close} className="dictionary-review" title={t('Check the list')+': '+name}><DialogBody>
    {'problem' in result?<p role="alert">{fillMessage(t(result.problem.text),result.problem.values)}</p>:<>
      <p role="status">{(Object.keys(statuses) as ListRow['status'][]).map(status=>t(statuses[status])+': '+count(status).toLocaleString(language)).join(' · ')}</p>
      {count('error')>0&&<p>{t('Rows with errors will not be loaded. Fix them in the file, or load the others now.')}</p>}
      {result.review.ignored.length>0&&<p className="note">{t('Columns that are not loaded')}: {result.review.ignored.join(', ')}</p>}
      <div className="dictionary-table" tabIndex={0} role="region" aria-label={t('Rows of the file')}><table><thead><tr><th scope="col">{t('Row')}</th>{listColumns[kind].map(column=><th scope="col" key={column}>{t(labels[column])}</th>)}<th scope="col">{t('Check')}</th></tr></thead>
        <tbody>{[...rows].sort((a,b)=>Number(b.status==='error')-Number(a.status==='error')||a.row-b.row).slice(0,500).map(row=><tr key={row.row}><td>{row.row}</td>{row.cells.map((cell,index)=><td key={index}>{cell}</td>)}
          <td className={row.status==='error'?'dictionary-error':undefined}>{row.status==='error'?fillMessage(t(row.message),row.values):row.status==='changed'?t('changes')+': '+row.columns.map(column=>t(labels[column]).toLocaleLowerCase()).join(', '):t(row.status==='new'?'will be added':'already in the list')}</td></tr>)}</tbody></table></div>
      {rows.length>500&&<p className="note">{fillMessage(t('Showing the first {count}.'),{count:500})}</p>}</>}</DialogBody>
    <DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button intent="primary" disabled={!ready} onClick={()=>{if('review' in result)load(result.review.next);}}>{fillMessage(t('Load rows: {count}'),{count:ready})}</Button></>}/></Dialog>;
}
