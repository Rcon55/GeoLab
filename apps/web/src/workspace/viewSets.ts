/**
 * What the checkboxes of the object panel choose. A screen has one set, a detached tab has its own.
 * Categories that are switched off are stored, so a new category is shown at once.
 */
export type ViewSet={subsets:readonly string[];off:readonly string[]};
/** Rows added to one crossplot by hand, usually from another dataset. An empty subset means every row. */
export type SeriesChoice={id:string;sourceId:string;subsetId:string;color?:string;x?:string;y?:string};
export type OwnSet=ViewSet&{detached:boolean;series:readonly SeriesChoice[]};
export type ViewSets={screens:Readonly<Record<string,ViewSet>>;own:Readonly<Record<string,OwnSet>>};
/** The set that a checkbox changes. An own set belongs to the chart, so it is the same on every screen. */
export type ViewTarget={screen:string;panel?:string};

export const MAX_SERIES=24;
export const noViews:ViewSets={screens:{},own:{}};
const empty:ViewSet={subsets:[],off:[]};
const noSeries:readonly SeriesChoice[]=[];
const ownSet=(views:ViewSets,panel:string|undefined)=>panel===undefined?undefined:views.own[panel];
export const ownOf=(views:ViewSets,{panel}:ViewTarget)=>ownSet(views,panel);

export const isDetached=(views:ViewSets,target:ViewTarget)=>!!ownOf(views,target)?.detached;
export function viewOf(views:ViewSets,target:ViewTarget):ViewSet{
  const own=ownOf(views,target);
  return own?.detached?own:views.screens[target.screen]??empty;
}
export const addedSeries=(views:ViewSets,target:ViewTarget)=>{
  const own=ownOf(views,target);
  return own?.detached?own.series:noSeries;
};

/** Rows added by hand to any of these charts. */
export const chartSeries=(views:ViewSets,charts:readonly string[])=>charts.flatMap(panel=>ownSet(views,panel)?.series??noSeries);

function change(views:ViewSets,target:ViewTarget,next:(view:ViewSet)=>ViewSet):ViewSets{
  const own=ownOf(views,target);
  if(own?.detached)return {...views,own:{...views.own,[target.panel!]:{...own,...next(own)}}};
  return {...views,screens:{...views.screens,[target.screen]:next(views.screens[target.screen]??empty)}};
}
const without=(ids:readonly string[],id:string)=>ids.includes(id)?ids.filter(item=>item!==id):ids;
const switched=(ids:readonly string[],id:string)=>ids.includes(id)?without(ids,id):[...ids,id];
export const toggleSubset=(views:ViewSets,target:ViewTarget,id:string)=>change(views,target,view=>({subsets:switched(view.subsets,id),off:view.off}));
export const toggleCategory=(views:ViewSets,target:ViewTarget,id:string)=>change(views,target,view=>({subsets:view.subsets,off:switched(view.off,id)}));
export const checkSubset=(views:ViewSets,target:ViewTarget,id:string)=>viewOf(views,target).subsets.includes(id)?views:toggleSubset(views,target,id);

