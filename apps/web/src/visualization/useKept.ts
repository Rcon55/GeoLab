import {useEffect,useRef,useState} from 'react';
import type {Dispatch,SetStateAction} from 'react';
import type {Codec,KeptSettings} from '../workspace/chartSettings';

/** State that belongs to the chart object and outlives its component. `kept` is absent where charts are not objects. */
export function useKept<T>(kept:KeptSettings|undefined,key:string,initial:T|(()=>T),codec?:Codec<T>):[T,Dispatch<SetStateAction<T>>]{
  const [value,setValue]=useState<T>(()=>{
    if(!kept?.has(key))return initial instanceof Function?initial():initial;
    return codec?codec.read(kept.get(key)):kept.get(key) as T;
  });
  const written=useRef(value);
  useEffect(()=>{
    // What was read is not written back, so a field that is gone stays named in the settings.
    if(!kept||kept.has(key)&&Object.is(written.current,value))return;
    written.current=value;
    if(value===undefined)kept.delete(key);
    else kept.set(key,codec?codec.write(value):value);
  },[kept,key,value]);
  return [value,setValue];
}
