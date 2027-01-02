import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import type {DepthUnit} from '../../../../src/geolab/las_export.ts';
import {useModelContext} from '../models/useModels';
import {movesAnything} from '../picking/matching';
import CsvFields from '../workspace/CsvFields';
import {defaultCsv,exportName} from '../workspace/csvFormat';
import {useSession} from '../workspace/dataSession';
import {baseSource,readModelSource} from '../workspace/screens';
import {writeDownload} from '../workspace/tableExport';
import {exportCurves,exportLogs,exportedNames,fileUnit,firstChosen,logText} from './logExport';
import type {LogSource} from './logSource';
import './logs.css';

/** Saves curves of a well, both of the file and calculated ones, as LAS or CSV. */
export default function LogExportDialog({source,close}:{source:LogSource;close:()=>void}){
  const {t,language}=useLanguage(),{charts,interpretation}=useSession(),{calculatedLogs,logModelOf}=useModelContext();
  const {depthsM}=source.logs,ends=[depthsM[0],depthsM[depthsM.length-1]].sort((a,b)=>a-b);
  const curves=useMemo(()=>exportCurves(source,calculatedLogs.filter(log=>baseSource(charts,log.id)===source.id).map(log=>({log,outdated:!!logModelOf(readModelSource(log.id)!.model)?.outdated}))),[source,calculatedLogs,charts,logModelOf]);
  const [chosen,setChosen]=useState(()=>firstChosen(curves)),[format,setFormat]=useState<'las'|'csv'>('las'),[unit,setUnit]=useState<DepthUnit>(()=>fileUnit(source)),[csv,setCsv]=useState(()=>defaultCsv(language));
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[writing,setWriting]=useState(false),[problem,setProblem]=useState('');
  const controller=useRef<AbortController>(undefined);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const read=(text:string,empty:number)=>text.trim()?Number(text.replace(',','.')):empty,top=read(from,ends[0]),base=read(to,ends[1]),valid=top<=base;
  const picked=curves.filter(({key})=>chosen.has(key)),names=exportedNames(source.logs,picked),renamed=picked.flatMap(({curve},index)=>curve.name===names[index]?[]:[curve.name+' → '+names[index]]);
  const logs=useMemo(()=>valid&&picked.length?exportLogs(source,picked,top,base):undefined,[source,curves,chosen,top,base]);
  const toggle=(key:string)=>setChosen(previous=>{const next=new Set(previous);if(!next.delete(key))next.add(key);return next;});
  async function save(){
    if(!logs)return;
    const {signal}=controller.current=new AbortController();
    setWriting(true);setProblem('');
    try{
      await writeDownload(exportName(source.name,format),format==='las'?'text/plain;charset=utf-8':'text/csv;charset=utf-8',signal,async write=>{
        for(const part of logText(format,source,logs,picked,unit,csv))await write(part);
      });
      close();
    }catch(error){
      // Closing the save dialog is not a failure.
      if(!(error instanceof DOMException&&error.name==='AbortError'))setProblem(error instanceof Error?error.message:String(error));
      setWriting(false);
    }
  }
  const depth=(value:number)=>String(Math.round(value*1e4)/1e4);
  return <Dialog isOpen onClose={close} title={t('Export well logs')+' · '+source.name} style={{width:680}}><DialogBody>
    <div className="export-fields">
      <label>{t('File format')}<select value={format} onChange={event=>setFormat(event.target.value as 'las'|'csv')}><option value="las">LAS 2.0</option><option value="csv">CSV</option></select></label>
      <label>{t('Depth unit')}<select value={unit} onChange={event=>setUnit(event.target.value as DepthUnit)}><option value="m">{t('Metres')}</option><option value="ft">{t('Feet')}</option></select></label>
      <label>{t('From, m')}<input inputMode="decimal" value={from} placeholder={depth(ends[0])} aria-invalid={!valid} onChange={event=>setFrom(event.target.value)}/></label>
      <label>{t('To, m')}<input inputMode="decimal" value={to} placeholder={depth(ends[1])} aria-invalid={!valid} onChange={event=>setTo(event.target.value)}/></label>
      {format==='csv'&&<CsvFields format={csv} setFormat={setCsv}/>}
    </div>
    <div className="export-choice"><strong>{t('Curves')}: {picked.length} / {curves.length}</strong>
      <Button small onClick={()=>setChosen(new Set(curves.map(({key})=>key)))}>{t('All')}</Button><Button small onClick={()=>setChosen(new Set())}>{t('Clear')}</Button></div>
    <div className="export-curves" role="group" aria-label={t('Curves')}>{curves.map(({key,curve,count,model,outdated})=><label key={key}><input type="checkbox" checked={chosen.has(key)} onChange={()=>toggle(key)}/>
      <span><strong>{curve.name}</strong>{curve.unit&&' ['+unitLabel(curve.unit)+']'} <small>{[model===undefined?curve.description:t('calculated')+': '+model,outdated&&t('Outdated'),!count&&t('no values')].filter(Boolean).join(' · ')}</small></span></label>)}</div>
    {renamed.length>0&&<p className="note">{t('Names changed, because LAS allows no spaces, dots, colons or repeated names:')} {renamed.join(', ')}</p>}
    {movesAnything(interpretation.matches.find(item=>item.logId===source.id))&&<p className="note">{t('Depths of the file. The depth match is not applied here.')}</p>}
    {format==='las'&&<p className="note">{t('Studio keeps only the well name from the header of the source file. Company, field and other lines stay empty.')}</p>}
    {!valid?<p role="alert">{t('The upper depth must be less than the lower one.')}</p>:picked.length>0&&!logs&&<p role="alert">{t('There are no depths in this interval.')}</p>}
    {problem&&<p role="alert">{t(problem)}</p>}
  </DialogBody><DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button intent="primary" disabled={!logs} loading={writing} onClick={()=>void save()}>{t('Save file')}</Button></>}>
    {logs&&fillMessage(t('Depths: {count}'),{count:logs.depthsM.length.toLocaleString(language)})}</DialogFooter></Dialog>;
}