/** The tab starts with a copy of the screen set, so its view does not change. */
export function detach(views:ViewSets,target:ViewTarget,series:readonly SeriesChoice[]=addedSeries(views,target)):ViewSets{
  const {subsets,off}=viewOf(views,target);
  return {...views,own:{...views.own,[target.panel!]:{detached:true,subsets,off,series}}};
}
/** The tab shows the screen set again. Its own set is remembered with the chart. */
export function attach(views:ViewSets,target:ViewTarget):ViewSets{
  const own=ownOf(views,target);
  return own?.detached?{...views,own:{...views.own,[target.panel!]:{...own,detached:false}}}:views;
}
/** Returns to the remembered own set, or detaches with a copy when there is none. */
export function restoreOwn(views:ViewSets,target:ViewTarget):ViewSets{
  const own=ownOf(views,target);
  return own?{...views,own:{...views.own,[target.panel!]:{...own,detached:true}}}:detach(views,target);
}
/** Gives a chart the own set of another one, or takes its set away. */
export function setOwn(views:ViewSets,target:ViewTarget,set:OwnSet|undefined):ViewSets{
  if(!set&&!ownOf(views,target))return views;
  const panel=target.panel!,{[panel]:_,...own}=views.own;
  return {...views,own:set?{...own,[panel]:set}:own};
}
/** The set of a screen that is deleted, copied or returned. */
export function setScreen(views:ViewSets,screen:string,set:ViewSet|undefined):ViewSets{
  if(!set&&!views.screens[screen])return views;
  const {[screen]:_,...screens}=views.screens;
  return {...views,screens:set?{...screens,[screen]:set}:screens};
}
export const dropOwn=(views:ViewSets,charts:readonly string[]):ViewSets=>({...views,own:Object.fromEntries(Object.entries(views.own).filter(([id])=>!charts.includes(id)))});
function everywhere(views:ViewSets,view:<T extends ViewSet>(set:T)=>T,series=(item:SeriesChoice)=>true):ViewSets{
  return {screens:Object.fromEntries(Object.entries(views.screens).map(([id,set])=>[id,view(set)])),
    own:Object.fromEntries(Object.entries(views.own).map(([id,set])=>[id,{...view(set),series:set.series.filter(series)}]))};
}
export const dropSubset=(views:ViewSets,id:string)=>everywhere(views,set=>({...set,subsets:without(set.subsets,id)}),item=>item.subsetId!==id);
export const dropCategory=(views:ViewSets,id:string)=>everywhere(views,set=>({...set,off:without(set.off,id)}));
/** An own set kept for undo, without a removed dataset or subset. */
export const cleanOwn=(own:OwnSet,ids:readonly string[],sourceId?:string):OwnSet=>({...own,subsets:own.subsets.filter(id=>!ids.includes(id)),
  series:own.series.filter(item=>item.sourceId!==sourceId&&!ids.includes(item.subsetId))});
/** Forgets a removed dataset: its subsets and its rows in the charts of other data. */
export const dropSource=(views:ViewSets,sourceId:string,subsetIds:readonly string[])=>
  everywhere(views,set=>({...set,subsets:set.subsets.filter(id=>!subsetIds.includes(id))}),item=>item.sourceId!==sourceId);

/** Series of a panel: one for each checked subset of its dataset, or every row, then the rows added by hand. */
export function seriesOf(checked:readonly string[],added:readonly SeriesChoice[],sourceId:string,subsets:readonly {id:string;sourceId:string}[]):SeriesChoice[]{
  const own=subsets.filter(subset=>subset.sourceId===sourceId&&checked.includes(subset.id)).map(({id})=>({id,sourceId,subsetId:id}));
  return own.length?[...own,...added]:[{id:'all',sourceId,subsetId:''},...added.filter(item=>item.sourceId!==sourceId||item.subsetId)];
}

export const panelSeries=(views:ViewSets,target:ViewTarget,sourceId:string,subsets:readonly {id:string;sourceId:string}[])=>
  seriesOf(viewOf(views,target).subsets,addedSeries(views,target),sourceId,subsets);

/** Colors of subsets. The first color of a chart is left for every row of the dataset. */
export const seriesColors=['#c0762a','#526ab2','#aa4674','#637b31','#0087a8','#8359b5','#a04f36','#2f855a','#a28a32','#d1495b','#1d6fa5','#7a5195',
  '#b8860b','#3d8b8b','#e07a5f','#4c6a2f','#c2559c','#5f7adb','#8a5a44','#00916e','#9c4f96','#cc7722','#406e8e','#7f9c2c'] as const;
/** Every object keeps the color it was created with, so checking another one never repaints it. */
export const nextColor=(used:readonly (string|undefined)[],colors:readonly string[]=seriesColors)=>{
  const uses=new Map(colors.map(color=>[color,0]));
  for(const color of used)if(color&&uses.has(color))uses.set(color,uses.get(color)!+1);
  const least=Math.min(...uses.values());
  return colors.find(color=>uses.get(color)===least)!;
};
