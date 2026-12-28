import {useEffect,useMemo,useRef,useState} from 'react';
import {readQueryInput} from '../databaseApi';
import type {Release} from '../databaseApi';
import type {DatabaseAccess} from '../DatabaseBrowser';
import type {QueryInput} from '../scientificQuery';

type Loaded={access:DatabaseAccess;data?:QueryInput;error?:string};
export type ReleaseEntry={id:string;name:string;release:Release;data?:QueryInput;error?:string;loading:boolean};
export const releaseId=(release:Release)=>'release:'+JSON.stringify([release.dataset_id,release.version]);

/** Database releases of the signed-in session. Records are read on request and dropped when access ends. */
export function useReleases(access:DatabaseAccess|null){
  const [loaded,setLoaded]=useState<Record<string,Loaded>>({});
  const live=useRef(access);
  useEffect(()=>{
    live.current=access;
    setLoaded(previous=>Object.fromEntries(Object.entries(previous).filter(([,entry])=>entry.access===access)));
    return ()=>{live.current=null;};
  },[access]);
  const entries=useMemo<ReleaseEntry[]>(()=>(access?.releases??[]).map(release=>{
    const id=releaseId(release),state=loaded[id]?.access===access?loaded[id]:undefined;
    return {id,name:release.title+' · '+release.version,release,data:state?.data,error:state?.error,loading:!!state&&!state.data&&!state.error};
  }),[access,loaded]);
  async function load(release:Release){
    if(!access)return;
    const id=releaseId(release),expired=()=>Date.now()>=access.session.expires;
    if(expired())return;
    setLoaded(previous=>({...previous,[id]:{access}}));
    try{
      const data=await readQueryInput(access.session,release);
      // A response that arrives after sign-out is discarded.
      if(live.current===access&&!expired())setLoaded(previous=>({...previous,[id]:{access,data}}));
    }catch(error){
      if(live.current===access)setLoaded(previous=>({...previous,[id]:{access,error:error instanceof Error?error.message:'Unable to read release.'}}));
    }
  }
  return {entries,load};
}
