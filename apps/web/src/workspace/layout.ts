/**
 * How the tabs of one screen are arranged. It is a plain tree of rows and columns, so what Studio keeps
 * does not depend on the docking library. The functions are pure and never leave an empty area in a split.
 */
export type Area={tabs:readonly string[];/** Tab in front of this area. */active?:string};
export type Split={direction:'row'|'column';/** Shares of the length. They add up to one. */parts:readonly {size:number;tree:AreaTree}[]};
export type AreaTree=Area|Split;
export type Layout={tree:AreaTree;/** Tab that has the attention of the screen. */active?:string};
export type Side='right'|'below';

export const MAX_AREAS=4;
export const emptyLayout:Layout={tree:{tabs:[]}};
const isSplit=(tree:AreaTree):tree is Split=>'parts' in tree;

export const areasOf=(tree:AreaTree):Area[]=>isSplit(tree)?tree.parts.flatMap(part=>areasOf(part.tree)):[tree];
export const tabsOf=(layout:Layout|undefined):string[]=>layout?areasOf(layout.tree).flatMap(area=>area.tabs):[];
export const areaOf=(layout:Layout,tab:string|undefined)=>areasOf(layout.tree).find(area=>tab!==undefined&&area.tabs.includes(tab));

/** Drops empty areas, joins splits of one direction and makes the shares add up to one. */
export function tidy(tree:AreaTree):AreaTree|undefined{
  if(!isSplit(tree))return tree.tabs.length?tree:undefined;
  const parts=tree.parts.flatMap(({size,tree:child})=>{
    const next=tidy(child);
    if(!next)return [];
    return isSplit(next)&&next.direction===tree.direction?next.parts.map(part=>({...part,size:part.size*size})):[{size,tree:next}];
  });
  if(parts.length<2)return parts[0]?.tree;
  const total=parts.reduce((sum,{size})=>sum+size,0);
  return {direction:tree.direction,parts:parts.map(part=>({...part,size:total>0?Math.round(part.size/total*1000)/1000:1/parts.length}))};
}
const replace=(tree:AreaTree,change:(area:Area)=>AreaTree):AreaTree=>isSplit(tree)?
  {...tree,parts:tree.parts.map(part=>({...part,tree:replace(part.tree,change)}))}:change(tree);

function without(area:Area,tab:string):Area{
  const at=area.tabs.indexOf(tab);
  if(at<0)return area;
  const tabs=area.tabs.filter(item=>item!==tab);
  return {tabs,active:area.active===tab?tabs[Math.min(at,tabs.length-1)]:area.active};
}
export function removeTab(layout:Layout,tab:string):Layout{
  const home=areaOf(layout,tab);
  if(!home)return layout;
  const tree=tidy(replace(layout.tree,area=>without(area,tab)))??{tabs:[]};
  return {tree,active:layout.active===tab?without(home,tab).active??areasOf(tree)[0].active:layout.active};
}
export function activateTab(layout:Layout,tab:string):Layout{
  const home=areaOf(layout,tab);
  if(!home||layout.active===tab&&home.active===tab)return layout;
  return {tree:replace(layout.tree,area=>area===home?{...area,active:tab}:area),active:tab};
}
/** Puts a tab at the end of the area of `beside`, or of the active tab, and brings it forward. */
export function addTab(layout:Layout,tab:string,beside:string|undefined=layout.active):Layout{
  if(areaOf(layout,tab))return activateTab(layout,tab);
  const home=areaOf(layout,beside)??areasOf(layout.tree)[0];
  return {tree:replace(layout.tree,area=>area===home?{tabs:[...area.tabs,tab],active:tab}:area),active:tab};
}
/** Joins the area of another tab. */
export const joinTab=(layout:Layout,tab:string,beside:string):Layout=>areaOf(layout,tab)===areaOf(layout,beside)?activateTab(layout,tab):
  addTab(removeTab(layout,tab),tab,beside);
