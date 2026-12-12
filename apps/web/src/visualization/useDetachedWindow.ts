import {useLanguage} from '../i18n';
import { useEffect, useRef, useState } from 'react';

type Detached = { win: Window; target: HTMLElement };

// A child window of the existing workspace, not a second application or data copy.
export function useDetachedWindow(title: string) {
  const {language}=useLanguage();
  const active = useRef<Detached | null>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [error, setError] = useState('');
  function dock() {
    const item=active.current;
    active.current=null;
    setTarget(null);
    if(item && !item.win.closed) item.win.close();
  }
  function focus() {
    if(active.current && !active.current.win.closed) active.current.win.focus();
  }
  function detach() {
    if(active.current && !active.current.win.closed) { focus(); return; }
    setError('');
    // Called directly by a user gesture. Same-origin access is intentional:
    // React portal shares the existing state; there is no postMessage or storage.
    const win=window.open('', '_blank', 'popup,width=1240,height=800');
    if(!win) {setError('The browser blocked the chart window. Allow pop-ups for GeoLab or keep the chart here.');return;}
    try {
      const doc=win.document;
      doc.title=title;
      doc.documentElement.lang=document.documentElement.lang||'en';
      const meta=doc.createElement('meta');
      meta.name='viewport';meta.content='width=device-width, initial-scale=1';
      doc.head.appendChild(meta);
      for(const style of document.querySelectorAll('style,link[rel="stylesheet"]')){
        const clone=style.cloneNode(true) as HTMLElement;
        if(style instanceof HTMLLinkElement) clone.setAttribute('href',style.href);
        doc.head.appendChild(clone);
      }
      doc.body.className='geolab-popout-body'+(document.body.classList.contains('bp6-dark')?' bp6-dark':'');
      doc.documentElement.dataset.theme=document.documentElement.dataset.theme??'light';
      const node=doc.createElement('div');
      node.className='geolab-popout-root';
      doc.body.appendChild(node);
      active.current={win,target:node};
      setTarget(node);
    }catch{
      win.close();
      setError('Could not open a same-origin chart window. The chart remains in the workspace.');
    }
  }
  useEffect(()=>{
    if(target){
      target.ownerDocument.title=title;
      target.ownerDocument.documentElement.lang=language;
    }
  },[target,title,language]);
  useEffect(()=>{
    // Also handles manual close or navigation away from the child.
    const timer=window.setInterval(()=>{
      const item=active.current;
      if(!item)return;
      let detached=false;
      try{detached=item.win.closed||!item.win.document.body.contains(item.target);}catch{detached=true;}
      if(detached){active.current=null;setTarget(null);}
      else {const doc=item.win.document;const dark=document.body.classList.contains('bp6-dark');doc.body.classList.toggle('bp6-dark',dark);doc.documentElement.dataset.theme=dark?'dark':'light';}
    },300);
    const closeChild=()=>{
      const item=active.current;active.current=null;
      if(item&&!item.win.closed)item.win.close();
    };
    window.addEventListener('pagehide',closeChild);
    return ()=>{window.clearInterval(timer);window.removeEventListener('pagehide',closeChild);closeChild();};
  },[]);
  return {target,error,detach,dock,focus};
}
