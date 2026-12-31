import {useState} from 'react';
import type {ReactNode} from 'react';
import {Button,Popover} from '@blueprintjs/core';
import {fillMessage,useTranslation} from '../i18n';

/** Short help of one parameter. It opens by hovering, by a touch and from the keyboard. */
export default function ModelHelp({label,children}:{label:string;children:ReactNode}){
  const t=useTranslation();
  const [pinned,setPinned]=useState(false),[hovered,setHovered]=useState(false);
  return <Popover isOpen={pinned||hovered} placement="top" autoFocus={false} enforceFocus={false} shouldReturnFocusOnClose={false}
    onInteraction={open=>{if(!open){setPinned(false);setHovered(false);}}} content={<div className="model-help" role="note"><p>{children}</p></div>}>
    <Button small minimal icon="help" aria-label={fillMessage(t('Help: {name}'),{name:label})} aria-expanded={pinned||hovered}
      onClick={event=>{event.stopPropagation();setPinned(!pinned);setHovered(false);}} onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
      onKeyDown={event=>{if(event.key==='Escape'&&pinned){event.stopPropagation();setPinned(false);}}}/>
  </Popover>;
}
