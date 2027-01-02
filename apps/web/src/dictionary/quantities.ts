import {createContext,useContext,useMemo,useSyncExternalStore} from 'react';
import {baseQuantity,dictionary,isOwnQuantity,quantityGroups,quantityOf,readOwnUnit,unitCodes,unitLabel,unitRule} from '../../../../src/geolab/units/dictionary.ts';
import {useTranslation} from '../i18n';
import type {OwnQuantity} from './set.ts';
import {dictionaryStore} from './store.ts';

/** Own quantities that the open data use. The session keeps them, so another set or computer changes nothing. */
export const SessionQuantities=createContext<readonly OwnQuantity[]>([]);

export const useDictionary=()=>useSyncExternalStore(dictionaryStore.subscribe,dictionaryStore.current);
export function useActiveSet(){
  const {sets,active}=useDictionary();
  return sets.find(({set})=>set.id===active);
}
export type QuantityChoice={id:string;label:string};
/** Names of quantities, and the ones that can be declared: built-in, of the active set and of the session. */
export function useQuantities(){
  const t=useTranslation(),session=useContext(SessionQuantities),active=useActiveSet()?.set;
  return useMemo(()=>{
    const own=new Map<string,OwnQuantity>([...active?.quantities??[],...session].map(item=>[item.id,item]));
    const nameOf=(id:string)=>Object.hasOwn(dictionary,id)?t(dictionary[id].label):own.get(id)?.name??
      (isOwnQuantity(id)?[t('Own quantity'),t(quantityOf(baseQuantity(id))?.label??'')].filter(Boolean).join(': '):id);
    const choices:QuantityChoice[]=[...Object.keys(dictionary),...own.keys()].map(id=>({id,label:nameOf(id)}));
    return {nameOf,choices};
  },[t,session,active]);
}
/** Units that a quantity can be given: built-in ones, own ones of the active set, and the present one when it came from elsewhere. */
export function useUnits(){
  const own=useActiveSet()?.set.units;
  return useMemo(()=>(quantity:string,present?:string|null)=>{
    const codes=[...unitCodes(quantity),...own?.map(({code})=>code).filter(code=>unitRule(quantity,code))??[]];
    if(present&&!codes.includes(present)&&readOwnUnit(present))codes.push(present);
    // Two own units with one symbol differ by the factor, so both say it.
    const alike=(code:string)=>codes.some(other=>other!==code&&unitLabel(other)===unitLabel(code));
    return codes.map(code=>({code,label:alike(code)?code:unitLabel(code)}));
  },[own]);
}
/** What the list of a model adds to a curve: the name of an own quantity, or a missing declaration. */
export function useCurveNote(){
  const t=useTranslation(),{nameOf}=useQuantities();
  return ({declared,own}:{declared:boolean;own?:string})=>own?' · '+nameOf(own):declared?'':' · '+t('quantity not declared');
}
export const groupName=(group:string,t:(text:string)=>string)=>Object.hasOwn(quantityGroups,group)?t(quantityGroups[group]):group;
