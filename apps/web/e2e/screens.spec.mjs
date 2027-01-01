import {expect,test} from '@playwright/test';
import {object, objectAction, openImport, openObject, openSettings, openedObject, panel, screenObject, sessionDock, submenuItem} from './studio.mjs';

const core='sample;phi;k;well\n1;10;1;A\n2;14;8;A\n3;18;40;A\n4;22;200;B\n5;26;900;B';
const other='sample;phi;k;well\n1;5;2;C\n2;9;3;C\n3;12;7;D';
async function load(page,name,text){
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(text)});
  // The earlier file stays on the page until the new one is read.
  await expect(importer.locator('.import-file')).toContainText(name);
  for(const [header,quantity,unit] of [['phi','porosity_fraction','%'],['k','absolute_permeability_m2','mD']]){
    await importer.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await importer.getByLabel(header+' source unit',{exact:true}).selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  await expect(sessionDock(page).getByRole('img',{name:/Crossplot of/}).locator('canvas').first()).toBeVisible();
}
async function start(page,both=false){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await load(page,'core.csv',core);
  if(both)await load(page,'other.csv',other);
  return sessionDock(page);
}
async function add(page,kind){
  await sessionDock(page).getByRole('button',{name:'Add tab'}).last().click();
  await page.getByRole('menuitem',{name:kind,exact:true}).click();
}
async function tabAction(page,tab,action){
  await sessionDock(page).getByRole('button',{name:'Tab actions: '+tab}).click();
  await page.getByRole('menu',{name:'Tab actions: '+tab}).getByRole('menuitem',{name:action}).click();
  // A closed menu returns the focus to its button and would take it from the next step.
  await expect(page.getByRole('menu')).toHaveCount(0);
}
const screenAction=async(page,name,action)=>{
  await panel(page).locator('.object-screen').getByRole('button',{name:'Actions: '+name,exact:true}).click();
  await page.getByRole('menuitem',{name:action,exact:true}).click();
};
const placeOn=async(page,chart,screen)=>{
  await panel(page).locator('.object-chart').getByRole('button',{name:'Actions: '+chart,exact:true}).last().click();
  await submenuItem(page,'Put on a screen',screen);
};
const visible=(dock,kind)=>dock.getByTestId('dock-panel-'+kind).filter({visible:true});
const chart=(dock,name)=>dock.locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const records=scope=>scope.getByRole('group',{name:'Chart data'}).getByRole('status');
const undo=page=>panel(page).locator('.object-undo');
/** Place of every area, as left, top, width and height in parts of the work area. */
const areas=dock=>dock.locator('.dock-layout').evaluate(layout=>{
  const all=layout.getBoundingClientRect(),part=(a,b)=>Math.round(a/b*10)/10;
  return [...layout.querySelectorAll('.dv-groupview')].map(area=>{const box=area.getBoundingClientRect();
    return [part(box.left-all.left,all.width),part(box.top-all.top,all.height),part(box.width,all.width),part(box.height,all.height)].join(' ');}).sort();
});

