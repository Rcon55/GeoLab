import {useEffect,useRef,useState} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import type {TableSource} from '../explorerData';
import CsvFields from './CsvFields';
import {csvCell,csvHeader,csvRow,csvStart,defaultCsv,exportName} from './csvFormat';
import {writeDownload} from './tableExport';

/** Saves a whole table with its corrections, without opening it. */
export default function TableExportDialog({source,close}:{source:TableSource;close:()=>void}){
  const {t,language}=useLanguage(),{table:{headers,rows},decimal,units}=source;
  const [format,setFormat]=useState(()=>defaultCsv(language)),[writing,setWriting]=useState(false),[problem,setProblem]=useState('');
  const controller=useRef<AbortController>(undefined);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function save(){
    const {signal}=controller.current=new AbortController();
    setWriting(true);setProblem('');
    try{
      await writeDownload(exportName(source.name,'csv'),'text/csv;charset=utf-8',signal,async write=>{
        let text=csvStart+csvRow(headers.map((name,index)=>csvHeader(name,units?.[index]?.unit,units?.[index]?.quantity)),format.delimiter);
        for(const row of rows){
          text+=csvRow(row.map(cell=>csvCell(cell,decimal,format.decimal)),format.delimiter);
          if(text.length>=1<<18){await write(text);text='';}
        }
        await write(text);
      });
      close();
    }catch(error){
      // Closing the save dialog is not a failure.
      if(!(error instanceof DOMException&&error.name==='AbortError'))setProblem(error instanceof Error?error.message:String(error));
      setWriting(false);
    }
  }
  return <Dialog isOpen onClose={close} title={t('Export to CSV')+' · '+source.name}><DialogBody>
    <div className="export-fields"><CsvFields format={format} setFormat={setFormat}/></div>
    <p className="note">{fillMessage(t('Rows: {rows}, columns: {columns}. Corrections are applied, filters are not.'),{rows:rows.length.toLocaleString(language),columns:headers.length})}</p>
    {problem&&<p role="alert">{t(problem)}</p>}
  </DialogBody><DialogFooter actions={<><Button onClick={close}>{t('Cancel')}</Button><Button intent="primary" loading={writing} onClick={()=>void save()}>{t('Save file')}</Button></>}/></Dialog>;
}
