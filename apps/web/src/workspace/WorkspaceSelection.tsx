import {createContext, useContext, useEffect, useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {Button, HTMLSelect} from '@blueprintjs/core';
import {useLanguage,countLabel} from '../i18n';
import type {RowCategory} from '../visualization/model';
import {projectRelation} from '../../../../src/geolab/identity';
import type {RelationIndex} from '../../../../src/geolab/identity';

type Category = RowCategory & {id:string};
type Selection = {
  selected: number[] | null;
  setSelected: (rows:number[]|null)=>void;
  anchors: number[];
  selectedIds: ReadonlySet<number>;
  categoriesByRow: ReadonlyMap<number,Category>;
  toggleRow: (row:number)=>void;
};
type ScientificSelection={anchors:ReadonlySet<string>;selected:ReadonlySet<string>;setSelected:(ids:string[]|null)=>void;toggleRow:(id:string)=>void;categories:ReadonlyMap<string,Category>};
const SelectionContext=createContext<ScientificSelection|null>(null);
const colors=['#c2410c','#7c3aed','#047857','#0369a1','#be185d','#a16207'];
export const useScientificSelection=()=>useContext(SelectionContext);

// Renderer-facing indices are resolved from stable source references on each projection.
export function useWorkspaceSelection(rows:readonly string[]):Selection|null {
 const selection=useScientificSelection();
 const indices=useMemo(()=>new Map(rows.map((id,index)=>[id,index])),[rows]);
 const categoriesByRow=useMemo(()=>{
  const categories=new Map<number,Category>();
  for(const [id,category] of selection?.categories??[]){const index=indices.get(id);if(index!==undefined)categories.set(index,category);}
  return categories;
 },[selection?.categories,indices]);
 return useMemo(()=>{
  if(!selection)return null;
  const selected:number[]=[];
  for(const id of selection.selected){const index=indices.get(id);if(index!==undefined)selected.push(index);}
  const anchors=Array.from(selection.anchors,id=>indices.get(id)).filter((index):index is number=>index!==undefined);
  return {anchors,selected:selected.length?selected:null,selectedIds:new Set(selected),categoriesByRow,
   setSelected:ids=>selection.setSelected(ids?.map(index=>rows[index]).filter(Boolean)??null),toggleRow:index=>{if(rows[index])selection.toggleRow(rows[index]);}};
 },[selection,rows,indices,categoriesByRow]);
}

export function WorkspaceSelection({children,enabled,rows,relation}:{children:ReactNode;enabled:boolean;rows:readonly string[];relation?:RelationIndex}){
 const {t,language}=useLanguage();
 const [selected,setSelected]=useState<string[]|null>(null);
 const [categories,setCategories]=useState<Category[]>([]);
 const [categoriesByRow,setCategoriesByRow]=useState<ReadonlyMap<string,Category>>(()=>new Map());
 const [name,setName]=useState('');
 const [color,setColor]=useState(colors[0]);
 const [target,setTarget]=useState('');
 const available=useMemo(()=>new Set(rows),[rows]);
 const selectedIds=useMemo(()=>new Set((selected??[]).filter(id=>available.has(id))),[selected,available]);
 const projected=useMemo(()=>relation?projectRelation(relation,selectedIds):new Set<string>(),[relation,selectedIds]);
 const highlighted=useMemo(()=>new Set([...selectedIds,...projected]),[selectedIds,projected]);
 useEffect(()=>{
  setSelected(previous=>previous&&previous.some(id=>!available.has(id))?previous.filter(id=>available.has(id)):previous);
  setCategoriesByRow(previous=>[...previous.keys()].some(id=>!available.has(id))?new Map([...previous].filter(([id])=>available.has(id))):previous);
 },[available]);
 const counts=useMemo(()=>{
  const result=new Map<string,number>();
  for(const category of categoriesByRow.values())result.set(category.id,(result.get(category.id)??0)+1);
  return result;
 },[categoriesByRow]);
 function toggleRow(row:string){
  setSelected(previous=>{
   const ids=new Set(previous??[]);
   if(ids.has(row)||projected.has(row)){
    ids.delete(row);
    if(relation)for(const anchor of projectRelation(relation,[row]))ids.delete(anchor);
   }
   else ids.add(row);
   return ids.size?[...ids]:null;
  });
 }
 function assign(category:Category|null){
  setCategoriesByRow(previous=>{
   const next=new Map(previous);
   for(const id of selectedIds){
    if(category)next.set(id,category);
    else next.delete(id);
   }
   return next;
  });
 }
 const trimmed=name.trim();
 const canCreate=!!selectedIds.size&&!!trimmed&&!categories.some(category=>category.name===trimmed);
 if(!enabled)return children;
 return <SelectionContext.Provider value={{anchors:selectedIds,selected:highlighted,setSelected,categories:categoriesByRow,toggleRow}}>
  <details className="workspace-selection">
   <summary>{t('Selection categories')} <span className="note" aria-live="polite">{selectedIds.size}{t(' selected rows')}{relation&&<> · {projected.size} {countLabel(language,'relatedRows',projected.size)}</>}</span></summary>
   <div className="dock-controls workspace-category-actions">
    <form className="dock-controls" onSubmit={event=>{
     event.preventDefault();
     if(!canCreate)return;
     const category={id:crypto.randomUUID(),name:trimmed,color};
     setCategories(previous=>[...previous,category]);
     setTarget(category.id);
     assign(category);
     setName('');
     setColor(colors[(categories.length+1)%colors.length]);
    }}>
     <label>{t('Category name')}<input aria-label={t('Category name')} value={name} maxLength={60} onChange={event=>setName(event.target.value)}/></label>
     <label>{t('Category color')}<input type="color" aria-label={t('Category color')} value={color} onChange={event=>setColor(event.target.value)}/></label>
     <Button small type="submit" disabled={!canCreate}>{t('Create and assign')}</Button>
    </form>
    {!!categories.length&&<>
     <label>{t('Existing category')}<HTMLSelect aria-label={t('Existing category')} value={target} onChange={event=>setTarget(event.target.value)}
      options={categories.map(category=>({label:category.name,value:category.id}))}/></label>
     <Button small disabled={!selectedIds.size||!target}
      onClick={()=>{const category=categories.find(item=>item.id===target);if(category)assign(category);}}>{t('Assign category')}</Button>
     <Button small disabled={![...selectedIds].some(id=>categoriesByRow.has(id))} onClick={()=>assign(null)}>{t('Remove category from selected rows')}</Button>
    </>}
    <Button small disabled={!selectedIds.size} onClick={()=>setSelected(null)}>{t('Clear selection')}</Button>
   </div>
   {!selectedIds.size&&<p className="note">{t('Select points on a crossplot or rows in a table.')}</p>}
  </details>
  {!!categories.length&&<ul className="workspace-category-list" aria-label={t('Selection categories')}>
   {categories.map(category=><li key={category.id}><Button small minimal disabled={!counts.get(category.id)} onClick={()=>
    setSelected([...categoriesByRow].filter(([,item])=>item.id===category.id).map(([id])=>id))}>
    <span className="workspace-category-color" aria-hidden="true" style={{backgroundColor:category.color}}/>
    {category.name} ({counts.get(category.id)??0})
   </Button></li>)}
  </ul>}
  {children}
 </SelectionContext.Provider>;
}
