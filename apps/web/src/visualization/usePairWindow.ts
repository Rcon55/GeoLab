import {useEffect,useState} from 'react';
import type {DiskSource,DiskWindow,PlotWindow} from '../project/pairWindow';
import {readDiskWindow} from '../project/pairWindow';
import type {Point} from './model';
import {axisHistogram,type Scale,type Bounds,type Bin} from './scales';

export function usePairWindow(disk:DiskSource|undefined,request:PlotWindow){
  const [confirmed,setConfirmed]=useState<{result:DiskWindow;request:PlotWindow}>();
  const [error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const project=disk?.project,source=disk?.source,settings=disk?.settings,active=disk?.active;
  const current=confirmed?.request===request;
  useEffect(()=>{
    if(!disk||!active||current)return;
    const abort=new AbortController();
    setError('');
    void readDiskWindow(disk,request,abort.signal).then(result=>{
      if(abort.signal.aborted)return;
      if(result.revision!==request.query.table.revision||result.source!==request.query.table.source)
        throw new Error('Crossplot revision changed.');
      setConfirmed({result,request});
    }).catch(error=>{
      if(!abort.signal.aborted)setError(String(error.message??error));
    });
    return ()=>abort.abort();
  },[project,source,settings,active,request,attempt,current]);
  return {result:confirmed?.result,current,error,retry:()=>{setError('');setAttempt(value=>value+1);}};
}

export function binSettings(bins:number,scale:Scale|'axis',density:boolean,size:number){
  return {bins,scale,density,size};
}
export function samples(values:Point[],x:Bounds,y:Bounds,xScale:Scale,yScale:Scale,options:Pick<PlotWindow,'mx'|'my'>){
  const {mx,my}=options;
  return {
    x:axisHistogram(values.map(point=>point.x),x,x.min<=0?'linear':mx.scale==='axis'?xScale:mx.scale,mx.bins),
    y:axisHistogram(values.map(point=>point.y),y,y.min<=0?'linear':my.scale==='axis'?yScale:my.scale,my.bins),
    count:values.length,
  };
}
export function normalizeMarginals(data:ReturnType<typeof samples>|undefined,options:Pick<PlotWindow,'mx'|'my'>){
  if(!data||!data.count)return data;
  const normalize=(bins:Bin[],density:boolean)=>density?
    bins.map(bin=>({...bin,count:bin.count/data.count/(bin.upper-bin.lower)})):bins;
  return {...data,x:normalize(data.x,options.mx.density),y:normalize(data.y,options.my.density)};
}
