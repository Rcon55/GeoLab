import {useLanguage} from "./i18n";
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Button, Icon, Tag } from '@blueprintjs/core';
import type { IconName } from '@blueprintjs/core';

export const pages = [
  {path:'/',title:'Overview',description:'Choose a research tool and start a session.',icon:'home',group:'General'},
  {path:'/import',title:'Import',description:'Open local CSV, TSV and Excel files, review columns and units.',icon:'import',group:'Data'},
  {path:'/database',title:'Database Browser',description:'Browse scientific releases, samples, experiments and results.',icon:'database',group:'Data'},
  {path:'/datasets',title:'Open Data',description:'Discover research sources and check provenance.',icon:'book',group:'Data'},
  {path:'/manager',title:'Data Manager',description:'Restricted research intake and original files.',icon:'folder-open',group:'Data'},
  {path:'/workspace',title:'Workspace',description:'Filter and compare datasets in charts and tables.',icon:'layout',group:'Analysis'},
  {path:'/capillary',title:'Capillary Lab',description:'Experimental pressure–saturation curves and hydrostatic pressure.',icon:'lab-test',group:'Modeling'},
] as const satisfies readonly {path:string;title:string;description:string;icon:IconName;group:string}[];
export type Page=typeof pages[number]['path'];
const pathname=()=>location.pathname.replace(/\/$/,'')||'/';
/** Current address of a page that was moved or had a hash address. */
export function redirectedPage():Page|undefined{
  const moved:Record<string,Page>={'/explorer':'/workspace'};
  const hashes:Record<string,Page>={'#explorer':'/workspace','#data':'/datasets','#lab':'/capillary'};
  return moved[pathname()]??(pathname()==='/'?hashes[location.hash]:undefined);
}
export function currentPage():Page|null{
  return redirectedPage()??pages.find(p=>p.path===pathname())?.path??null;
}
type Theme='light'|'dark';
function readPreference(key:string,fallback:string){try{return localStorage.getItem(key)??fallback;}catch{return fallback;}}
function savePreference(key:string,value:string){try{localStorage.setItem(key,value);}catch{/* Private browsing: session only. */}}
export function StudioShell({page,navigate,children}:{page:Page|null;navigate:(e:MouseEvent<HTMLAnchorElement>,path:Page)=>void;children:ReactNode}){
 const {language,setLanguage,t}=useLanguage();
  const [theme,setTheme]=useState<Theme>(()=>readPreference('geolab.theme','light')==='dark'?'dark':'light');
  const [collapsed,setCollapsed]=useState(()=>readPreference('geolab.sidebar','expanded')==='collapsed');
  useEffect(()=>{
    document.body.classList.toggle('bp6-dark',theme==='dark');
    document.documentElement.dataset.theme=theme;
    savePreference('geolab.theme',theme);
    return ()=>{document.body.classList.remove('bp6-dark');delete document.documentElement.dataset.theme;};
  },[theme]);
  useEffect(()=>savePreference('geolab.sidebar',collapsed?'collapsed':'expanded'),[collapsed]);
  const active=pages.find(p=>p.path===page);
  return <div className={'studio-shell'+(collapsed?' studio-collapsed':'')}>
    <a className="studio-skip" href="#studio-content">{t("Skip to content")}</a>
    <aside className="studio-sidebar" aria-label={t("Studio sidebar")}>
      <div className="studio-brand"><a href="/" onClick={e=>navigate(e,'/')} aria-label={t("GeoLab home")}><Icon icon="layers" size={24}/><span className="studio-nav-label">GeoLab <small>STUDIO</small></span></a></div>
      <nav aria-label={t("Modules")} className="studio-nav">
        {['General','Data','Analysis','Modeling'].map(group=><div key={group} className="studio-nav-group"><div className="studio-nav-heading">{t(group)}</div>{pages.filter(p=>p.group===group).map(p=><a key={p.path} className={'bp6-button bp6-minimal studio-nav-link'+(page===p.path?' bp6-active':'')} aria-label={t(p.title)} title={t(p.title)} href={p.path} aria-current={page===p.path?'page':undefined} onClick={e=>navigate(e,p.path)}><Icon icon={p.icon}/><span className="studio-nav-label">{t(p.title)}</span></a>)}</div>)}
      </nav>
      <div className="studio-side-bottom"><a href="https://github.com/Rcon55/GeoLab" target="_blank" rel="noreferrer" className="bp6-button bp6-minimal studio-nav-link" aria-label={t("Source on GitHub")} title={t("Source on GitHub")}><Icon icon="code"/><span className="studio-nav-label">{t("Source on GitHub")}</span></a></div>
    </aside>
    <div className="studio-body">
      <header className="studio-topbar">
        <Button minimal icon={collapsed?'chevron-right':'chevron-left'} aria-label={collapsed?t("Expand navigation"):t("Collapse navigation")} title={collapsed?t("Expand navigation"):t("Collapse navigation")} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}/>
        <div className="studio-breadcrumb"><span>{t("Studio")}</span><Icon icon="chevron-right" size={12}/><strong>{t(active?.title??'Page not found')}</strong></div>
        <div className="studio-topbar-end"><label className="studio-language"><Icon icon="globe"/><select aria-label={t("Language")} value={language} onChange={event=>setLanguage(event.target.value==='ru'?'ru':'en')}><option value="ru" lang="ru">Русский</option><option value="en" lang="en">English</option></select></label><Tag minimal>PRE-ALPHA</Tag><Button minimal icon={theme==='dark'?'flash':'moon'} aria-label={theme==='dark'?t("Switch to light theme"):t("Switch to dark theme")} title={theme==='dark'?t("Switch to light theme"):t("Switch to dark theme")} onClick={()=>setTheme(t=>t==='dark'?'light':'dark')}/></div>
      </header>
      <main id="studio-content" className="studio-content" tabIndex={-1}>{children}</main>
      <footer className="studio-status"><span>{t("Research prototype · Not validated for operational decisions")}</span><span>GeoLab Studio</span></footer>
    </div>
  </div>;
}
