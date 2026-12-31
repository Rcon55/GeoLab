import {useEffect,useState} from 'react';
import type {ChartStyle} from './ChartStylePanel';
import type {Dispatch,SetStateAction} from 'react';

/** Settings of a chart that outlive its component, for example when one series becomes several. */
export type KeptSettings=Map<string,unknown>;
export function useKept<T>(kept:KeptSettings|undefined,key:string,initial:T|(()=>T)):[T,Dispatch<SetStateAction<T>>]{
  const [value,setValue]=useState<T>(()=>kept?.has(key)?kept.get(key) as T:initial instanceof Function?initial():initial);
  useEffect(()=>{kept?.set(key,value);},[kept,key,value]);
  return [value,setValue];
}
/** Limits and units belong to the measurement of an axis, so another measurement starts without them. */
export function forgetAxes(kept:KeptSettings){
  for(const key of ['xBounds','yBounds','xUnit','yUnit'])kept.delete(key);
  if(kept.has('style'))kept.set('style',{...kept.get('style') as ChartStyle,xStep:null,yStep:null});
}
