import type {ReactNode} from 'react';

const mime='application/x-geolab-axis-field';
export default function AxisField({scope,label,value,onChange,allows,children}:{
  scope:string;label:string;value:number;onChange:(field:number)=>void;allows:(field:number)=>boolean;children:ReactNode;
}){
  return <label onDragOver={event=>{
    if(event.dataTransfer.types.includes(mime))event.preventDefault();
  }} onDrop={event=>{
    if(!event.dataTransfer.types.includes(mime))return;
    event.preventDefault();
    try{
      const payload=JSON.parse(event.dataTransfer.getData(mime));
      if(payload.scope===scope&&Number.isInteger(payload.field)&&allows(payload.field))onChange(payload.field);
    }catch{return;}
  }}>
    <span className="axis-drag" draggable onDragStart={event=>{
      event.dataTransfer.setData(mime,JSON.stringify({scope,field:value}));
      event.dataTransfer.effectAllowed='copy';
    }}>{label}</span>
    <select aria-label={label} value={value} onChange={event=>onChange(Number(event.target.value))}>{children}</select>
  </label>;
}
