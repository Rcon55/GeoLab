import {useCallback,useRef,useState} from 'react';

/** What is dragged. `dragged` has the last place at once: the button can come up before the page has drawn the last move. */
export function useDrag<T>(){
  const [drag,show]=useState<T|null>(null),dragged=useRef<T|null>(null);
  const setDrag=useCallback((next:T|null)=>{dragged.current=next;show(next);},[]);
  return {drag,setDrag,dragged};
}
