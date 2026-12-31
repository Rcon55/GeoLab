import {expect,test} from '@playwright/test';
import {chosenFile,object,openFile,openImport,openSettings,openedObject,panel,projectLine,projectStatus,reopenSession,replaceDialog,saveSession,screenObject,sessionDock,submenuItem} from './studio.mjs';

const core='sample;phi;k;well\n1;10;1;A\n2;14;8;A\n3;18;40;A\n4;22;200;B\n5;26;900;B';
const other='sample;phi;k;well\n1;5;2;C\n2;9;3;C\n3;12;7;D';
async function load(page,name,text){
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(text)});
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
