import {Menu,MenuDivider,MenuItem} from '@blueprintjs/core';
import {countLabel,useLanguage} from '../i18n';
import {rockLabel,rockStyle} from './layering';
import type {Rock} from './layering';
import type {PickingTools} from './usePicking';

export const Swatch=({rock}:{rock?:Pick<Rock,'color'|'pattern'>})=><span className="rock-swatch" aria-hidden style={rock&&rockStyle(rock)}/>;
/** Rocks for the chosen beds. */
export default function RockList({tools:{rocks,layers,chosen,edit,clearChosen},close,editRocks}:{tools:PickingTools;close:()=>void;editRocks:()=>void}){
  const {t,language}=useLanguage();
  const beds=layers.beds.filter(bed=>chosen.includes(bed.id)),own=new Set(beds.map(bed=>bed.rock)),common=own.size===1?[...own][0]:undefined,skipped=beds.length>0&&beds.every(bed=>bed.skip);
  const apply=(patch:Parameters<typeof edit>[1])=>{edit(chosen,patch);clearChosen();close();};
  const item=(id:string|null,name:string,rock?:Rock)=><MenuItem key={id??''} roleStructure="listoption" selected={common===id} icon={<Swatch rock={rock}/>} text={name} onClick={()=>apply({rock:id})}/>;
  return <Menu aria-label={t('Lithology')} role="listbox" className="rock-list">
    <MenuDivider title={t('Lithology')+(beds.length>1?': '+beds.length.toLocaleString(language)+' '+countLabel(language,'beds',beds.length):'')}/>
    {rocks.map(rock=>item(rock.id,rockLabel(rock,t),rock))}
    {item(null,t('Not set'))}
    <MenuDivider/>
    <MenuItem roleStructure="listoption" selected={skipped} icon={<span className="rock-swatch pick-skip" aria-hidden/>} text={t('Do not interpret')} onClick={()=>apply({skip:!skipped})}/>
    <MenuItem roleStructure="listoption" icon="edit" text={t('Edit the list of rocks…')} onClick={editRocks}/>
  </Menu>;
}
