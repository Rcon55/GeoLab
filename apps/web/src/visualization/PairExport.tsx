import {useEffect,useRef,useState} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {writeDownload} from '../workspace/tableExport';

export default function PairExport({manifest,rows,disabled=false}:{
  manifest:object;rows:(signal:AbortSignal)=>AsyncIterable<object>;disabled?:boolean;
}){
  const t=useTranslation();
  const pending=useRef<AbortController|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>()=>pending.current?.abort(),[]);
  async function save(){
    if(pending.current)return;
    const controller=new AbortController();
    pending.current=controller;
    setBusy(true);
    setError('');
    try {
      await writeDownload('crossplot-pairs.jsonl','application/x-ndjson',controller.signal,async write=>{
        await write(JSON.stringify({type:'manifest',version:1,...manifest})+'\n');
        let block='';
        for await(const pair of rows(controller.signal)){
          block+=JSON.stringify({type:'pair',...pair})+'\n';
          if(block.length>=65536){await write(block);block='';}
        }
        if(block)await write(block);
      });
    } catch(error){
      if(!controller.signal.aborted&&(error as Error).name!=='AbortError')setError((error as Error).message);
    } finally {
      pending.current=null;
      setBusy(false);
    }
  }
  return <>
    <Button small onClick={()=>void save()} disabled={disabled||busy}>{t('Export crossplot pairs')}</Button>
    {busy&&<Button small onClick={()=>pending.current?.abort()}>{t('Cancel export')}</Button>}
    {error&&<Callout role="alert" intent="danger">{t(error)}</Callout>}
  </>;
}
