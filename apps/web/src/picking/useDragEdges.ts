import {useEffect,useRef} from 'react';
import {limitInterval} from '../logs/trackModel';
import type {Interval} from '../logs/trackModel';

const edge=24;
/** While something is dragged, the tracks move on near their edges, and Escape lets go. */
export function useDragEdges(dragging:boolean,state:{interval:Interval;full:Interval;setInterval:(interval:Interval)=>void;/** Of the plot, px. */height:number;margin:number;/** Nothing moves on while it holds. */still:boolean;/** Place of the pointer, px. */pointer:()=>number;cancel:()=>void}){
  const latest=useRef(state);
  latest.current=state;
  useEffect(()=>{
    if(!dragging)return;
    const timer=window.setInterval(()=>{
      const {interval,full,setInterval,height,margin,still,pointer}=latest.current,y=pointer(),length=interval.to-interval.from;
      const share=y<edge?y/edge-1:y>height+2*margin-edge?(y-height-2*margin)/edge+1:0;
      if(!share||still)return;
      const by=length*.03*Math.max(-1,Math.min(1,share)),next=limitInterval({from:interval.from+by,to:interval.to+by},full);
      if(next.from!==interval.from)setInterval(next);
    },60);
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();latest.current.cancel();}};
    window.addEventListener('keydown',key,true);
    return ()=>{window.clearInterval(timer);window.removeEventListener('keydown',key,true);};
  },[dragging]);
}