test('two datasets stand on one screen, and rows are not matched by name',async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const dock=await start(page,true);
  await panel(page).getByRole('button',{name:'New screen',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Screen 1',exact:true})).toBeVisible();
  await expect(openedObject(page)).toHaveAccessibleName('Screen 1');
  await page.screenshot({path:info.outputPath('empty.png')});
  await placeOn(page,'Crossplot 1','Screen 1');
  await placeOn(page,'Crossplot 2','Screen 1');
  await tabAction(page,'Crossplot 2','Place on the right');
  const left=chart(dock,'Crossplot 1'),right=chart(dock,'Crossplot 2');
  await expect(left).toContainText('Source: core.csv');
  await expect(right).toContainText('Source: other.csv');
  await expect(records(left)).toHaveText('5 of 5 records');
  await expect(records(right)).toHaveText('3 of 3 records');

  // Sample "1" of both tables is not the same sample.
  await left.getByText(/Displayed pairs/).click();
  await left.getByRole('button',{name:/Select pair/}).first().click();
  await expect(left.getByTestId('linked-plot-count')).toHaveText('1 selected points visible');
  await expect(right.getByTestId('linked-plot-count')).toHaveText('0 selected points visible');

  // A subset changes only the charts of its own dataset.
  await objectAction(page,'core.csv','New subset');
  const editor=dock.getByRole('form',{name:'New subset'});
  await editor.getByLabel('Subset name').fill('Tight');
  await editor.getByLabel('Filter field').selectOption({label:'phi [%]'});
  await editor.getByLabel('Operator').selectOption('lte');
  await editor.getByLabel('Number',{exact:true}).fill('15');
  await editor.getByRole('button',{name:'Create subset'}).click();
  await expect(object(page,'Tight')).toBeChecked();
  await expect(records(left)).toHaveText('2 of 5 records');
  await dock.getByRole('tab',{name:/Crossplot 2/}).click();
  await expect(records(right)).toHaveText('3 of 3 records');
  await page.screenshot({path:info.outputPath('two-datasets.png')});
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await page.getByLabel('Language').selectOption('ru');
  await expect(page.getByRole('heading',{name:'Экран 1',exact:true})).toBeVisible();
  await expect.poll(()=>areas(dock)).toEqual(['0 0 0.5 1','0.5 0 0.5 1']);
  await page.screenshot({path:info.outputPath('two-datasets-ru-dark.png')});
  expect(errors).toEqual([]);
});

test('screens are named, copied and deleted, and a shared chart changes everywhere',async({page},info)=>{
  const dock=await start(page);
  await add(page,'Histogram');
  // The submenu opens from the keyboard as well.
  await panel(page).locator('.object-chart').getByRole('button',{name:'Actions: Crossplot 1',exact:true}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem',{name:'Open',exact:true})).toBeVisible();
  for(let step=0;step<8&&!await page.getByRole('menuitem',{name:'New screen'}).isVisible();step++){await page.keyboard.press('Tab');await page.waitForTimeout(300);}
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menuitem',{name:'New screen'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Screen 1',exact:true})).toBeVisible();
  await placeOn(page,'Histogram 1','Screen 1');
  await expect(dock.getByRole('tab')).toHaveCount(2);
  await openObject(page,'Crossplot 1');
  await visible(dock,'crossplot').getByLabel('Y axis').selectOption('0');
  await screenObject(page,'core.csv').click();
  await expect(page.getByRole('heading',{name:'core.csv',exact:true})).toBeVisible();
  await dock.getByRole('tab',{name:/Crossplot 1/}).click();
  await expect(visible(dock,'crossplot').getByLabel('Y axis')).toHaveValue('0');

  // The list of a screen opens a chart on that very screen, and takes it off without deleting it.
  await screenObject(page,'Screen 1').press('ArrowRight');
  await panel(page).locator('.object-chart').first().getByRole('treeitem').click();
  await expect(page.getByRole('heading',{name:'Screen 1',exact:true})).toBeVisible();
  await screenObject(page,'Screen 1').press('F2');
  await panel(page).getByLabel('New name: Screen 1').fill('Reservoir');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'Reservoir',exact:true})).toBeVisible();
  await dock.getByRole('tab',{name:/Histogram 1/}).click();
  await tabAction(page,'Histogram 1',/Place below/);
  await expect.poll(()=>areas(dock)).toEqual(['0 0 1 0.5','0 0.5 1 0.5']);
  await screenAction(page,'Reservoir','Make a copy');
  await expect(page.getByRole('heading',{name:'Reservoir (copy)',exact:true})).toBeVisible();
  await expect.poll(()=>areas(dock)).toEqual(['0 0 1 0.5','0 0.5 1 0.5']);
  await page.screenshot({path:info.outputPath('copy.png')});

  await screenAction(page,'Reservoir','Delete');
  await expect(undo(page)).toContainText('Deleted: Reservoir');
  await expect(screenObject(page,'Reservoir')).toHaveCount(0);
  await expect(object(page,'Crossplot 1')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Reservoir (copy)',exact:true})).toBeVisible();
  await undo(page).getByRole('button',{name:'Undo'}).click();
  await expect(page.getByRole('heading',{name:'Reservoir',exact:true})).toBeVisible();
  await expect.poll(()=>areas(dock)).toEqual(['0 0 1 0.5','0 0.5 1 0.5']);

  // The name of a dataset is not translated, a default one is.
  await panel(page).getByRole('button',{name:'New screen',exact:true}).click();
  await page.getByLabel('Language').selectOption('ru');
  await expect(screenObject(page,'Экран 2')).toBeVisible();
  await expect(screenObject(page,'Reservoir')).toBeVisible();
  await page.getByLabel('Язык').selectOption('en');

  // A chart without a screen takes the whole work area and makes no screen until another one joins it.
  for(const name of ['Reservoir','Reservoir (copy)','core.csv','Screen 2'])await screenAction(page,name,'Delete');
  await openObject(page,'Crossplot 1');
  await expect(dock.getByRole('tab')).toHaveCount(1);
  await expect(panel(page).locator('.object-screen')).toHaveCount(1);
  await openObject(page,'core.csv');
  await expect(visible(dock,'table')).toHaveCount(1);
  await expect(dock.getByRole('tab')).toHaveCount(1);
  await add(page,'Crossplot');
  await expect(screenObject(page,'Screen 3')).toBeVisible();
});