/** Gives the tab an area of its own next to the one it leaves. */
export function splitTab(layout:Layout,tab:string,side:Side):Layout{
  const home=areaOf(layout,tab);
  if(!home||home.tabs.length<2||areasOf(layout.tree).length>=MAX_AREAS)return layout;
  const tree=replace(layout.tree,area=>area!==home?area:{direction:side==='right'?'row':'column',
    parts:[{size:.5,tree:without(area,tab)},{size:.5,tree:{tabs:[tab],active:tab}}]});
  return {tree:tidy(tree)!,active:tab};
}
/** Puts a tab on the right of another one: in the area that is there, or in a new one. The other one stays in front. */
export function addBeside(layout:Layout,tab:string,beside:string):Layout{
  const right=neighbour(layout,beside,'right');
  if(right)return addTab(layout,tab,right.tabs[0]);
  const split=splitTab(addTab(layout,tab,beside),tab,'right');
  return areaOf(split,tab)===areaOf(split,beside)?split:{...activateTab(split,beside),active:tab};
}
/** The area that already stands on this side of a tab, if there is one. */
export function neighbour(layout:Layout,tab:string,side:Side):Area|undefined{
  const direction=side==='right'?'row':'column';
  const find=(tree:AreaTree):Area|undefined=>{
    if(!isSplit(tree))return;
    const at=tree.parts.findIndex(part=>areasOf(part.tree).some(area=>area.tabs.includes(tab)));
    if(at<0)return;
    const next=tree.parts[at+1];
    return find(tree.parts[at].tree)??(tree.direction===direction&&next?areasOf(next.tree)[0]:undefined);
  };
  return find(layout.tree);
}
/** Every tab in one area, for a narrow window. The layout itself stays as it was. */
export function flatten(layout:Layout):Layout{
  const tabs=tabsOf(layout),active=layout.active??tabs[0];
  return {tree:{tabs,active},active};
}
const shape=(tree:AreaTree):unknown=>isSplit(tree)?[tree.direction,tree.parts.map(part=>shape(part.tree))]:tree.tabs;
/** The same areas with the same tabs. Sizes and the tabs in front do not matter. */
export const sameAreas=(a:Layout,b:Layout)=>JSON.stringify(shape(a.tree))===JSON.stringify(shape(b.tree));
/** Returns a removed tab. When nothing else has moved, its place is exactly the former one. */
export function restoreTab(layout:Layout,before:Layout,tab:string):Layout{
  if(areaOf(layout,tab))return layout;
  if(sameAreas(removeTab(before,tab),layout))return before.active===tab?before:{...before,active:layout.active};
  const former=areaOf(before,tab)?.tabs.find(item=>areaOf(layout,item));
  const next=addTab(layout,tab,former);
  return before.active===tab||!layout.active?next:activateTab(next,layout.active);
}
/** Removes tabs for which `keep` is false. */
export const keepTabs=(layout:Layout,keep:(tab:string)=>boolean)=>tabsOf(layout).reduce((next,tab)=>keep(tab)?next:removeTab(next,tab),layout);

/** Reads a stored arrangement. Undefined when it is broken or names a tab that is not there. */
export function parseLayout(value:unknown,known:(tab:string)=>boolean):Layout|undefined{
  const seen=new Set<string>();
  function read(value:unknown,depth:number):AreaTree|undefined{
    const {tabs,active,direction,parts}=(value??{}) as Record<string,unknown>;
    if(Array.isArray(tabs)){
      for(const tab of tabs){
        if(typeof tab!=='string'||seen.has(tab)||!known(tab))return;
        seen.add(tab);
      }
      return tabs.length?{tabs,active:tabs.includes(active)?active as string:tabs[0]}:{tabs};
    }
    if(direction!=='row'&&direction!=='column'||!Array.isArray(parts)||!parts.length||depth>MAX_AREAS)return;
    const next=parts.map(part=>({size:Number(part?.size),tree:read(part?.tree,depth+1)}));
    if(next.some(({size,tree})=>!tree||!(size>0&&size<=1)))return;
    return {direction,parts:next as Split['parts']};
  }
  const {tree:stored,active}=(value??{}) as Record<string,unknown>,tree=read(stored,1);
  if(!tree||areasOf(tree).length>MAX_AREAS)return;
  return {tree:tidy(tree)??{tabs:[]},active:typeof active==='string'&&seen.has(active)?active:areasOf(tree).find(area=>area.active)?.active};
}
