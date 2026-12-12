import {useState} from 'react';
import {quantities} from './explorerData';
import type {UnitMappings} from './explorerData';

export default function ImportUnits({headers,units,update}:{
  headers:string[];units:UnitMappings;update:(units:UnitMappings)=>void;
}){
  const [open,setOpen]=useState(false);
  return <div className="explorer-block"><button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>Measurement quantities and source units</button>
    {open&&<>
    <p className="note">Declare the original quantity and unit for columns you want to compare or display in other units.</p>
    <div className="mapping-grid">
      {headers.map((header,index)=>{
        const mapping=units[index];
        const quantity=quantities.find(item=>item.key===mapping?.quantity);
        return <div className="mapping-row" key={header}>
          <label>{header} quantity<select aria-label={header+' quantity'} value={mapping?.quantity??''} onChange={e=>{
            const next={...units};
            if(e.target.value)next[index]={quantity:e.target.value,unit:''};
            else delete next[index];
            update(next);
          }}>
            <option value="">Unmapped</option>
            {quantities.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
          </select></label>
          <label>{header} source unit<select aria-label={header+' source unit'} value={mapping?.unit??''} disabled={!quantity} onChange={e=>update({...units,[index]:{...mapping,unit:e.target.value}})}>
            <option value="">Choose unit</option>
            {quantity?.units.map(([unit])=><option key={unit} value={unit}>{unit}</option>)}
          </select></label>
        </div>;
      })}
    </div>
    </>}
  </div>;
}