test('areas are arranged by mouse and from the menu, and a narrow window keeps them for later',async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const dock=await start(page);
  await add(page,'Histogram');
  const settings=await openSettings(visible(dock,'histogram'));
  await settings.getByLabel('Histogram bin count').selectOption('50');
  await add(page,'Table');
  await add(page,'Crossplot');
  await add(page,'Histogram');
  const drag=async(name,x,y)=>{
    const box=await dock.locator('.dock-layout').boundingBox();
    const tab=await dock.getByRole('tab',{name}).locator('.dock-tab>span').first().boundingBox();
    await page.mouse.move(tab.x+tab.width/2,tab.y+tab.height/2);
    await page.mouse.down();
    await page.mouse.move(tab.x+tab.width/2+20,tab.y+tab.height/2+5,{steps:3});
    await page.mouse.move(box.x+box.width*x,box.y+box.height*y,{steps:12});
    await page.waitForTimeout(100);
    await page.screenshot({path:info.outputPath('drag.png')});
    await page.mouse.up();
  };
  await drag(/Histogram 1/,.5,.95);
  await expect.poll(()=>areas(dock)).toEqual(['0 0 1 0.5','0 0.5 1 0.5']);
  await expect(settings.getByLabel('Histogram bin count')).toHaveValue('50');
  // The keyboard does the same.
  await dock.getByRole('tab',{name:/Table 1/}).click();
  await dock.getByRole('button',{name:'Tab actions: Table 1'}).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem',{name:/Place on the right/}).focus();
  await page.keyboard.press('Enter');
  await expect.poll(()=>areas(dock)).toEqual(['0 0 0.5 0.5','0 0.5 1 0.5','0.5 0 0.5 0.5']);
  await expect(dock.getByRole('button',{name:'Tab actions: Table 1'})).toBeFocused();
  await dock.getByRole('tab',{name:/Crossplot 2/}).click();
  await dock.getByRole('button',{name:'Tab actions: Crossplot 2'}).click();
  await submenuItem(page,'To another area','Table 1');
  await dock.getByRole('tab',{name:/Table 1/}).click();
  await tabAction(page,'Table 1',/Place below/);
  await expect.poll(async()=>(await areas(dock)).length).toBe(4);
  await page.screenshot({path:info.outputPath('four.png')});
  // A fifth area is refused by the menu and by the mouse.
  await dock.getByRole('tab',{name:/Crossplot 1/}).click();
  await dock.getByRole('button',{name:'Tab actions: Crossplot 1'}).click();
  await expect(page.getByRole('menu',{name:'Tab actions: Crossplot 1'})).toBeVisible();
  await page.screenshot({path:info.outputPath('menu.png')});
  await page.keyboard.press('Escape');
  await drag(/Crossplot 1/,.5,.98);
  expect(await dock.locator('.dv-groupview').count()).toBeLessThanOrEqual(4);
  const wide=await areas(dock);
  await page.setViewportSize({width:900,height:900});
  await expect(dock.locator('.dv-groupview')).toHaveCount(1);
  await expect(dock.getByRole('tab')).toHaveCount(5);
  await page.setViewportSize({width:1440,height:900});
  await expect.poll(()=>areas(dock)).toEqual(wide);
  // Deleting a chart that had an area of its own and taking it back restores the same areas.
  await objectAction(page,'Histogram 1','Delete');
  await expect(dock.getByRole('tab')).toHaveCount(4);
  await undo(page).getByRole('button',{name:'Undo'}).click();
  await expect.poll(()=>areas(dock)).toEqual(wide);
  expect(errors).toEqual([]);
});

test('a screen that left the memory returns as it was',async({page})=>{
  const dock=await start(page,true);
  await screenObject(page,'core.csv').click();
  await add(page,'Table');
  await tabAction(page,'Table 1',/Place on the right/);
  const left=visible(dock,'crossplot');
  await left.getByText(/Displayed pairs/).click();
  await left.getByRole('button',{name:/Select pair/}).first().click();
  await left.getByLabel('Y axis').selectOption('0');
  const before=await areas(dock);
  for(const name of ['Screen 1','Screen 2','Screen 3']){
    await panel(page).getByRole('button',{name:'New screen',exact:true}).click();
    await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
    await placeOn(page,'Crossplot 2',name);
  }
  await expect(page.getByTestId('dock-workspace')).toHaveCount(3);
  await screenObject(page,'core.csv').click();
  await expect(page.getByTestId('dock-workspace')).toHaveCount(3);
  await expect.poll(()=>areas(dock)).toEqual(before);
  await expect(left.getByLabel('Y axis')).toHaveValue('0');
  await expect(left.getByTestId('linked-plot-count')).toHaveText('1 selected points visible');
  await expect(visible(dock,'table').locator('tbody tr[data-selected=true]')).toHaveCount(1);
});
