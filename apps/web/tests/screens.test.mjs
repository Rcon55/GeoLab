import test from 'node:test';
import assert from 'node:assert/strict';
import {changeChart,changeScreen,chartName,copyChart,createChart,createScreen,dropCharts,dropDataset,findChart,findScreen,keepOnScreens,noCharts,noScreens,removeChart,removeScreen,restoreChart,screenName,screensWith,settleScreens} from '../src/workspace/screens.ts';
import {fieldCodec,forgetAxes,mapCodec,missingFields,readSettings,saveSettings,setCodec,tableCodecs} from '../src/workspace/chartSettings.ts';
import {cleanOwn,noViews,ownOf,setOwn,detach,viewOf} from '../src/workspace/viewSets.ts';

const ru={Crossplot:'Кросс-плот',Histogram:'Гистограмма'},t=text=>ru[text]??text;
const names=(charts,translate=text=>text)=>charts.items.map(chart=>chartName(chart,translate));
const three=()=>['crossplot','histogram','crossplot'].reduce((charts,kind,index)=>
  createChart(charts,{id:'c'+index,kind,sourceId:index===2?'core':'wells',screen:'wells'}),noCharts);

test('default names follow the language, given names do not',()=>{
  const charts=changeChart(three(),'c0',{name:'Керн'});
  assert.deepEqual(names(charts),['Керн','Histogram 1','Crossplot 2']);
  assert.deepEqual(names(charts,t),['Керн','Гистограмма 1','Кросс-плот 2']);
});

test('a number is never given twice',()=>{
  const charts=createChart(removeChart(three(),'c2'),{id:'c3',kind:'crossplot',sourceId:'wells',screen:'wells'});
  assert.deepEqual(names(charts),['Crossplot 1','Histogram 1','Crossplot 3']);
});

test('a copy has its own settings',()=>{
  const charts=three();
  findChart(charts,'c0').settings.set('style',{bins:20});
  const copied=copyChart(charts,'c0',{id:'copy',name:''}),copy=findChart(copied,'copy');
  assert.equal(chartName(copy,t),'Кросс-плот 3');
  copy.settings.get('style').bins=50;
  assert.equal(findChart(copied,'c0').settings.get('style').bins,20);
  assert.equal(copyChart(charts,'unknown',{id:'x',name:''}),charts);
});

test('undo returns the chart to its place',()=>{
  const charts=three(),chart=findChart(charts,'c1'),removed=removeChart(charts,'c1');
  assert.equal(removed.items.length,2);
  const restored=restoreChart(removed,chart,1);
  assert.deepEqual(restored.items,charts.items);
  assert.equal(restoreChart(restored,chart,1),restored);
});

test('a removed dataset takes its charts and leaves the others',()=>{
  assert.deepEqual(dropCharts(three(),'wells').items.map(item=>item.id),['c2']);
  assert.deepEqual(dropCharts(three(),'core').items.map(item=>item.id),['c0','c1']);
});

test('settings survive JSON',()=>{
  const kept=new Map([['size',7],['hidden',setCodec.write(new Set(['a']))],['seriesStyles',mapCodec().write(new Map([['a',{size:2}]]))]]);
  const read=readSettings(JSON.parse(JSON.stringify(saveSettings(kept))));
  assert.equal(read.get('size'),7);
  assert.deepEqual(setCodec.read(read.get('hidden')),new Set(['a']));
  assert.deepEqual(mapCodec().read(read.get('seriesStyles')),new Map([['a',{size:2}]]));
  assert.throws(()=>readSettings({version:2,values:{}}));
  forgetAxes(new Map());
});

test('a column is found by its identity and never replaced by a neighbour',()=>{
  const before=[{ref:'f1',name:'Porosity'},{ref:'f2',name:'Permeability'}],after=[{ref:'f0',name:'Depth'},{ref:'f1',name:'Porosity'}];
  const kept=new Map([['x',fieldCodec(before).write(0)],['y',fieldCodec(before).write(1)],['group',fieldCodec(before).write(-1)]]);
  assert.equal(fieldCodec(after).read(kept.get('x')),1);
  assert.equal(fieldCodec(after).read(kept.get('y')),-1);
  assert.equal(fieldCodec(after).read(kept.get('group')),-1);
  assert.deepEqual(missingFields(kept,['x','y','group','none'],after),['Permeability']);
  assert.deepEqual(missingFields(undefined,['x'],after),[]);
});

