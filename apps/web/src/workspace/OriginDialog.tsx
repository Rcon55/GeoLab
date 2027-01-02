import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import type {Row} from '../databaseQuery';
import {measurementIdentity} from '../scientificIdentity';
import {localMeasurementRef} from '../../../../src/geolab/identity';
import type {IdentifiedTable} from './relations';

export type OriginRecord={source:string;locator:string;field:string;value:unknown;unit:unknown;id:string;checksum?:string|null;rowValues?:{field:string;value:string}[];context?:string};
export function observationOrigins(rows:Row[]):OriginRecord[]{return rows.map(row=>({source:String(row.source_name??[row.dataset_id,row.version].filter(Boolean).join(' · ')),locator:String(row.source_locator??row.row_ref??''),field:String(row.property_code??''),value:Object.hasOwn(row,'original_value')?row.original_value:row.value,unit:Object.hasOwn(row,'original_unit')?row.original_unit:row.unit_code,id:measurementIdentity(row)??'',checksum:typeof row.source_checksum==='string'?row.source_checksum:undefined,context:[row.experiment_id,row.series_id,row.step_id,row.replicate_index].filter(value=>value!=null).join(' · ')}));}
export function localOrigins(source:IdentifiedTable,index:number,fields:number[]):OriginRecord[]{
  const row=source.table.rows[index],ref=source.identity.rows[index];
  if(!row||!ref)return [];
  const rowValues=source.table.headers.map((field,index)=>({field,value:row[index]??''}));
  return fields.map(field=>({source:source.name,locator:(source.identity.parsing.sheet?String(source.identity.parsing.sheet)+' · ':'')+source.identity.ordinals[index],field:source.table.headers[field],value:row[field],unit:source.units?.[field]?.unit,id:localMeasurementRef(ref,source.identity.fields[field]),checksum:source.identity.checksum,rowValues}));
}
export default function OriginDialog({records,onClose}:{records:OriginRecord[];onClose:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={onClose} title={t('Original source measurements')} style={{width:760}}><DialogBody>
    {!records.length?<p role="alert">{t('The original record is unavailable.')}</p>:<div className="table-scroll"><table><thead><tr>{['Source','Source record','Field','Original value','Original unit','Measurement identity'].map(key=><th key={key}>{t(key)}</th>)}</tr></thead><tbody>{records.map((record,index)=><tr key={record.id+index}><td>{record.source||'—'}</td><td>{record.locator||'—'}{record.rowValues&&<details><summary>{t('Original values')}</summary><dl>{record.rowValues.map((cell,index)=><div key={index}><dt>{cell.field}</dt><dd>{cell.value||'—'}</dd></div>)}</dl></details>}</td><td>{record.field}</td><td>{record.value==null||record.value===''?'—':String(record.value)}</td><td>{record.unit==null||record.unit===''?'—':unitLabel(String(record.unit))}</td><td><details><summary>{t('Show identity')}</summary><code style={{overflowWrap:'anywhere'}}>{record.id||'—'}</code>{record.context&&<p>{record.context}</p>}{record.checksum!==undefined&&<p style={{overflowWrap:'anywhere'}}>SHA-256: {record.checksum??t('Unknown')}</p>}</details></td></tr>)}</tbody></table></div>}
  </DialogBody><DialogFooter actions={<Button onClick={onClose}>{t('Close')}</Button>}/></Dialog>;
}
