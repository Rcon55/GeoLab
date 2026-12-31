import {useEffect,useRef,useState} from 'react';
import type {Dispatch,SetStateAction} from 'react';
import {settingsChanged} from '../workspace/chartSettings';
import type {Codec,KeptSettings} from '../workspace/chartSettings';

/** State that belongs to the chart object and outlives its component. `kept` is absent where charts are not objects. */
export function useKept<T>(kept:KeptSettings|undefined,key:string,initial:T|(()=>T),codec?:Codec<T>):[T,Dispatch<SetStateAction<T>>]{
  const [value,setValue]=useState<T>(()=>{
    if(!kept?.has(key))return initial instanceof Function?initial():initial;
    return codec?codec.read(kept.get(key)):kept.get(key) as T;
  });
  const written=useRef(value),mounted=useRef(false);
  useEffect(()=>{
    const first=!mounted.current,previous=written.current;
    mounted.current=true;
    // What was read is not written back, so a field that is gone stays named in the settings.
    if(!kept||kept.has(key)&&Object.is(written.current,value))return;
    written.current=value;
    const stored=JSON.stringify(kept.get(key));
    if(value===undefined)kept.delete(key);
    else kept.set(key,codec?codec.write(value):value);
    // Values that a chart finds for itself are not changes by the user.
    if(!first&&previous!==undefined&&JSON.stringify(kept.get(key))!==stored)settingsChanged();
  },[kept,key,value]);
  return [value,setValue];
}
