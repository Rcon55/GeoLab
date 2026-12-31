import {useEffect,useMemo,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {Button,Icon,InputGroup,Menu,MenuItem,Popover} from '@blueprintjs/core';
import type {IconName} from '@blueprintjs/core';
import {quantities} from '../explorerData';
import {useLanguage} from '../i18n';
import {logQuantities} from '../../../../src/geolab/well_logs';
import {objectTree,searchTree,visibleRows} from './nodes';
import type {ObjectAction,ObjectNode,ObjectState} from './nodes';

const icons:Partial<Record<ObjectNode['kind'],IconName>>={
  project:'projects',local:'th',public:'globe-network',records:'th-list',log:'timeline-line-chart',screen:'control',model:'function',
};

/** The objects of the session, as an ARIA tree with one tab stop. */
export default function ObjectTree({state,current,open,remove,closeProject,busy}:{
  state:ObjectState;current:string|null;open:(action:ObjectAction)=>void;
  remove:(id:string)=>void;closeProject:()=>void;busy:boolean;
}){
  const {language,t}=useLanguage();
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [focused,setFocused]=useState<string>();
  const [menu,setMenu]=useState<string>();
  const items=useRef(new Map<string,HTMLElement>());
  const typed=useRef({text:'',at:0});
  const {datasets,publicDatasets,logs,project}=state;
  const nodes=useMemo(()=>objectTree({datasets,publicDatasets,logs,project}),[datasets,publicDatasets,logs,project]);
  const label=(node:ObjectNode)=>node.translated?t(node.name):node.name;
  const found=useMemo(()=>searchTree(nodes,query,label),[nodes,query,t]);
  const isOpen=(node:ObjectNode)=>found.open.has(node.id)||(expanded[node.id]??node.kind==='section');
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
  const removable=(node:ObjectNode)=>node.action?.type==='dataset'?node.action.id:undefined;
  function removeNode(node:ObjectNode){
    const id=removable(node);
    if(!id)return;
    lost.current=rows.findIndex(row=>row.node===node);
    remove(id);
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
    }else if(event.key==='Enter'||event.key===' ')activate(node);
    else if(event.key==='Delete'&&removable(node))removeNode(node);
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
      const quantity=t(quantities.find(item=>item.key===node.quantity)?.label??'');
      return {short:node.unit??'',full:node.quantity?[quantity,node.unit].filter(Boolean).join(', '):t('No unit declared')};
    }
    if(node.kind==='curve')return {short:node.unit??'',full:[node.quantity&&t(logQuantities[node.quantity].label),node.unit].filter(Boolean).join(', ')||t('No unit declared')};
    if(node.kind==='project'){const text=t(node.unsaved?'Not saved':'Project');return {short:text,full:node.unsaved?t('Project')+' · '+text:text};}
    const count=node.count?.toLocaleString(language)??'';
    if(node.kind==='local'||node.kind==='public')return {short:count,full:t(node.kind==='local'?'Local':'Public')+' · '+count};
    if(node.kind==='log')return {short:count,full:t('Well logs')+' · '+count};
    if(node.kind==='section'&&!node.children.length)return {short:t('Empty'),full:t('Empty')};
    return {short:count,full:count};
  }

  return <div className="object-tree-area">
    <InputGroup small type="search" leftIcon="search" value={query} aria-label={t('Search objects')} placeholder={t('Search objects')}
      onValueChange={setQuery} rightElement={query?<Button small minimal icon="cross" aria-label={t('Clear search')} onClick={()=>setQuery('')}/>:undefined}/>
    <div role="tree" aria-label={t('Project objects')} className="object-tree">
      {rows.map(({node,level,position,size},index)=>{
        const text=caption(node),key='object-'+node.id,expandable=node.children.length>0;
        return <div role="none" key={node.id} className={'object-row object-'+node.kind+(current===node.id?' object-current':'')}>
          <div role="treeitem" className="object-item" style={{paddingInlineStart:4+(level-1)*14}}
            aria-level={level} aria-posinset={position} aria-setsize={size} aria-expanded={expandable?isOpen(node):undefined}
            aria-selected={current===node.id} aria-labelledby={key+'-name'} aria-describedby={text.full?key+'-caption':undefined}
            tabIndex={stop===node.id?0:-1} title={label(node)+(text.full?' · '+text.full:'')}
            ref={element=>{if(element)items.current.set(node.id,element);else items.current.delete(node.id);}}
            onFocus={()=>setFocused(node.id)} onKeyDown={event=>onKeyDown(event,index)} onClick={()=>activate(node)}>
            <span className="object-caret" aria-hidden onClick={event=>{if(expandable){event.stopPropagation();toggle(node);}}}>
              {expandable&&<Icon size={14} icon={isOpen(node)?'chevron-down':'chevron-right'}/>}</span>
            {icons[node.kind]&&<Icon size={14} icon={icons[node.kind]}/>}
            <span className="object-name" id={key+'-name'}>{label(node)}</span>
            <span className={'object-caption'+(node.unsaved?' object-unsaved':'')} aria-hidden>{text.short}</span>
            <span hidden id={key+'-caption'}>{text.full}</span>
          </div>
          {(removable(node)||node.kind==='project')&&<Popover isOpen={menu===node.id} onInteraction={next=>setMenu(next?node.id:undefined)} placement="bottom-end"
            content={<Menu aria-label={t('Actions')+': '+label(node)}>{node.kind==='project'
              ?<MenuItem icon="cross" text={t('Close project')} disabled={busy} onClick={closeProject}/>
              :<MenuItem icon="trash" text={t('Remove')} onClick={()=>removeNode(node)}/>}</Menu>}>
            <Button minimal small icon="more" className="object-menu" tabIndex={stop===node.id?0:-1} aria-label={t('Actions')+': '+label(node)}/>
          </Popover>}
        </div>;
      })}
    </div>
    {!rows.length&&<p role="status" className="note">{t('Nothing found.')}</p>}
  </div>;
}
