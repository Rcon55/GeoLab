import {useState} from 'react';
import {Button,Callout,Dialog,DialogBody,DialogFooter,HTMLSelect} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import type {Cardinality,RelationGroup} from '../../../../src/geolab/identity';
import {previewRelation} from './relations';
import type {IdentifiedTable,WorkspaceRelation} from './relations';

function GroupRecords({group,left,right}:{group:RelationGroup;left:IdentifiedTable;right:IdentifiedTable}){
  const t=useTranslation();
  const [page,setPage]=useState(0);
  const records=[...group.left.map(id=>({id,source:left})),...group.right.map(id=>({id,source:right}))];
  return <><div className="table-scroll"><table><thead><tr><th>{t('Source')}</th><th>{t('Source record')}</th><th>{t('Original values')}</th></tr></thead><tbody>{records.slice(page*20,(page+1)*20).map(({source,id})=>{
    const index=source.identity.rows.indexOf(id);
    return <tr key={id}><td>{source.name}</td><td>{source.identity.ordinals[index]}</td><td>{source.table.rows[index]?.join(' · ')}</td></tr>;
  })}</tbody></table></div><Button small disabled={!page} onClick={()=>setPage(n=>n-1)}>{t('Previous')}</Button><Button small disabled={(page+1)*20>=records.length} onClick={()=>setPage(n=>n+1)}>{t('Next')}</Button></>;
}

export default function RelationEditor({left,tables,prior,onClose,onConfirm}:{left:IdentifiedTable;tables:IdentifiedTable[];prior?:WorkspaceRelation;onClose:()=>void;onConfirm:(relation:WorkspaceRelation)=>void}){
  const t=useTranslation();
  const [rightId,setRightId]=useState(prior?.rightId??'');
  const [pairs,setPairs]=useState(prior?.leftColumns.map((value,index)=>[value,prior.rightColumns[index]])??[[-1,-1]]);
  const [cardinality,setCardinality]=useState<Cardinality>(prior?.index.relation.cardinality??'1:N');
  const [preview,setPreview]=useState<WorkspaceRelation>();
  const [error,setError]=useState('');
  const [page,setPage]=useState(0);
  const [opened,setOpened]=useState('');
  const right=tables.find(source=>source.id===rightId&&source.id!==left.id);
  const invalidate=()=>{setPreview(undefined);setError('');setPage(0);setOpened('');};
  function check(){
    invalidate();
    try{
      if(!right)throw new Error('Choose a related table.');
      setPreview(previewRelation(left,right,pairs.map(pair=>pair[0]),pairs.map(pair=>pair[1]),cardinality,prior));
    }catch(e){setError(e instanceof Error?e.message:String(e));}
  }
  const index=preview?.index;
  const rejected=new Set(index?.violations);
  const groups=index?[...index.violations,...index.matched.filter(group=>!rejected.has(group)),...index.leftOnly,...index.rightOnly,
    ...(index.missing.left.length?[{key:'missing-left',left:index.missing.left,right:[]}]:[]),...(index.missing.right.length?[{key:'missing-right',left:[],right:index.missing.right}]:[])]:[];
  return <Dialog isOpen onClose={onClose} title={t('Link tables by sample')} style={{width:760}}>
    <DialogBody>
      <p>{t('Select exact matching source fields. Confirm the expected row cardinality before linking selections.')}</p>
      <div className="explorer-controls"><strong>{left.name}</strong><label>{t('Related table')}<HTMLSelect value={rightId} onChange={e=>{setRightId(e.target.value);setPairs([[-1,-1]]);invalidate();}}><option value="">{t('Choose a related table.')}</option>{tables.filter(source=>source.id!==left.id).map(source=><option key={source.id} value={source.id}>{source.name}</option>)}</HTMLSelect></label>
      <label>{t('Expected cardinality')}<HTMLSelect value={cardinality} onChange={e=>{setCardinality(e.target.value as Cardinality);invalidate();}} options={['1:1','1:N','N:1','N:M']}/></label></div>
      {pairs.map((pair,index)=><div className="explorer-controls" key={index}>{[left,right].map((source,side)=><label key={side}>{t(side===0?'Left key field':'Right key field')} {index+1}<HTMLSelect aria-label={t(side===0?'Left key field':'Right key field')+' '+(index+1)} value={pair[side]} disabled={!source} onChange={e=>{setPairs(previous=>previous.map((p,i)=>i===index?p.map((n,s)=>s===side?Number(e.target.value):n):p));invalidate();}}><option value={-1}>{t('Choose field')}</option>{source?.table.headers.map((header,column)=><option key={column} value={column}>{header}</option>)}</HTMLSelect></label>)}{pairs.length>1&&<Button small icon="cross" aria-label={t('Remove key field')+' '+(index+1)} onClick={()=>{setPairs(previous=>previous.filter((_,i)=>i!==index));invalidate();}}/>}</div>)}
      <Button onClick={()=>{setPairs(previous=>[...previous,[-1,-1]]);invalidate();}}>{t('Add key field')}</Button>{' '}<Button intent="primary" onClick={check}>{t('Preview relationship')}</Button>
      {error&&<Callout intent="danger" role="alert">{t(error)}</Callout>}
      {index&&<div data-testid="relation-preview"><p><strong>{t('Matched keys')}: {index.matched.length}</strong> · {t('Potential row pairs')}: {index.potentialPairs} · {t('Matched rows')}: {index.leftRows}/{index.rightRows}</p>
      <p>{t('Unmatched keys (left/right)')}: {index.leftOnly.length}/{index.rightOnly.length} · {t('Missing keys (left/right)')}: {index.missing.left.length}/{index.missing.right.length} · {t('Repeated matched keys')}: {index.matched.filter(group=>group.left.length>1||group.right.length>1).length}</p>
      {!!index.violations.length&&<Callout intent="danger" role="alert">{t('Declared cardinality does not match the source rows.')} ({index.violations.length})</Callout>}
      {groups.slice(page*15,(page+1)*15).map(group=><div key={group.key}><Button small minimal onClick={()=>setOpened(previous=>previous===group.key?'':group.key)}>{group.key} · {group.left.length}:{group.right.length}</Button>{opened===group.key&&right&&<GroupRecords group={group} left={left} right={right}/>}</div>)}
      <Button small disabled={!page} onClick={()=>{setPage(n=>n-1);setOpened('');}}>{t('Previous')}</Button>{' '}<Button small disabled={(page+1)*15>=groups.length} onClick={()=>{setPage(n=>n+1);setOpened('');}}>{t('Next')}</Button></div>}
    </DialogBody><DialogFooter actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button intent="primary" disabled={!preview||!!preview.index.violations.length} onClick={()=>preview&&onConfirm(preview)}>{t('Confirm relationship')}</Button></>}/>
  </Dialog>;
}
