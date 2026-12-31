import {Orientation,type DockviewApi,type SerializedDockview} from 'dockview-react';
import {activateTab,areaOf,areasOf,sameAreas,tabsOf,tidy} from './layout';
import type {AreaTree,Layout} from './layout';

type Grid=SerializedDockview['grid'];
type Node=Grid['root'];
const across=(direction:'row'|'column')=>direction==='row'?'column':'row';

/** What the docking library shows, as the arrangement that Studio keeps. */
export function readLayout(dock:DockviewApi):Layout{
  const {grid}=dock.toJSON();
  const visit=(node:Node,direction:'row'|'column'):AreaTree=>Array.isArray(node.data)?
    {direction,parts:node.data.map(child=>({size:child.size??1,tree:visit(child,across(direction))}))}:
    {tabs:node.data.views,active:node.data.activeView};
  return {tree:tidy(visit(grid.root,grid.orientation===Orientation.HORIZONTAL?'row':'column'))??{tabs:[]},active:dock.activePanel?.id};
}
export type NewPanel={component:string;title:string};
/** Shows an arrangement. Tabs that stay are moved, not drawn again. */
export function writeLayout(dock:DockviewApi,layout:Layout,panelOf:(tab:string)=>NewPanel){
  const wanted=tabsOf(layout);
  for(const panel of [...dock.panels])if(!wanted.includes(panel.id))panel.api.close();
  for(const {tabs} of areasOf(layout.tree))for(const [index,id] of tabs.entries()){
    if(dock.getPanel(id))continue;
    const beside=tabs.find(tab=>dock.getPanel(tab));
    // Other new areas are drawn below, together with the rest of the arrangement.
    if(beside||!dock.panels.length)dock.addPanel({id,...panelOf(id),renderer:'always',...beside?{position:{referencePanel:beside,direction:'within' as const,index}}:{}});
  }
  if(!sameAreas(readLayout(dock),layout))rebuild(dock,layout,panelOf);
  for(const {active} of areasOf(layout.tree)){
    const panel=active===undefined?undefined:dock.getPanel(active);
    if(panel&&panel.group.activePanel!==panel)panel.api.setActive();
  }
  const front=layout.active===undefined?undefined:dock.getPanel(layout.active);
  if(front&&dock.activePanel!==front)front.api.setActive();
}
function rebuild(dock:DockviewApi,layout:Layout,panelOf:(tab:string)=>NewPanel){
  const {width,height}=dock;
  const visit=(tree:AreaTree,size:number,width:number,height:number):Node=>'parts' in tree?
    {type:'branch',size,data:tree.parts.map(part=>{
      const length=part.size*(tree.direction==='row'?width:height);
      return visit(part.tree,length,tree.direction==='row'?length:width,tree.direction==='row'?height:length);
    })}:{type:'leaf',size,data:{id:'area-'+crypto.randomUUID(),views:[...tree.tabs],activeView:tree.active??tree.tabs[0]}};
  const {tree}=layout,direction='parts' in tree?tree.direction:'row';
  const root='parts' in tree?visit(tree,direction==='row'?height:width,width,height):{type:'branch' as const,size:height,data:[visit(tree,width,width,height)]};
  dock.fromJSON({grid:{root,width,height,orientation:direction==='row'?Orientation.HORIZONTAL:Orientation.VERTICAL},
    panels:Object.fromEntries(tabsOf(layout).map(id=>{const {component,title}=panelOf(id);return [id,{id,contentComponent:component,title,renderer:'always' as const}];}))},{reuseExistingPanels:true});
}
/** What the user changed on a narrow screen, where every tab stands in one area. */
export function mergeNarrow(layout:Layout,shown:Layout):Layout{
  return shown.active!==undefined&&areaOf(layout,shown.active)?activateTab(layout,shown.active):layout;
}
