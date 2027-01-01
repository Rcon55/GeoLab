import {expect,test} from '@playwright/test';
import {chosenFile,object,openFile,openImport,openSettings,openedObject,panel,projectLine,projectStatus,reopenSession,replaceDialog,saveSession,screenObject,sessionDock,submenuItem} from './studio.mjs';
import {v1File} from './v1.mjs';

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
async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
}
async function tabAction(page,tab,action){
  await sessionDock(page).getByRole('button',{name:'Tab actions: '+tab}).click();
  await page.getByRole('menu',{name:'Tab actions: '+tab}).getByRole('menuitem',{name:action}).click();
  // A closed menu returns the focus to its button and would take it from the next step.
  await expect(page.getByRole('menu')).toHaveCount(0);
}
const placeOn=async(page,chart,screen)=>{
  await panel(page).locator('.object-chart').getByRole('button',{name:'Actions: '+chart,exact:true}).last().click();
  await submenuItem(page,'Put on a screen',screen);
};
const chart=(dock,name)=>dock.locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const names=page=>panel(page).getByRole('treeitem').evaluateAll(items=>items.map(item=>item.getAttribute('title')));
async function fresh(browser){
  const page=await (await browser.newContext()).newPage();
  await start(page);
  await expect(page.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  return page;
}
/** Two tables on one screen, side by side. */
async function twoTables(page){
  await start(page);
  await load(page,'core.csv',core);
  await load(page,'other.csv',other);
  await panel(page).getByRole('button',{name:'New screen',exact:true}).click();
  await placeOn(page,'Crossplot 1','Screen 1');
  await placeOn(page,'Crossplot 2','Screen 1');
  await tabAction(page,'Crossplot 2','Place on the right');
}

test('the whole tree comes back in a clean browser profile',async({page,browser},info)=>{
  test.setTimeout(120000);
  const errors=[];
  await twoTables(page);
  const dock=sessionDock(page);
  await expect(projectLine(page)).toContainText('Not saved');
  const before=await names(page);
  await saveSession(page);
  await expect(projectLine(page)).not.toContainText('Not saved');
  const file=await chosenFile(page);

  const clean=await fresh(browser);
  clean.on('pageerror',error=>errors.push(error.message));
  await openFile(clean,file);
  await expect(clean.getByRole('heading',{name:'Screen 1',exact:true})).toBeVisible({timeout:30000});
  expect(await names(clean)).toEqual(before);
  await expect(sessionDock(clean).getByRole('img',{name:/Crossplot of/})).toHaveCount(2);
  await expect(projectLine(clean)).toContainText('project');
  await expect(projectLine(clean)).not.toContainText('Not saved');
  await clean.screenshot({path:info.outputPath('opened.png')});
  // Looking around is not a change.
  await screenObject(clean,'core.csv').click();
  await screenObject(clean,'other.csv').click();
  await screenObject(clean,'Screen 1').click();
  await expect(openedObject(clean)).toHaveAccessibleName('Crossplot 2');
  await clean.waitForTimeout(500);
  await expect(projectLine(clean)).not.toContainText('Not saved');
  await clean.context().close();
  expect(errors).toEqual([]);
});

test('a refused file leaves unsaved work as it was',async({page},info)=>{
  test.setTimeout(90000);
  await start(page);
  await load(page,'core.csv',core);
  await saveSession(page);
  const good=await chosenFile(page);
  await load(page,'other.csv',other);
  const before=await names(page),alert=page.locator('.project-area > [role=alert]');
  const refused=async(file,reason)=>{
    await openFile(page,file);
    await expect(alert).toContainText(reason,{timeout:30000});
    expect(await names(page)).toEqual(before);
    await expect(projectLine(page)).toContainText('Not saved');
  };
  const buffer=Buffer.from(good.buffer);
  await refused({...good,buffer:Buffer.from('not a project')},/./);
  // A reference to a dataset that is not in the file.
  const name=Buffer.from('"kind":"crossplot"'),at=buffer.indexOf(name);
  expect(at).toBeGreaterThan(0);
  buffer.write('"kind":"crossplox"',at);
  await refused({...good,buffer},/./);
  await page.screenshot({path:info.outputPath('refused.png')});
  // The person can also keep the work after the file was read.
  page.once('dialog',dialog=>void dialog.dismiss());
  await openFile(page,good);
  await expect(projectStatus(page)).toHaveText('Project operation cancelled.',{timeout:30000});
  expect(await names(page)).toEqual(before);
  page.once('dialog',dialog=>void dialog.accept());
  await openFile(page,good);
  await expect(object(page,'other.csv')).toHaveCount(0,{timeout:30000});
  await expect(object(page,'core.csv')).toBeVisible();
});

test('subsets, an own set and a category that is off come back',async({page})=>{
  test.setTimeout(90000);
  await twoTables(page);
  const dock=sessionDock(page),records=name=>chart(dock,name).getByRole('group',{name:'Chart data'}).getByRole('status');
  await chart(dock,'Crossplot 1').getByRole('button',{name:'New subset',exact:true}).click();
  const editor=dock.getByRole('form',{name:'New subset'});
  await editor.getByLabel('Subset name').fill('Porous');
  await editor.getByLabel('Filter field').selectOption({label:'phi [%]'});
  await editor.getByLabel('Operator').selectOption('gte');
  await editor.getByLabel('Number',{exact:true}).fill('15');
  await editor.getByRole('button',{name:'Create subset'}).click();
  await expect(records('Crossplot 1')).toHaveText('3 of 5 records');
  // The second chart stops following the screen.
  await chart(dock,'Crossplot 1').getByRole('button',{name:'Own set'}).click();
  await object(page,'Porous').press(' ');
  await expect(records('Crossplot 1')).toHaveText('5 of 5 records');
  const settings=await openSettings(chart(dock,'Crossplot 1'));
  await settings.getByRole('button',{name:'Select all plotted rows'}).click();
  await settings.getByRole('button',{name:'Close chart settings'}).click();
  await chart(dock,'Crossplot 1').getByRole('button',{name:'Assign category'}).click();
  const category=page.getByRole('form',{name:'New category'});
  await category.getByRole('textbox').first().fill('Reservoir');
  await category.getByRole('button',{name:'Create and assign'}).click();
  await expect(object(page,'Reservoir')).toBeChecked();
  await object(page,'Reservoir').press(' ');
  await expect(object(page,'Reservoir')).not.toBeChecked();
  const before=await names(page);

  await reopenSession(page);
  expect(await names(page)).toEqual(before);
  await expect(records('Crossplot 1')).toHaveText('5 of 5 records');
  await expect(records('Crossplot 2')).toHaveText('3 of 3 records');
  await chart(dock,'Crossplot 1').click({position:{x:5,y:5}});
  await expect(object(page,'Subsets')).toHaveAccessibleDescription('Own set: Crossplot 1');
  await expect(object(page,'Porous')).not.toBeChecked();
  await expect(object(page,'Reservoir')).not.toBeChecked();
  await expect(object(page,'Reservoir')).toHaveAccessibleDescription('5 records');
  // The set of the screen is another one.
  await chart(dock,'Crossplot 2').click({position:{x:5,y:5}});
  await expect(object(page,'Reservoir')).toBeChecked();
  await expect(projectLine(page)).not.toContainText('Not saved');
});

test('a version 1 file opens on screens, and a large one says why it does not',async({page},info)=>{
  test.setTimeout(90000);
  await start(page);
  await expect(page.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  const table={text:core,units:{phi:['porosity_fraction','%'],k:['absolute_permeability_m2','mD']}};
  await openFile(page,await v1File({...table,more:[['table',{field:1,min:'0.15'}],['histogram',{field:1,bins:5}]]}));
  const dock=sessionDock(page);
  await expect(chart(dock,'Crossplot 1').locator('.chart-status')).toContainText('5 valid pairs',{timeout:30000});
  await expect(dock.getByRole('img',{name:'Crossplot of phi [fraction] and k [m²]'})).toBeVisible();
  await expect(dock.getByRole('tab')).toHaveText([/Crossplot 1/,/Table 1/,/Histogram 1/]);
  await expect(projectLine(page)).toContainText('version-1');
  await expect(projectLine(page)).not.toContainText('Not saved');
  await page.screenshot({path:info.outputPath('converted.png')});
  await dock.getByRole('tab',{name:/Table 1/}).click();
  await expect(chart(dock,'Table 1').getByText('3 / 5 rows')).toBeVisible();
  await dock.getByRole('tab',{name:/Histogram 1/}).click();
  await expect(chart(dock,'Histogram 1').getByTestId('histogram-scope')).toHaveText('All rows of this panel: 5');
  // The old file is not written again. The new one keeps the filter.
  const before=await names(page);
  await reopenSession(page);
  expect(await page.evaluate(()=>window.chosenFiles)).toHaveLength(1);
  expect(await names(page)).toEqual(before);
  await dock.getByRole('tab',{name:/Table 1/}).click();
  await expect(chart(dock,'Table 1').getByText('3 / 5 rows')).toBeVisible();

  await openFile(page,await v1File({...table,copies:50000}));
  await expect(page.getByTestId('project-dock')).toBeVisible({timeout:30000});
  await expect(page.getByText('The table is larger than screens can hold.')).toBeVisible();
  await expect(page.getByTestId('project-dock').locator('.chart-status')).toContainText('valid pairs');
});

const copies=page=>page.evaluate(async()=>{
  const names=[];
  try{for await(const key of (await (await navigator.storage.getDirectory()).getDirectoryHandle('geolab-recovery')).keys())names.push(key);}catch{/* absent */}
  return names;
});
const offer=page=>page.locator('.project-recovery');

test('unsaved work is offered after the tab is gone, and only then',async({page,context},info)=>{
  test.setTimeout(90000);
  await twoTables(page);
  const status=page=>chart(sessionDock(page),'Crossplot 1').locator('.chart-status');
  await chart(sessionDock(page),'Crossplot 1').getByLabel('Log₁₀ X').check();
  await expect.poll(()=>copies(page)).toHaveLength(1);
  await page.waitForTimeout(3000);
  const before=await names(page);
  // The work is open here, so another tab does not offer it.
  const second=await context.newPage();
  await start(second);
  await expect(second.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await expect(offer(second)).toHaveCount(0);
  await page.close();
  await second.reload();
  await expect(offer(second)).toContainText('New project');
  await second.screenshot({path:info.outputPath('offer.png')});
  await offer(second).getByRole('button',{name:'Restore'}).click();
  await expect(second.getByRole('heading',{name:'Screen 1',exact:true})).toBeVisible();
  await expect(offer(second)).toHaveCount(0);
  expect(await names(second)).toEqual(before);
  await expect(chart(sessionDock(second),'Crossplot 1').getByLabel('Log₁₀ X')).toBeChecked();
  await expect(status(second)).toContainText('5 valid pairs');
  await expect(projectLine(second)).toContainText('Not saved');
  // Restored work has its copy until it is saved.
  await second.waitForTimeout(2500);
  expect(await copies(second)).toHaveLength(1);
  const third=await context.newPage();
  await second.close();
  await start(third);
  await offer(third).getByRole('button',{name:'Restore'}).click();
  await expect(third.getByRole('heading',{name:'Screen 1',exact:true})).toBeVisible();
  await expect(projectLine(third)).toContainText('Not saved');
  await replaceDialog(third);
  await saveSession(third);
  await expect.poll(()=>copies(third)).toEqual([]);

  // A copy that is not needed is deleted for good.
  await chart(sessionDock(third),'Crossplot 1').getByLabel('Log₁₀ X').uncheck();
  await expect.poll(()=>copies(third)).toHaveLength(1);
  await third.waitForTimeout(2500);
  const last=await context.newPage();
  await third.close();
  await start(last);
  await expect(offer(last)).toContainText('project');
  await offer(last).getByRole('button',{name:'Delete'}).click();
  await expect(offer(last)).toHaveCount(0);
  expect(await copies(last)).toEqual([]);
  await last.reload();
  await expect(last.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await expect(offer(last)).toHaveCount(0);
});

test('work goes on when the copy cannot be written',async({page})=>{
  await page.addInitScript(()=>{FileSystemFileHandle.prototype.createWritable=async()=>{throw new DOMException('quota','QuotaExceededError');};});
  await start(page);
  await load(page,'core.csv',core);
  await expect(page.getByText('Unsaved work cannot be restored after a failure',{exact:false})).toBeVisible();
  await expect(sessionDock(page).locator('.chart-status')).toContainText('5 valid pairs');
});
