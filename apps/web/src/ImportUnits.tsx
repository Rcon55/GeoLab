import {useTranslation} from "./i18n";
import {useState} from 'react';
import {unitEntries} from '../../../src/geolab/units/dictionary.ts';
import {useQuantities} from './dictionary/quantities';
import type {UnitMappings} from './explorerData';

export default function ImportUnits({headers,units,update}:{
  headers:string[];units:UnitMappings;update:(units:UnitMappings)=>void;
}){
 const t=useTranslation();
  const {choices}=useQuantities();
  const [open,setOpen]=useState(false);
  return <div className="explorer-block"><button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{t("Measurement quantities and source units")}</button>
    {open&&<>
    <p className="note">{t("Declare the original quantity and unit for columns you want to compare or display in other units.")}</p>
    <div className="mapping-grid">
      {headers.map((header,index)=>{
        const mapping=units[index];
        const quantity=mapping?.quantity;
        return <div className="mapping-row" key={header}>
          <label>{header}{t(" quantity")}<select aria-label={header+t(" quantity")} value={mapping?.quantity??''} onChange={e=>{
            const next={...units};
            if(e.target.value)next[index]={quantity:e.target.value,unit:''};
            else delete next[index];
            update(next);
          }}>
            <option value="">{t("Unmapped")}</option>
            {choices.map(({id,label})=><option key={id} value={id}>{label}</option>)}
          </select></label>
          <label>{header}{t(" source unit")}<select aria-label={header+t(" source unit")} value={mapping?.unit??''} disabled={!quantity} onChange={e=>update({...units,[index]:{...mapping,unit:e.target.value}})}>
            <option value="">{t("Choose unit")}</option>
            {quantity&&unitEntries(quantity).map(([unit])=><option key={unit} value={unit}>{unit}</option>)}
          </select></label>
        </div>;
      })}
    </div>
    </>}
  </div>;
}
