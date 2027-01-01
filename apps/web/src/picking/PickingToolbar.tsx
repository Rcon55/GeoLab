import {Button,ButtonGroup} from '@blueprintjs/core';
import {useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {layeringName} from './layering';
import type {PickingTools} from './usePicking';

/** Chooses the tool and shows what it changes. */
export default function PickingToolbar({tools,logId,show,editRocks}:{tools:PickingTools;logId:string;show:(id:string)=>void;editRocks:()=>void}){
  const {t}=useLanguage();
  const {addLayering}=useSession();
  const {mode,enter,own,layering,curves,snap,setSnap,boundary,remove,undo,redo,canUndo,canRedo,message}=tools,editing=mode==='boundaries';
  return <><div className="dock-controls pick-toolbar" role="toolbar" aria-label={t('Interpretation tools')}>
    <ButtonGroup>
      <Button small icon="hand" active={!editing} aria-pressed={!editing} onClick={()=>enter('view')}>{t('View')}</Button>
      <Button small icon="horizontal-inbetween" active={editing} aria-pressed={editing} onClick={()=>enter('boundaries')}>{t('Bed boundaries')}</Button>
    </ButtonGroup>
    {own.length>0&&<select aria-label={t('Beds')} title={t('Beds')} value={layering?.id??''} onChange={event=>show(event.target.value)}>{own.map(item=><option key={item.id} value={item.id}>{layeringName(item,t)}</option>)}<option value="">{t('Do not show')}</option></select>}
    {editing&&<>
      {own.length>0&&<Button small minimal icon="plus" title={t('New division into beds')} aria-label={t('New division into beds')} onClick={()=>show(addLayering(logId))}/>}
      <label title={t('A new or moved boundary takes the steepest place of the curve nearby. Hold Alt to place it freely.')}>{t('Snap to')}<select value={snap.position} onChange={event=>setSnap({...snap,position:Number(event.target.value)})}><option value={0}>{t('Nothing')}</option>{curves.map(curve=><option key={curve.position} value={curve.position}>{curve.name}</option>)}</select></label>
      {snap.position>0&&<label>{t('within, m')}<input type="number" min={0.1} max={50} step={0.1} value={snap.reach} onChange={event=>{const reach=event.target.valueAsNumber;if(reach>0&&reach<=50)setSnap({...snap,reach});}}/></label>}
      <Button small icon="undo" disabled={!canUndo} title={t('Undo')} aria-label={t('Undo')} onClick={undo}/>
      <Button small icon="redo" disabled={!canRedo} title={t('Redo')} aria-label={t('Redo')} onClick={redo}/>
      <Button small icon="trash" disabled={!boundary} title={t('Delete boundary')} aria-label={t('Delete boundary')} onClick={()=>boundary&&remove(boundary)}/>
      <Button small onClick={editRocks}>{t('Rocks')}…</Button>
    </>}
  </div>
  <p className="note pick-message" role="status" hidden={!editing&&!message}>{message||editing&&t('Click adds a boundary, dragging moves it, and it disappears at its neighbour. Alt turns snapping off.')}</p></>;
}
