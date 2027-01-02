import {useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {Button,Icon,InputGroup,Menu,MenuItem,Popover} from '@blueprintjs/core';
import type {IconName} from '@blueprintjs/core';
import {useQuantities} from '../dictionary/quantities';
import {countLabel,fillMessage,useLanguage} from '../i18n';
import {chartTitles} from '../workspace/screens';
import {categorySection,modelSection,objectTree,screenSection,pageNode,searchTree,subsetSection,visibleRows} from './nodes';
import type {ObjectAction,ObjectNode,ObjectState} from './nodes';
import type {ChartKind} from '../workspace/screens';

const icons:Partial<Record<ObjectNode['kind'],IconName>>={
  project:'projects',local:'th',public:'globe-network',records:'th-list',log:'timeline-line-chart',spectrum:'heatmap',image:'media',screen:'control',model:'function',layering:'horizontal-inbetween',match:'swap-vertical',strata:'layers',
};
const chartIcons:Record<ChartKind,IconName>={crossplot:'scatter-plot',histogram:'timeline-bar-chart',curve:'timeline-line-chart',table:'panel-table',tracks:'vertical-bar-chart-asc',leverett:'function',shale:'function',porosity:'function',saturation:'function',permeability:'function',permeabilityLog:'function',nmrPermeability:'function',relativePermeability:'function',chain:'flows',joint:'function',calculator:'calculator'};

type Checkable=Extract<ObjectAction,{type:'subset'|'category'}>;
type CheckState={checked:boolean;/** Why the checkbox does not work. */reason?:string};
export type Checkboxes={
  /** Whose set is shown: a detached tab, or the whole screen when there is no title. */
  owner?:{title?:string};
  /** Why no checkbox works. */
  reason?:string;
  subset:(id:string,sourceId:string)=>CheckState;category:(id:string)=>CheckState;
  toggle:(action:Checkable)=>void;
};
/** Everything a menu of the tree does, apart from opening an object. Returns false when it was refused. */
export type ObjectCommand=
  |{type:'remove-dataset'|'remove-subset'|'remove-category'|'remove-chart'|'remove-spectrum'|'remove-image'|'remove-screen'|'remove-layering'|'remove-match'|'remove-strata'|'copy-layering'|'new-spectrum'|'copy-subset'|'copy-chart'|'copy-screen'|'table-of-log'|'table-of-layering'|'export';id:string}
  /** Models of the chain stay on their own. */
  |{type:'take-apart';id:string}
  |{type:'undo'|'forget'|'new-screen'}
  /** Puts a chart on a screen, or on a new one. */
  |{type:'place-chart'|'take-chart';id:string;screen:string}
  |{type:'new-subset';sourceId:string}
  |{type:'relation';id:string;command:'edit'|'curves'|'remove'}
  |{type:'rename-subset'|'rename-category'|'rename-chart'|'rename-screen'|'rename-layering';id:string;name:string}
  |{type:'color-category';id:string;color:string};

/** The objects of the session, as an ARIA tree with one tab stop. */
export default function ObjectTree({state,current,screen,open,command,checkboxes,linkable,linked,removed,closeProject,busy}:{
  state:ObjectState;current:string|null;/** The screen in the work area. */screen?:string|null;open:(action:ObjectAction)=>void;
  command:(action:ObjectCommand)=>boolean;checkboxes:Checkboxes;
  /** Two local tables can be linked. */linkable:boolean;/** Dataset that starts the relationship. */linked:string;/** Name of the chart or screen that was just deleted. */removed?:string;closeProject:()=>void;busy:boolean;
}){
  const {language,t}=useLanguage();
  const {nameOf}=useQuantities();
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [focused,setFocused]=useState<string>();
  const [menu,setMenu]=useState<string>();
  const items=useRef(new Map<string,HTMLElement>());
  const typed=useRef({text:'',at:0});
  const [renaming,setRenaming]=useState<string>();
  const nodes=useMemo(()=>objectTree(state),[state]);
  const label=(node:ObjectNode)=>(node.translated?t(node.name):node.name)+(node.number?' '+node.number:'');
  const places=nodes.find(node=>node.id===screenSection)!.children.filter(node=>node.action?.type==='screen');
  const found=useMemo(()=>searchTree(nodes,query,label),[nodes,query,t]);
  const isOpen=(node:ObjectNode)=>found.open.has(node.id)||(expanded[node.id]??(node.kind==='section'||node.chart==='chain'));
  const rows=visibleRows(found.nodes,isOpen);
  const stop=rows.some(row=>row.node.id===focused)?focused
    :rows.some(row=>row.node.id===current)?current:rows[0]?.node.id;

  // Removing the focused object leaves the keyboard in the tree.
  const lost=useRef<number|null>(null);
  useEffect(()=>{
    if(lost.current===null)return;
    const row=rows[Math.min(lost.current,rows.length-1)];
    lost.current=null;
    if(row&&!items.current.has(focused??''))focus(row.node.id);
  });

  function focus(id:string){setFocused(id);items.current.get(id)?.focus();}
  const toggle=(node:ObjectNode,next=!isOpen(node))=>setExpanded(previous=>({...previous,[node.id]:next}));
  function activate(node:ObjectNode){
    if(node.action)open(node.action);
    else if(node.children.length)toggle(node);
  }
  const removable=(node:ObjectNode)=>{
    const {action}=node;
    if(node.member)return undefined;
    return action?.type==='dataset'||action?.type==='subset'||action?.type==='category'||action?.type==='chart'||action?.type==='screen'||action?.type==='spectrum'||action?.type==='image'||action?.type==='layering'||action?.type==='match'||action?.type==='strata'?{type:`remove-${action.type}` as const,id:action.id}:undefined;
  };
  function removeNode(node:ObjectNode){
    const action=node.action?.type==='placed'?{type:'take-chart' as const,id:node.action.id,screen:node.action.screen}:removable(node);
    if(!action)return;
    lost.current=rows.findIndex(row=>row.node===node);
    if(!command(action))lost.current=null;
  }
  function check(node:ObjectNode):CheckState&{action:Checkable}|undefined{
    const {action}=node;
    if(action?.type!=='subset'&&action?.type!=='category')return;
    const {checked,reason}=action.type==='subset'?checkboxes.subset(action.id,action.sourceId):checkboxes.category(action.id);
    return {action,checked,reason:checkboxes.reason??reason};
  }
  const renamable=({action}:ObjectNode)=>action?.type==='subset'||action?.type==='category'||action?.type==='chart'||action?.type==='screen'||action?.type==='layering'?action:undefined;
  function toggleCheck(node:ObjectNode){
    const state=check(node);
    if(state&&!state.reason)checkboxes.toggle(state.action);
  }

  function onKeyDown(event:KeyboardEvent,index:number){
    if(event.ctrlKey||event.metaKey||event.altKey)return;
    const {node,parent}=rows[index],expandable=node.children.length>0;
    const move=(target:number)=>focus(rows[Math.max(0,Math.min(rows.length-1,target))].node.id);
    if(event.key==='ArrowDown')move(index+1);
    else if(event.key==='ArrowUp')move(index-1);
    else if(event.key==='Home')move(0);
    else if(event.key==='End')move(rows.length-1);
    else if(event.key==='ArrowRight'){
      if(expandable&&!isOpen(node))toggle(node,true);
      else if(expandable)move(index+1);
    }else if(event.key==='ArrowLeft'){
      if(expandable&&isOpen(node)&&!found.open.has(node.id))toggle(node,false);
      else if(parent)focus(parent);
    }else if(event.key===' '&&check(node))toggleCheck(node);
    else if(event.key==='Enter'||event.key===' ')activate(node);
    else if(event.key==='F2'&&renamable(node))setRenaming(node.id);
    else if(event.key==='Delete'&&(removable(node)||node.action?.type==='placed'))removeNode(node);
    else if(event.key.length===1){
      const now=Date.now();
      const prefix=(now-typed.current.at<700?typed.current.text:'')+event.key.toLocaleLowerCase();
      typed.current={text:prefix,at:now};
      // A repeated letter moves to the next match; a longer prefix keeps the current one.
      const text=[...prefix].every(letter=>letter===prefix[0])?prefix[0]:prefix;
      const start=text.length===1?index+1:index;
      const match=[...rows.slice(start),...rows.slice(0,start)].find(row=>label(row.node).toLocaleLowerCase().startsWith(text));
      if(match)focus(match.node.id);
    }else return;
    event.preventDefault();
  }

  function caption(node:ObjectNode):{short:string;full:string}{
    if(node.kind==='field'){
      const quantity=node.quantity&&nameOf(node.quantity);
      return {short:node.unit??'',full:node.quantity?[quantity,node.unit].filter(Boolean).join(', '):t('No unit declared')};
    }
    if(node.kind==='curve')return {short:node.unit??'',full:[node.quantity&&nameOf(node.quantity),node.unit].filter(Boolean).join(', ')||t('No unit declared')};
    if(node.kind==='project'){const text=t(node.unsaved?'Not saved':'Project');return {short:text,full:node.unsaved?t('Project')+' · '+text:text};}
    if(node.missing)return {short:t('Not loaded'),full:t('Public')+' · '+t('Not loaded')};
    const count=node.count?.toLocaleString(language)??'';
    if(node.kind==='local'||node.kind==='public')return {short:count,full:t(node.kind==='local'?'Local':'Public')+' · '+count};
    if(node.id===subsetSection||node.id===categorySection){
      const {owner,reason}=checkboxes;
      const short=!owner?'':owner.title?t('Own set')+': '+owner.title:t('Whole screen');
      return {short,full:reason?t(reason):short};
    }
    const checkbox=check(node);
    if(checkbox){
      const short=node.kind==='category'?count:state.datasets.length+state.publicDatasets.length>1?node.source??'':'';
      return {short,full:[node.source,node.kind==='category'&&count+' '+countLabel(language,'records',node.count??0),checkbox.reason&&t(checkbox.reason)].filter(Boolean).join(' · ')};
    }
    if(node.kind==='screen'&&node.count!==undefined)return {short:count,full:t('Charts and tables')+': '+count};
    if(node.uncalculated)return {short:t('not calculated'),full:[t('not calculated'),node.source].filter(Boolean).join(' · ')};
    if(node.kind==='chart')return {short:state.datasets.length+state.publicDatasets.length+(state.logs?.length??0)>1?node.source??'':'',full:[t(chartTitles[node.chart!]),node.source].filter(Boolean).join(' · ')};
    if(node.kind==='spectrum')return {short:node.unit??'',full:[t('NMR spectrum'),fillMessage(t('{count} columns'),{count}),node.unit].filter(Boolean).join(' · ')};
    if(node.kind==='image')return {short:node.unit??'',full:[t('Borehole image'),node.unit].filter(Boolean).join(' · ')};
    if(node.kind==='layering')return {short:(state.logs?.length??0)>1?node.source??'':count,full:[node.source,t('Beds')+': '+count].filter(Boolean).join(' · ')};
    if(node.kind==='match')return {short:(state.logs?.length??0)>1?node.source??'':count,full:[node.source,t('Ties and core shifts')+': '+count].filter(Boolean).join(' · ')};
    if(node.kind==='strata')return {short:(state.logs?.length??0)>1?node.source??'':count,full:[node.source,t('Tops')+': '+count].filter(Boolean).join(' · ')};
    if(node.kind==='log')return {short:count,full:t('Well logs')+' · '+count};
    if(node.id===pageNode('/dictionary'))return {short:'',full:''};
    if(node.kind==='section'&&!node.children.length)return {short:t('Empty'),full:t('Empty')};
    return {short:count,full:count};
  }

  function menuItems(node:ObjectNode){
    const {action}=node;
    if(action?.type==='dataset'){
      const {id}=action,active=linked===id;
      return <>{node.kind==='log'?<><MenuItem icon="th" disabled={!node.count} text={t('Open the log table')} onClick={()=>command({type:'table-of-log',id})}/><MenuItem icon="export" disabled={!node.count} text={t('Export to LAS or CSV…')} onClick={()=>command({type:'export',id})}/><MenuItem icon="heatmap" disabled={!node.count} text={t('Build an NMR spectrum…')} onClick={()=>command({type:'new-spectrum',id})}/></>
        :<MenuItem icon="filter" text={t('New subset')} onClick={()=>command({type:'new-subset',sourceId:id})}/>}
        {node.kind==='local'&&<MenuItem icon="export" text={t('Export to CSV…')} onClick={()=>command({type:'export',id})}/>}
        {node.kind==='local'&&linkable&&<MenuItem icon="link" text={t(active?'Edit relationship':'Link tables')} onClick={()=>command({type:'relation',id,command:'edit'})}/>}
        {active&&<><MenuItem icon="timeline-line-chart" text={t('Map experimental curves')} onClick={()=>command({type:'relation',id,command:'curves'})}/>
          <MenuItem icon="unlink" text={t('Remove relationship')} onClick={()=>command({type:'relation',id,command:'remove'})}/></>}
        <MenuItem icon="trash" text={t('Remove')} onClick={()=>removeNode(node)}/></>;
    }
    if(action?.type==='subset'||action?.type==='category')return <><MenuItem icon="edit" text={t('Rename')} onClick={()=>setRenaming(node.id)}/>
      {action.type==='subset'?<MenuItem icon="duplicate" text={t('Make a copy')} onClick={()=>command({type:'copy-subset',id:action.id})}/>
        :<li role="none" className="object-menu-color"><label>{t('Category color')}<input type="color" defaultValue={node.color}
          onChange={event=>command({type:'color-category',id:action.id,color:event.target.value})}/></label></li>}
      <MenuItem icon="trash" text={t('Delete')} onClick={()=>removeNode(node)}/></>;
    if(action?.type==='chart')return <><MenuItem icon="document-open" text={t('Open')} onClick={()=>open(action)}/>
      <MenuItem icon="edit" text={t('Rename')} onClick={()=>setRenaming(node.id)}/>
      <MenuItem icon="duplicate" text={t('Make a copy')} onClick={()=>command({type:'copy-chart',id:action.id})}/>
      {node.chart==='chain'&&<MenuItem icon="ungroup-objects" text={t('Take the chain apart')} onClick={()=>command({type:'take-apart',id:action.id})}/>}
      <MenuItem icon="control" text={t('Put on a screen')}>
        {places.filter(place=>!place.children.some(child=>child.action?.type==='placed'&&child.action.id===action.id)).map(place=>
          <MenuItem key={place.id} text={label(place)} onClick={()=>command({type:'place-chart',id:action.id,screen:place.action?.type==='screen'?place.action.id:''})}/>)}
        <MenuItem icon="plus" text={t('New screen')} onClick={()=>command({type:'place-chart',id:action.id,screen:''})}/></MenuItem>
      {!node.member&&<MenuItem icon="trash" text={t('Delete')} onClick={()=>removeNode(node)}/>}</>;
    if(action?.type==='placed')return <><MenuItem icon="document-open" text={t('Open')} onClick={()=>open(action)}/>
      <MenuItem icon="cross" text={t('Remove from the screen')} onClick={()=>removeNode(node)}/></>;
    if(action?.type==='screen')return <><MenuItem icon="document-open" text={t('Open')} onClick={()=>open(action)}/>
      <MenuItem icon="edit" text={t('Rename')} onClick={()=>setRenaming(node.id)}/>
      <MenuItem icon="duplicate" text={t('Make a copy')} onClick={()=>command({type:'copy-screen',id:action.id})}/>
      <MenuItem icon="trash" text={t('Delete')} onClick={()=>removeNode(node)}/></>;
    if(action?.type==='match'||action?.type==='strata')return <><MenuItem icon="document-open" text={t('Open')} onClick={()=>open(action)}/><MenuItem icon="trash" text={t('Delete')} onClick={()=>removeNode(node)}/></>;
    if(action?.type==='layering')return <><MenuItem icon="document-open" text={t('Open')} onClick={()=>open(action)}/>
      <MenuItem icon="th-derived" text={t('Open the table of readings')} onClick={()=>command({type:'table-of-layering',id:action.id})}/>
      <MenuItem icon="export" text={t('Export to CSV…')} onClick={()=>command({type:'export',id:action.id})}/>
      <MenuItem icon="edit" text={t('Rename')} onClick={()=>setRenaming(node.id)}/>
      <MenuItem icon="duplicate" text={t('Make a copy')} onClick={()=>command({type:'copy-layering',id:action.id})}/>
      <MenuItem icon="trash" text={t('Delete')} onClick={()=>removeNode(node)}/></>;
    if(action?.type==='spectrum')return <MenuItem icon="trash" text={t('Remove spectrum')} onClick={()=>removeNode(node)}/>;
    if(action?.type==='image')return <MenuItem icon="trash" text={t('Remove image')} onClick={()=>removeNode(node)}/>;
    return <MenuItem icon="cross" text={t('Close project')} disabled={busy} onClick={closeProject}/>;
  }

  return <div className="object-tree-area">
    <InputGroup small type="search" leftIcon="search" value={query} aria-label={t('Search objects')} placeholder={t('Search objects')}
      onValueChange={setQuery} rightElement={query?<Button small minimal icon="cross" aria-label={t('Clear search')} onClick={()=>setQuery('')}/>:undefined}/>
    <div role="tree" aria-label={t('Project objects')} className="object-tree">
      {rows.map(({node,level,position,size},index)=>{
        const text=caption(node),key='object-'+node.id,expandable=node.children.length>0,checkbox=check(node);
        return <div role="none" key={node.id} className={'object-row object-'+node.kind+(current===node.id?' object-current':'')+(screen===node.id?' object-front':'')}>
          <div role="treeitem" className="object-item" style={{paddingInlineStart:4+(level-1)*14}}
            aria-level={level} aria-posinset={position} aria-setsize={size} aria-expanded={expandable?isOpen(node):undefined}
            aria-selected={current===node.id} aria-current={screen===node.id||undefined} aria-checked={checkbox?.checked} aria-labelledby={key+'-name'} aria-describedby={text.full?key+'-caption':undefined}
            tabIndex={stop===node.id?0:-1} title={label(node)+(text.full?' · '+text.full:'')}
            ref={element=>{if(element)items.current.set(node.id,element);else items.current.delete(node.id);}}
            onFocus={()=>setFocused(node.id)} onKeyDown={event=>onKeyDown(event,index)} onClick={()=>activate(node)}>
            <span className="object-caret" aria-hidden onClick={event=>{if(expandable){event.stopPropagation();toggle(node);}}}>
              {expandable&&<Icon size={14} icon={isOpen(node)?'chevron-down':'chevron-right'}/>}</span>
            {checkbox&&<span className={'object-check'+(checkbox.checked?' object-checked':'')+(checkbox.reason?' object-check-off':'')} aria-hidden
              onClick={event=>{event.stopPropagation();toggleCheck(node);}}>{checkbox.checked&&<Icon size={12} icon="small-tick"/>}</span>}
            {node.color&&<span className="category-color" aria-hidden style={{backgroundColor:node.color}}/>}
            {(node.chart||icons[node.kind])&&<Icon size={14} icon={node.chart?chartIcons[node.chart]:icons[node.kind]}/>}
            <span className="object-name" id={key+'-name'}>{label(node)}</span>
            <span className={'object-caption'+(node.unsaved?' object-unsaved':'')} aria-hidden>{text.short}</span>
            <span hidden id={key+'-caption'}>{text.full}</span>
          </div>
          {renaming===node.id&&<Rename name={label(node)} label={t('New name')+': '+label(node)} close={keyboard=>{setRenaming(undefined);if(keyboard)focus(node.id);}}
            save={name=>{const action=renamable(node);return !!action&&command({type:`rename-${action.type}`,id:action.id,name});}}/>}
          {node.id===screenSection&&<Button minimal small icon="plus" className="object-add" tabIndex={stop===node.id?0:-1} aria-label={t('New screen')} title={t('New screen')} onClick={()=>command({type:'new-screen'})}/>}
          {node.id===modelSection&&<Button minimal small icon="plus" className="object-add" tabIndex={stop===node.id?0:-1} aria-label={t('New model')} title={t('New model')} onClick={()=>open({type:'page',page:'/models'})}/>}
          {(removable(node)||node.kind==='project'||node.action?.type==='placed')&&<Popover isOpen={menu===node.id} onInteraction={next=>setMenu(next?node.id:undefined)} placement="bottom-end"
            content={<Menu aria-label={t('Actions')+': '+label(node)}>{menuItems(node)}</Menu>}>
            <Button minimal small icon="more" className="object-menu" tabIndex={stop===node.id?0:-1} aria-label={t('Actions')+': '+label(node)}/>
          </Popover>}
        </div>;
      })}
    </div>
    {!rows.length&&<p role="status" className="note">{t('Nothing found.')}</p>}
    <div role="status" className="object-undo" hidden={removed===undefined}>{removed!==undefined&&<><span>{t('Deleted')}: {removed}</span>
      <Button small onClick={()=>command({type:'undo'})}>{t('Undo')}</Button>
      <Button small minimal icon="cross" aria-label={t('Dismiss')} onClick={()=>command({type:'forget'})}/></>}</div>
  </div>;
}

/** Replaces the name in the row. Enter saves, Escape and leaving the field keep the old name. */
function Rename({name,label,save,close}:{name:string;label:string;save:(name:string)=>boolean;close:(keyboard:boolean)=>void}){
  const {t}=useLanguage();
  const [value,setValue]=useState(name),[refused,setRefused]=useState(false);
  const field=useRef<HTMLInputElement>(null);
  // The menu that starts renaming gives the focus back when it closes.
  useEffect(()=>{
    const timer=setTimeout(()=>{field.current?.focus();field.current?.select();},120);
    return ()=>clearTimeout(timer);
  },[]);
  return <input ref={field} className="object-rename" aria-label={label} aria-invalid={refused} title={refused?t('A category with this name exists.'):undefined} maxLength={80} value={value}
    onChange={event=>{setValue(event.target.value);setRefused(false);}} onBlur={()=>close(false)}
    onKeyDown={event=>{
      event.stopPropagation();
      if(event.key==='Escape')close(true);
      else if(event.key==='Enter'){
        const next=value.trim();
        if(!next||next===name||save(next))close(true);
        else setRefused(true);
      }
    }}/>;
}
