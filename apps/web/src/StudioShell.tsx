import {useEffect,useRef,useState} from 'react';
import type {CSSProperties,ReactNode} from 'react';
import {Button,Icon,Tag} from '@blueprintjs/core';
import {useLanguage} from './i18n';

type Theme='light'|'dark';
function readPreference(key:string,fallback:string){try{return localStorage.getItem(key)??fallback;}catch{return fallback;}}
function savePreference(key:string,value:string){try{localStorage.setItem(key,value);}catch{/* Private browsing: session only. */}}

const panelWidth={min:240,max:420,initial:280};
const limitWidth=(width:number)=>Math.min(panelWidth.max,Math.max(panelWidth.min,Math.round(width)||panelWidth.initial));
const narrowScreen='(max-width: 960px)';

function useNarrow(){
  const [narrow,setNarrow]=useState(()=>matchMedia(narrowScreen).matches);
  useEffect(()=>{
    const query=matchMedia(narrowScreen),update=()=>setNarrow(query.matches);
    query.addEventListener('change',update);
    return ()=>query.removeEventListener('change',update);
  },[]);
  return narrow;
}

/**
 * The object panel on the left and the work area on the right.
 * `attention` is a message of the panel that must be seen, so a collapsed panel opens for it.
 */
export function StudioShell({commands,tree,attention,place,children}:{
  commands:ReactNode;tree:ReactNode;attention:unknown;
  /** Identifies the open object. A change closes the panel where it covers the work area. */
  place:string;children:ReactNode;
}){
  const {language,setLanguage,t}=useLanguage();
  const [theme,setTheme]=useState<Theme>(()=>readPreference('geolab.theme','light')==='dark'?'dark':'light');
  const [folded,setFolded]=useState(()=>readPreference('geolab.sidebar','expanded')==='collapsed');
  const [width,setWidth]=useState(()=>limitWidth(Number(readPreference('geolab.objects.width',String(panelWidth.initial)))));
  const narrow=useNarrow();
  const [covering,setCovering]=useState(false);
  const drag=useRef<{x:number;width:number}|null>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  const collapsed=narrow?!covering:folded;
  useEffect(()=>{
    document.body.classList.toggle('bp6-dark',theme==='dark');
    document.documentElement.dataset.theme=theme;
    savePreference('geolab.theme',theme);
    return ()=>{document.body.classList.remove('bp6-dark');delete document.documentElement.dataset.theme;};
  },[theme]);
  useEffect(()=>savePreference('geolab.sidebar',folded?'collapsed':'expanded'),[folded]);
  useEffect(()=>savePreference('geolab.objects.width',String(width)),[width]);
  useEffect(()=>setCovering(false),[place,narrow]);
  useEffect(()=>{if(attention){setFolded(false);setCovering(true);}},[attention]);
  const setCollapsed=(next:boolean)=>narrow?setCovering(!next):setFolded(next);
  const label=t(collapsed?'Expand object panel':'Collapse object panel');
  const themeLabel=t(theme==='dark'?'Switch to light theme':'Switch to dark theme');
  return <div className={'studio-shell'+(collapsed?' studio-collapsed':'')+(narrow&&covering?' studio-covering':'')} style={{'--objects-width':width+'px'} as CSSProperties}>
    <a className="studio-skip" href="#studio-content">{t("Skip to content")}</a>
    <aside className="object-panel" aria-label={t('Objects')} onKeyDown={event=>{
      if(event.key==='Escape'&&narrow&&covering){setCovering(false);toggle.current?.focus();}
    }}>
      <div className="object-panel-heading">
        <span className="object-panel-brand"><Icon icon="layers" size={18}/>GeoLab <Tag minimal>PRE-ALPHA</Tag></span>
        <Button ref={toggle} minimal small icon={collapsed?'chevron-right':'chevron-left'} aria-label={label} title={label} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}/>
      </div>
      {commands}
      {tree}
      <div className="object-panel-footer">
        <p className="note">{t("Research prototype · Not validated for operational decisions")}</p>
        <label className="studio-language"><Icon icon="globe"/><select aria-label={t("Language")} value={language} onChange={event=>setLanguage(event.target.value==='ru'?'ru':'en')}><option value="ru" lang="ru">Русский</option><option value="en" lang="en">English</option></select></label>
        <Button minimal small icon={theme==='dark'?'flash':'moon'} aria-label={themeLabel} title={themeLabel} onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}/>
        <a href="https://github.com/Rcon55/GeoLab" target="_blank" rel="noreferrer" className="bp6-button bp6-minimal bp6-small" aria-label={t("Source on GitHub")} title={t("Source on GitHub")}><Icon icon="code"/></a>
      </div>
    </aside>
    {!collapsed&&!narrow&&<div className="object-panel-resize" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={t('Resize object panel')}
      aria-valuemin={panelWidth.min} aria-valuemax={panelWidth.max} aria-valuenow={width}
      onPointerDown={event=>{
        if(event.button!==0)return;
        drag.current={x:event.clientX,width};
        event.currentTarget.setPointerCapture(event.pointerId);
      }} onPointerMove={event=>{if(drag.current)setWidth(limitWidth(drag.current.width+event.clientX-drag.current.x));}}
      onLostPointerCapture={()=>{drag.current=null;}} onDoubleClick={()=>setWidth(panelWidth.initial)}
      onKeyDown={event=>{
        const next=event.key==='ArrowLeft'?width-20:event.key==='ArrowRight'?width+20:event.key==='Home'?panelWidth.min:event.key==='End'?panelWidth.max:null;
        if(next!==null){event.preventDefault();setWidth(limitWidth(next));}
      }}/>}
    {narrow&&covering&&<div className="object-panel-backdrop" onClick={()=>setCovering(false)}/>}
    <main id="studio-content" className="studio-content" tabIndex={-1}>{children}</main>
  </div>;
}
