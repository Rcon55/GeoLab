import {useLanguage} from '../i18n';
import {readingMethods} from '../../../../src/geolab/log_picking.ts';
import type {ReadingMethod} from '../../../../src/geolab/log_picking.ts';
import {methodNames} from './readings';
import type {ReadingColumn} from './readings';
import type {PickingTools} from './usePicking';

/** The name of a curve turns into a switch while readings are taken. */
export default function ReadingHeading({tools,name,column,start,full}:{tools:PickingTools;name:string;column:ReadingColumn|undefined;/** Starts to read the curve. */start:()=>void;/** No more curves can be read. */full:boolean}){
  const {t}=useLanguage();
  return <><button type="button" className="reading-switch" aria-pressed={!!column} disabled={!column&&full} title={t(column?'Stop reading this curve':'Read this curve by beds')} onClick={()=>column?tools.dropColumn(column.id):start()}>{name}</button>
    {column&&<select className="reading-method" aria-label={t('Way to read')+': '+name} value={column.method} onChange={event=>tools.setMethod(column.id,event.target.value as ReadingMethod)}>{readingMethods.map(method=><option key={method} value={method}>{t(methodNames[method])}</option>)}</select>}</>;
}
