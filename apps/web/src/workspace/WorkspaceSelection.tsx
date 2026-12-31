import {createContext, useContext, useEffect, useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {Button, Menu, MenuDivider, MenuItem, Popover} from '@blueprintjs/core';
import {useLanguage,countLabel} from '../i18n';
import type {RowCategory} from '../visualization/model';
import {MISSING_COLOR} from '../visualization/numericColor';
import {projectRelation} from '../../../../src/geolab/identity';
import type {RelationIndex} from '../../../../src/geolab/identity';
import {categoryColors,useSession} from './dataSession';
import type {Category} from './dataSession';

type Selection = {
  selected: number[] | null;
  setSelected: (rows:number[]|null)=>void;
  anchors: number[];
  selectedIds: ReadonlySet<number>;
  categoriesByRow: ReadonlyMap<number,RowCategory>;
  toggleRow: (row:number)=>void;
};
type ScientificSelection={anchors:ReadonlySet<string>;selected:ReadonlySet<string>;setSelected:(ids:string[]|null)=>void;toggleRow:(id:string)=>void;categories:ReadonlyMap<string,Category>;/** Rows that follow the selection through a relationship. */related?:number};
const SelectionContext=createContext<ScientificSelection|null>(null);
export const useScientificSelection=()=>useContext(SelectionContext);
const noCategories:readonly string[]=[];
/** Categories switched off in the panel. Their rows stay on the chart in gray. */
export const CategoriesOffContext=createContext<readonly string[]>(noCategories);

/** Categories of rows as this panel shows them. */
export function useRowCategories():(id:string)=>RowCategory|undefined{
 const categories=useScientificSelection()?.categories;
 const off=useContext(CategoriesOffContext);
 return useMemo(()=>{
  const gray=new Map<string,RowCategory>();
  return id=>{
   const category=categories?.get(id);
   if(!category||!off.includes(category.id))return category;
   let shown=gray.get(category.id);
   if(!shown)gray.set(category.id,shown={name:category.name,color:MISSING_COLOR,off:true});
   return shown;
  };
 },[categories,off]);
}

// Renderer-facing indices are resolved from stable source references on each projection.
export function useWorkspaceSelection(rows:readonly string[]):Selection|null {
 const selection=useScientificSelection();
 const categoryOf=useRowCategories();
 const categoriesByRow=useMemo(()=>{
  const categories=new Map<number,RowCategory>();
  if(selection?.categories.size)rows.forEach((id,index)=>{const category=categoryOf(id);if(category)categories.set(index,category);});
  return categories;
 },[selection?.categories,categoryOf,rows]);
 return useMemo(()=>{
  if(!selection)return null;
  // A comparison can show one record in several series, so every occurrence is highlighted.
  const positions=(ids:ReadonlySet<string>)=>ids.size?rows.flatMap((id,index)=>ids.has(id)?[index]:[]):[];
  const selected=positions(selection.selected),anchors=positions(selection.anchors);
  return {anchors,selected:selected.length?selected:null,selectedIds:new Set(selected),categoriesByRow,
   setSelected:ids=>selection.setSelected(ids?[...new Set(ids.map(index=>rows[index]).filter(Boolean))]:null),toggleRow:index=>{if(rows[index])selection.toggleRow(rows[index]);}};
 },[selection,rows,categoriesByRow]);
}

/** The selection of one screen. Categories come from the session. */
export function WorkspaceSelection({children,rows,relation,screen}:{children:ReactNode;rows:readonly string[];relation?:RelationIndex;screen:string}){
 const {categories,assigned,register,remember}=useSession(),kept=remember(screen);
 const [selected,setSelected]=useState<string[]|null>(kept.selected??null);
 useEffect(()=>{kept.selected=selected;},[kept,selected]);
 const available=useMemo(()=>new Set(rows),[rows]);
 const selectedIds=useMemo(()=>new Set((selected??[]).filter(id=>available.has(id))),[selected,available]);
 const projected=useMemo(()=>relation?projectRelation(relation,selectedIds):new Set<string>(),[relation,selectedIds]);
 const highlighted=useMemo(()=>new Set([...selectedIds,...projected]),[selectedIds,projected]);
 useEffect(()=>{
  setSelected(previous=>previous&&previous.some(id=>!available.has(id))?previous.filter(id=>available.has(id)):previous);
 },[available]);
 useEffect(()=>register(screen,{select:ids=>setSelected([...ids])}),[register,screen]);
 const byRow=useMemo(()=>{
  const byId=new Map(categories.map(category=>[category.id,category]));
  return new Map([...assigned].flatMap(([row,id])=>{const category=byId.get(id);return category?[[row,category] as const]:[];}));
 },[categories,assigned]);
 const value=useMemo<ScientificSelection>(()=>({anchors:selectedIds,selected:highlighted,setSelected,categories:byRow,related:relation?projected.size:undefined,
  toggleRow(row){
   setSelected(previous=>{
    const ids=new Set(previous??[]);
    if(ids.has(row)||projected.has(row)){
     ids.delete(row);
     if(relation)for(const anchor of projectRelation(relation,[row]))ids.delete(anchor);
    }
    else ids.add(row);
    return ids.size?[...ids]:null;
   });
  }}),[selectedIds,highlighted,byRow,projected,relation]);
 return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

/** What can be done with the selected rows. The line keeps its height, so the chart below does not move. */
export function SelectionActions(){
 const {t,language}=useLanguage();
 const {categories,saveCategory,assign}=useSession();
 const selection=useScientificSelection();
 const [open,setOpen]=useState(false);
 if(!selection)return null;
 const rows=selection.anchors,count=rows.size;
 return <div className="selection-actions" role="group" aria-label={t('Selected rows')}>
  <span aria-live="polite" className={count?'':'note'}>{count?<>{count.toLocaleString(language)}{t(' selected rows')}{selection.related!==undefined&&<> · {selection.related} {countLabel(language,'relatedRows',selection.related)}</>}</>:t('Select points or rows to work with them.')}</span>
  {count>0&&<>
   <Popover isOpen={open} onInteraction={setOpen} placement="bottom-start" content={<div className="category-menu">
     {!!categories.length&&<Menu aria-label={t('Assign category')}>{categories.map(category=><MenuItem key={category.id} text={category.name}
      icon={<span className="category-color" style={{backgroundColor:category.color}}/>} onClick={()=>{assign(rows,category.id);setOpen(false);}}/>)}<MenuDivider/></Menu>}
     <NewCategory names={categories.map(category=>category.name)} create={(name,color)=>{
      const category={id:crypto.randomUUID(),name,color};
      saveCategory(category);assign(rows,category.id);setOpen(false);
     }}/></div>}>
    <Button small icon="tag" rightIcon="caret-down">{t('Assign category')}</Button>
   </Popover>
   <Button small disabled={![...rows].some(id=>selection.categories.has(id))} onClick={()=>assign(rows,null)}>{t('Remove category')}</Button>
   <Button small icon="cross" onClick={()=>selection.setSelected(null)}>{t('Clear selection')}</Button>
  </>}
 </div>;
}
function NewCategory({names,create}:{names:readonly string[];create:(name:string,color:string)=>void}){
 const {t}=useLanguage();
 const [name,setName]=useState('');
 const [color,setColor]=useState(categoryColors[names.length%categoryColors.length]);
 const trimmed=name.trim(),taken=names.includes(trimmed);
 return <form aria-label={t('New category')} onSubmit={event=>{event.preventDefault();if(trimmed&&!taken)create(trimmed,color);}}>
  <label>{t('Category name')}<input value={name} maxLength={60} autoFocus onChange={event=>setName(event.target.value)}/></label>
  <label>{t('Category color')}<input type="color" value={color} onChange={event=>setColor(event.target.value)}/></label>
  {taken&&<p role="alert">{t('A category with this name exists.')}</p>}
  <Button small type="submit" intent="primary" disabled={!trimmed||taken}>{t('Create and assign')}</Button>
 </form>;
}
