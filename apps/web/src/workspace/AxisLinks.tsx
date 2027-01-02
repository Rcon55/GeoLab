import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {settingsChanged} from './chartSettings';
import type {ReactNode} from 'react';
import {baseQuantity,unitFactor} from '../../../../src/geolab/units/dictionary.ts';
import type {Bounds,Scale} from '../visualization/scales';
import {useTranslation} from '../i18n';

export type AxisUnit={quantity?:string;unit?:string};
type Axis=AxisUnit&{id:string;label:string;scale:Scale;apply:(bounds:Bounds|null)=>void};
function multiplier(from:AxisUnit,to:AxisUnit){
  if(!from.quantity||baseQuantity(from.quantity)!==baseQuantity(to.quantity)||!from.unit||!to.unit)return;
  const a=unitFactor(from.quantity,from.unit),b=unitFactor(from.quantity,to.unit);
  if(a!==undefined&&b!==undefined)return a/b;
}
type Registry={
  axes:readonly Axis[];
  links:ReadonlyMap<string,string>;
  register:(axis:Axis)=>()=>void;
  connect:(from:string,to:string)=>void;
  publish:(from:string,bounds:Bounds|null)=>void;
};
const Context=createContext<Registry|null>(null);

/** `kept` returns the links to a screen that was out of memory. */
export function AxisLinks({children,kept}:{children:ReactNode;kept?:{axisLinks?:ReadonlyMap<string,string>}}){
  const [axes,setAxes]=useState<Axis[]>([]);
  const [links,setLinks]=useState<ReadonlyMap<string,string>>(()=>kept?.axisLinks??new Map());
  useEffect(()=>{if(!kept)return;if(kept.axisLinks&&kept.axisLinks!==links)settingsChanged();kept.axisLinks=links;},[kept,links]);
  const register=useCallback((axis:Axis)=>{
    setAxes(previous=>[...previous.filter(item=>item.id!==axis.id),axis]);
    return ()=>{
      setAxes(previous=>previous.filter(item=>item!==axis));
      setLinks(previous=>{
        const peer=previous.get(axis.id);
        if(!peer)return previous;
        const next=new Map(previous);
        next.delete(axis.id);next.delete(peer);
        return next;
      });
    };
  },[]);
  function connect(from:string,to:string){
    const source=axes.find(a=>a.id===from),target=axes.find(a=>a.id===to);
    if(to&&(!source||!target||source.scale!==target.scale||multiplier(source,target)===undefined))return;
    setLinks(previous=>{
      const next=new Map(previous);
      for(const id of [from,to]){
        const peer=next.get(id);
        if(peer)next.delete(peer);
        next.delete(id);
      }
      if(to){next.set(from,to);next.set(to,from);}
      return next;
    });
  }
  function publish(from:string,bounds:Bounds|null){
    const source=axes.find(a=>a.id===from),target=axes.find(a=>a.id===links.get(from));
    if(!source||!target)return;
    const factor=multiplier(source,target);
    if(factor===undefined)return;
    if(!bounds){target.apply(null);return;}
    const min=bounds.min*factor,max=bounds.max*factor;
    if(Number.isFinite(min)&&Number.isFinite(max)&&min<max&&(target.scale!=='log'||min>0))target.apply({min,max});
  }
  return <Context.Provider value={{axes,links,register,connect,publish}}>{children}</Context.Provider>;
}

export function useAxisLink(id:string|undefined,label:string,axis:AxisUnit|undefined,scale:Scale,apply:Axis['apply']){
  const context=useContext(Context);
  const register=context?.register;
  const receiver=useRef(apply);
  useLayoutEffect(()=>{receiver.current=apply;},[apply]);
  const quantity=axis?.quantity,unit=axis?.unit;
  useLayoutEffect(()=>{
    if(id&&quantity&&unit)return register?.({id,label,quantity,unit,scale,apply:bounds=>receiver.current(bounds)});
  },[id,label,quantity,unit,scale,register]);
  const candidates=useMemo(()=>context?.axes.filter(target=>target.id!==id&&target.scale===scale&&
    multiplier({quantity,unit},target)!==undefined)??[],[context?.axes,id,quantity,unit,scale]);
  const t=useTranslation();
  return {
    publish:(bounds:Bounds|null)=>{if(id)context?.publish(id,bounds);},
    control:id&&context&&<label>{t('Link axis')} · {label}<select aria-label={t('Link axis')+' · '+label} value={context.links.get(id)??''}
      onChange={event=>context.connect(id,event.target.value)} disabled={!candidates.length}>
      <option value="">{t(candidates.length?'Independent axis':'No compatible axes')}</option>
      {candidates.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
    </select></label>,
  };
}
