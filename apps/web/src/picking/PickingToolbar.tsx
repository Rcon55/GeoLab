import {useState} from 'react';
import {Button,ButtonGroup,Switch} from '@blueprintjs/core';
import {useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {layeringName} from './layering';
import type {LogSource} from '../logs/logSource';
import MatchControls from './MatchControls';
import StrataControls from './StrataControls';
import {maxColumns} from './readings';
import type {ReadingChart} from './readingTable';
import type {PickingTools} from './usePicking';

/** A half-typed number does not change the readings. */
function Inset({value,save}:{value:number;save:(value:number)=>void}){
  const {t}=useLanguage(),[draft,setDraft]=useState({value,text:String(value)});
  if(draft.value!==value)setDraft({value,text:String(value)});
  const number=draft.text.trim()===''?NaN:Number(draft.text.trim().replace(',','.')),valid=number>=0&&number<=50;
  return <label title={t('Samples closer than this to a boundary are left out, because the tool sees both beds there.')}>{t('Inset, m')}<input className="pick-inset" inputMode="decimal" aria-invalid={!valid} value={draft.text} onChange={event=>setDraft({value,text:event.target.value})}
    onBlur={()=>valid?save(number):setDraft({value,text:String(value)})} onKeyDown={event=>{if(event.key==='Enter'&&valid)save(number);}}/></label>;
}
const charts:readonly {kind:ReadingChart;title:string;columns:number}[]=[{kind:'crossplot',title:'Crossplot',columns:2},{kind:'histogram',title:'Histogram',columns:1}];

/** Chooses the tool and shows what it changes. */
export default function PickingToolbar({tools,logId,sources,show,editRocks,editUnits,readAll,createChart}:{tools:PickingTools;sources:readonly LogSource[];/** Reads every curve of the tracks. */readAll:()=>void;createChart:(kind:ReadingChart)=>void;logId:string;show:(id:string)=>void;editRocks:()=>void;editUnits:()=>void}){
  const {t}=useLanguage();
  const {addLayering}=useSession();
  const {mode,enter,own,layering,curves,snap,setSnap,boundary,remove,undo,redo,canUndo,canRedo,message,layers,readings,readingsShown,setReadingsShown,setInset,matching,stratigraphy}=tools,editing=mode==='boundaries',reading=mode==='readings',moving=mode==='matching',dating=mode==='stratigraphy',steps=moving?matching:dating?stratigraphy:{undo,redo,canUndo,canRedo};
  return <><div className="dock-controls pick-toolbar" role="toolbar" aria-label={t('Interpretation tools')}>
    <ButtonGroup>
      <Button small icon="hand" active={mode==='view'} aria-pressed={mode==='view'} onClick={()=>enter('view')}>{t('View')}</Button>
      <Button small icon="horizontal-inbetween" active={editing} aria-pressed={editing} onClick={()=>enter('boundaries')}>{t('Bed boundaries')}</Button>
      <Button small icon="vertical-inbetween" active={reading} aria-pressed={reading} onClick={()=>enter('readings')}>{t('Readings')}</Button>
      <Button small icon="swap-vertical" active={moving} aria-pressed={moving} onClick={()=>enter('matching')}>{t('Depth match')}</Button>
      <Button small icon="layers" active={dating} aria-pressed={dating} onClick={()=>enter('stratigraphy')}>{t('Stratigraphy')}</Button>
    </ButtonGroup>
    {/* The first click makes the beds. Their controls keep a place from the start, or the tracks would jump under the pointer. */}
    {(own.length>0||editing)&&<select className="pick-division" disabled={!own.length} aria-label={t('Beds')} title={t('Beds')} value={layering?.id??''} onChange={event=>show(event.target.value)}>{own.map(item=><option key={item.id} value={item.id}>{layeringName(item,t)}</option>)}<option value="">{t('Do not show')}</option></select>}
    {(reading||readings.columns.length>0)&&<Switch className="match-switch" checked={readingsShown&&readings.columns.length>0} disabled={!readings.columns.length} label={t('Lines of readings')} title={t('Hides only the lines. Readings stay in the tables and charts.')} onChange={event=>setReadingsShown(event.currentTarget.checked)}/>}
    {(editing||reading||moving||dating)&&<>
      <Button small icon="undo" disabled={!steps.canUndo} title={t('Undo')} aria-label={t('Undo')} onClick={steps.undo}/>
      <Button small icon="redo" disabled={!steps.canRedo} title={t('Redo')} aria-label={t('Redo')} onClick={steps.redo}/></>}
    {reading&&<>
      <Inset value={readings.inset} save={setInset}/>
      <Button small disabled={readings.columns.length>=maxColumns} onClick={readAll}>{t('All curves of the tracks')}</Button>
      {charts.map(({kind,title,columns})=>{const reason=!layers.beds.some(bed=>!bed.skip)?'There are no beds yet.':readings.columns.length<columns?columns>1?'Read two curves first.':'Read a curve first.':'';
        return <Button key={kind} small icon={kind==='crossplot'?'scatter-plot':kind==='histogram'?'timeline-bar-chart':'th'} disabled={!!reason} title={reason?t(reason):t('Create a chart of the readings')} onClick={()=>createChart(kind)}>{t(title)}</Button>;})}
    </>}
    {moving&&<MatchControls tools={tools} sources={sources}/>}
    {dating&&<StrataControls tools={tools}/>}
    {editing&&<Button small minimal icon="plus" disabled={!own.length} title={t('New division into beds')} aria-label={t('New division into beds')} onClick={()=>show(addLayering(logId))}/>}
    {(editing||dating)&&<>
      <label title={t(dating?'A top takes a bed boundary within a metre, otherwise the steepest place of the curve nearby. Hold Alt to place it freely.':'A new or moved boundary takes the steepest place of the curve nearby. Hold Alt to place it freely.')}>{t('Snap to')}<select value={snap.position} onChange={event=>setSnap({...snap,position:Number(event.target.value)})}><option value={0}>{t('Nothing')}</option>{curves.map(curve=><option key={curve.position} value={curve.position}>{curve.name}</option>)}</select></label>
      {snap.position>0&&<label>{t('within, m')}<input type="number" min={0.1} max={50} step={0.1} value={snap.reach} onChange={event=>{const reach=event.target.valueAsNumber;if(reach>0&&reach<=50)setSnap({...snap,reach});}}/></label>}
    </>}
    {dating&&<Button small onClick={editUnits}>{t('Horizons')}…</Button>}
    {editing&&<>
      <Button small icon="trash" disabled={!boundary} title={t('Delete boundary')} aria-label={t('Delete boundary')} onClick={()=>boundary&&remove(boundary)}/>
      <Button small onClick={editRocks}>{t('Rocks')}…</Button>
    </>}
  </div>
  <p className="note pick-message" role="status" hidden={mode==='view'&&!message}>{message||editing&&t('Click adds a boundary, dragging moves it, and it disappears at its neighbour. Alt turns snapping off.')
    ||reading&&t(!layers.beds.length?'Mark bed boundaries first. Readings are taken between them.':!readings.columns.length?'Click the name of a curve above its track to read it by beds.':!readingsShown?'The lines are hidden. Switch them on to change readings on the tracks.':'Drag a line to the sides to change a reading. Double click returns the value from samples.')
    ||dating&&t(stratigraphy.unit?'Click puts the top of the chosen horizon or moves it there. Dragging moves any top. Alt turns snapping off.':'Choose a horizon in the list, then click its top on the tracks.')
    ||moving&&t(!matching.on?'The match is switched off. Curves and core stand at the depths of their files.':!matching.moving?'Click the name of a curve or of core above its track to move it.':matching.coreMoves?'Drag a core interval up or down. Each one has a shift of its own.':'Click adds a tie, dragging moves it and stretches the curve to the neighbouring ties. A tie brought to its neighbour disappears.')}</p></>;
}
