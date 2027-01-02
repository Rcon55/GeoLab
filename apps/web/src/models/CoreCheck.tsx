import {useState} from 'react';
import {Button} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import CoreLinkForm from '../logs/CoreLinkForm';
import type {AnalysisSource} from '../subsets';
import {ModelBlock} from './ModelFrame';
import {corePorosities} from './porosityModel';
import type {CoreChoice,CoreComparison} from './porosityModel';

/** Choice of core and its comparison with the porosity of a model. Texts come as English keys. */
export default function CoreCheck({number:place,core,change,sources,well,comparison,result,none='No core point falls on the calculated depths.',how}:{number:number;core?:CoreChoice;change:(core?:CoreChoice)=>void;sources:readonly AnalysisSource[];/** Well of the log file. */well:string;comparison?:CoreComparison;
  /** What was compared, with count, median and mae. */result:string;none?:string;how:string}){
  const {t,language}=useLanguage(),[linking,setLinking]=useState(false);
  const usable=sources.filter(item=>corePorosities(item).length),source=sources.find(item=>item.id===core?.sourceId),fields=source?corePorosities(source):[];
  const number=(value:number)=>value.toLocaleString(language,{maximumFractionDigits:1}),points=(value:number)=>(value>0?'+':'')+number(value*100);
  return <ModelBlock title={t('Comparison with core')} number={place}>
    {linking?<CoreLinkForm cores={usable} preferred="" well={well} cancel={()=>setLinking(false)} confirm={link=>{change({...link,field:corePorosities(usable.find(item=>item.id===link.sourceId)!)[0].ref});setLinking(false);}}/>:
      !core?<p className="note">{t(usable.length?'Core porosity of this well can be compared with the result.':'Import a table of core with depth and porosity, and set their units, to compare it with the result.')} {usable.length>0&&<Button small onClick={()=>setLinking(true)}>{t('Choose core')}</Button>}</p>:
      <><div className="model-check"><span>{source?.name??t('Not loaded')}{core.well&&' · '+core.well}</span>
          {source&&<label>{t('Core porosity')}<select value={core.field} onChange={event=>change({...core,field:event.target.value})}>{!fields.some(({ref})=>ref===core.field)&&<option value={core.field}>{t('Choose…')}</option>}{fields.map(field=><option key={field.ref} value={field.ref}>{field.name}</option>)}</select></label>}
          <Button small onClick={()=>change(undefined)}>{t('Remove core')}</Button></div>
        {comparison&&(comparison.pairs.length?<p data-testid="core-comparison">{fillMessage(t(result),{count:number(comparison.pairs.length),median:points(comparison.median!),mae:number(comparison.mae!*100)})}</p>:<p role="status">{t(none)}</p>)}
        {comparison&&<p className="note">{fillMessage(t('Not compared: {outside} outside the interval, {empty} where the model has no porosity, {unread} without one depth and one value.'),{outside:number(comparison.outside),empty:number(comparison.empty),unread:number(comparison.unread)})} {t(how)}</p>}</>}</ModelBlock>;
}
