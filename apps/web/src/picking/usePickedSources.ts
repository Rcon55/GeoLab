import {useMemo} from 'react';
import {useTranslation} from '../i18n';
import type {Models} from '../models/useModels';
import type {DataSession} from '../workspace/dataSession';
import type {PanelSource} from '../workspace/DockWorkspace';
import {readPickingSource} from '../workspace/screens';
import {layeringName} from './layering';
import {movesAnything} from './matching';
import {readingOrigins,readingTable} from './readingTable';

/** Readings of beds stand beside tables of models as sources of ordinary charts. */
export function usePickedSources(session:DataSession,models:Models):Models{
  const t=useTranslation(),{interpretation:{layerings,rocks,matches,strata,units}}=session,{sourceOf,logs,calculatedLogs,sources}=models;
  return useMemo(()=>{
    const drawn=new Map<string,PanelSource|undefined>(),all=[...logs,...calculatedLogs];
    function picked(id:string,own:string):PanelSource|undefined{
      const layering=layerings.find(item=>item.id===own);
      if(!layering)return undefined;
      const match=matches.find(item=>item.logId===layering.logId),dated=strata.find(item=>item.logId===layering.logId),name=layeringName(layering,t),made=readingTable(layering,name,rocks,all,sources,t,match,dated&&{strata:dated,units}),{table}=made,{columns,inset}=layering.readings;
      return {id,name,table:table.table,decimal:'.',rowIds:table.identity.rows,local:table,
        model:{id:own,outdated:false,lines:[],picked:true,describe:{readings:'beds',inset,...dated?.tops.length&&{stratigraphy:{tops:dated.tops,base:dated.base}},...movesAnything(match)&&{depthMatch:match!.on?{applied:true,sets:match!.sets.map(({curves,ties})=>({curves,ties:ties.map(({source,depth})=>({source,depth}))})),core:match!.cores.map(core=>({...core,runs:core.runs.map(({from,shift})=>({from,shift}))}))}:{applied:false}},columns:columns.map(({id:_,...column})=>column)},origins:row=>readingOrigins(layering,made,row,t)}};
    }
    return {...models,sourceOf(id:string){
      const found=readPickingSource(id);
      if(!found)return sourceOf(id);
      if(!drawn.has(id))drawn.set(id,picked(id,found.layering));
      return drawn.get(id);
    }};
  },[models,sourceOf,logs,calculatedLogs,sources,layerings,rocks,matches,strata,units,t]);
}