test('table settings follow the columns',()=>{
  const before=[{ref:'a',name:'A'},{ref:'b',name:'B'},{ref:'c',name:'C'}],after=[{ref:'c',name:'C'},{ref:'d',name:'D'},{ref:'a',name:'A'}];
  const write=tableCodecs(before),read=tableCodecs(after);
  assert.deepEqual(read.order.read(write.order.write([2,1,0])),[0,2,1]);
  assert.deepEqual(read.hidden.read(write.hidden.write([1,2])),[0]);
  assert.deepEqual(read.widths.read(write.widths.write({0:120,1:90})),{2:120});
  const filter={operator:'filled',value:'',upper:'',categories:[],lowerClosed:true,upperClosed:true};
  const filters=write.filters.write([{column:0,...filter},{column:1,...filter}]),sort=write.sort.write([{field:'b',direction:'ascending'},{field:'c',direction:'descending'}]);
  assert.deepEqual(read.filters.read(filters),[{column:2,...filter}]);
  assert.deepEqual(read.sort.read(sort),[{field:'c',direction:'descending'}]);
  assert.deepEqual(missingFields(new Map([['filters',filters],['sort',sort]]),['filters','sort'],after),['B']);
});

test('an own set belongs to the chart on every screen',()=>{
  const views=detach(noViews,{screen:'wells',panel:'c0'},[]);
  assert.equal(ownOf(views,{screen:'core',panel:'c0'}).detached,true);
  assert.equal(ownOf(setOwn(views,{screen:'core',panel:'c0'},undefined),{screen:'wells',panel:'c0'}),undefined);
});

const layout=(...tabs)=>({tree:{tabs,active:tabs.at(-1)},active:tabs.at(-1)});
const shown=(screens,datasets={wells:'wells.csv'})=>screens.items.map(screen=>screenName(screen,text=>text==='Screen'?'Экран':text,id=>datasets[id]));

test('a screen is called by its dataset, by its name or by a number',()=>{
  let screens=createScreen(createScreen(createScreen(noScreens,{id:'a',dataset:'wells'}),{id:'b'}),{id:'c',name:'Керн'});
  assert.deepEqual(shown(screens),['wells.csv','Экран 1','Керн']);
  screens=createScreen(removeScreen(screens,'b'),{id:'d'},1);
  assert.deepEqual(shown(screens),['wells.csv','Экран 2','Керн']);
});

test('an object opened alone becomes a screen when another one joins it',()=>{
  const alone=createScreen(noScreens,{id:'a',alone:true,layout:layout('c0','subset-1')});
  assert.equal(settleScreens(alone),alone);
  const joined=settleScreens(changeScreen(alone,'a',{layout:layout('c0','c1')}));
  assert.equal(joined.items[0].alone,undefined);
  assert.deepEqual(shown(joined),['Экран 1']);
});

test('a removed dataset takes its screen only when nothing else is on it',()=>{
  const screens=createScreen(createScreen(createScreen(noScreens,{id:'a',dataset:'wells',layout:layout('c0')}),{id:'b',dataset:'core',layout:layout('c0','c2')}),{id:'c',layout:layout('c0')});
  const left=keepOnScreens(screens,tab=>tab!=='c0');
  assert.deepEqual(dropDataset(left,'wells','wells.csv').items.map(item=>item.id),['b','c']);
  const kept=dropDataset(left,'core','core.csv');
  assert.deepEqual(shown(kept),['wells.csv','core.csv','Экран 1']);
  assert.equal(findScreen(kept,'b').dataset,undefined);
  assert.deepEqual(screensWith(screens,'c0').map(item=>item.id),['a','b','c']);
});

test('undo does not bring back a removed dataset or subset',()=>{
  const own={detached:true,subsets:['a','b'],off:[],series:[{id:'1',sourceId:'wells',subsetId:''},{id:'2',sourceId:'core',subsetId:'b'},{id:'3',sourceId:'core',subsetId:''}]};
  assert.deepEqual(cleanOwn(own,['b']).series.map(item=>item.id),['1','3']);
  assert.deepEqual(cleanOwn(own,['b'],'core'),{...own,subsets:['a'],series:[own.series[0]]});
});
