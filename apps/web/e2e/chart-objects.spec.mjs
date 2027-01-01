import {expect,test} from '@playwright/test';
import {chartSettings, object, objectAction, openImport, openObject, openSettings, openedObject, panel, sessionDock} from './studio.mjs';

const core='phi;k;well\n10;1;A\n14;8;A\n18;40;A\n22;200;B\n26;900;B';
async function load(page,name,text=core){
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
}
async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await load(page,'core.csv');
  return sessionDock(page);
}
async function add(page,kind){
  await sessionDock(page).getByRole('button',{name:'Add tab'}).last().click();
  await page.getByRole('menuitem',{name:kind,exact:true}).click();
}
const visible=(dock,kind)=>dock.getByTestId('dock-panel-'+kind).filter({visible:true});
const close=(dock,name)=>dock.getByRole('button',{name:'Close '+name,exact:true}).click();
const deleted=page=>panel(page).locator('.object-undo');

test('a closed chart opens from the tree with its settings',async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const dock=await start(page),chart=visible(dock,'crossplot');
  await expect(object(page,'Crossplot 1')).toHaveAttribute('aria-selected','true');
  let settings=await openSettings(chart);
  await chart.getByLabel('X axis').selectOption('1');
  await chart.getByLabel('Y axis').selectOption('0');
  await settings.getByRole('slider',{name:'Marker size'}).fill('11');
  await settings.getByLabel('Color / group series by').selectOption({label:'well'});
  await settings.getByLabel('Reverse X').check();
  const count=await chart.getByTestId('linked-plot-count').textContent();
  await page.screenshot({path:info.outputPath('open.png')});

  await add(page,'Histogram');
  const histogram=visible(dock,'histogram');
  settings=await openSettings(histogram);
  await settings.getByLabel('Histogram column').selectOption({label:'k [mD]'});
  await settings.getByLabel('Histogram bin count').selectOption('50');
  await settings.getByLabel('Histogram X scale').selectOption('log');
  await settings.getByLabel('Compare groups by').selectOption({label:'well'});
  await settings.getByLabel('Group B').selectOption({label:'B'});
  const counts=await histogram.getByRole('list',{name:'Histogram sample counts'}).textContent();

  await add(page,'Table');
  const table=visible(dock,'table');
  await table.getByRole('columnheader',{name:/^k/}).getByRole('button').first().click();
  await expect(table.getByRole('columnheader',{name:/^k/})).toHaveAttribute('aria-sort','ascending');

  for(const name of ['Crossplot 1','Histogram 1','Table 1'])await close(dock,name);
  await expect(dock.getByRole('tab')).toHaveCount(0);
  for(const name of ['Crossplot 1','Histogram 1','Table 1'])await expect(object(page,name)).toBeVisible();

  await openObject(page,'Crossplot 1');
  await expect(chart.getByLabel('X axis')).toHaveValue('1');
  await expect(chart.getByLabel('Y axis')).toHaveValue('0');
  await expect(chart.getByTestId('linked-plot-count')).toHaveText(count);
  settings=chartSettings(chart);
  await expect(settings.getByRole('slider',{name:'Marker size'})).toHaveValue('11');
  await expect(settings.getByLabel('Color / group series by')).toHaveValue('2');
  await expect(settings.getByLabel('Reverse X')).toBeChecked();

  await openObject(page,'Histogram 1');
  await expect(histogram.getByRole('list',{name:'Histogram sample counts'})).toHaveText(counts);
  settings=chartSettings(histogram);
  await expect(settings.getByLabel('Histogram bin count')).toHaveValue('50');
  await expect(settings.getByLabel('Histogram X scale')).toHaveValue('log');

  await openObject(page,'Table 1');
  await expect(table.getByRole('columnheader',{name:/^k/})).toHaveAttribute('aria-sort','ascending');
  await expect(openedObject(page)).toHaveAccessibleName('Table 1');
  expect(errors).toEqual([]);
});

test('rename, copy, delete and undo from the tree, with the keyboard and in Russian',async({page},info)=>{
  const dock=await start(page);
  const chart=visible(dock,'crossplot');
  await object(page,'Crossplot 1').focus();
  await page.keyboard.press('F2');
  const field=panel(page).getByLabel('New name: Crossplot 1');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Crossplot 1');
  await page.keyboard.press('Enter');
  await page.getByLabel('Language').selectOption('ru');
  // An unchanged default name still follows the language.
  await expect(object(page,'Кросс-плот 1')).toBeVisible();
  await expect(dock.getByRole('tab',{name:/Кросс-плот 1/})).toBeVisible();
  await page.getByLabel('Язык').selectOption('en');

  await objectAction(page,'Crossplot 1','Rename');
  const name=panel(page).getByLabel('New name: Crossplot 1');
  await expect(name).toBeFocused();
  await name.fill('Reservoir');
  await name.press('Enter');
  await expect(dock.getByRole('tab',{name:/Reservoir/})).toBeVisible();
  await expect(chart).toHaveAccessibleName('Reservoir');

  // The copy changes on its own.
  await objectAction(page,'Reservoir','Make a copy');
  await expect(object(page,'Reservoir (copy)')).toHaveAttribute('aria-selected','true');
  await chart.getByLabel('Y axis').selectOption('2');
  await openObject(page,'Reservoir');
  await expect(chart.getByLabel('Y axis')).toHaveValue('1');

  // An own set returns together with the chart.
  await chart.getByRole('button',{name:'Own set'}).click();
  await object(page,'Reservoir').focus();
  await page.keyboard.press('Delete');
  await expect(object(page,'Reservoir')).toHaveCount(0);
  await expect(dock.getByRole('tab')).toHaveCount(1);
  await expect(object(page,'Reservoir (copy)')).toBeFocused();
  await expect(deleted(page)).toContainText('Deleted: Reservoir');
  await page.screenshot({path:info.outputPath('deleted.png')});
  await deleted(page).getByRole('button',{name:'Undo'}).press('Enter');
  await expect(deleted(page)).toBeHidden();
  await expect(dock.getByRole('tab').first()).toContainText('Reservoir');
  await expect(chart.getByRole('button',{name:'Own set'})).toHaveAttribute('aria-pressed','true');
  await expect(chart.getByLabel('Y axis')).toHaveValue('1');

  // A closed chart returns to the tree only.
  await close(dock,'Reservoir (copy)');
  await objectAction(page,'Reservoir (copy)','Delete');
  await deleted(page).getByRole('button',{name:'Undo'}).click();
  await expect(object(page,'Reservoir (copy)')).toBeVisible();
  await expect(dock.getByRole('tab')).toHaveCount(1);

  const search=panel(page).getByLabel('Search objects');
  await search.fill('copy');
  await expect(panel(page).getByRole('treeitem')).toHaveCount(2);
});

test('a dataset opens its table, and its removal names the charts',async({page})=>{
  const dock=await start(page);
  await openObject(page,'core.csv');
  await expect(visible(dock,'table')).toHaveCount(1);
  await expect(openedObject(page)).toHaveAccessibleName('Table 1');
  await openObject(page,'Crossplot 1');
  await openObject(page,'core.csv');
  // The same table comes forward.
  await expect(dock.getByRole('tab')).toHaveCount(2);

  await load(page,'second.csv');
  await expect(object(page,'Crossplot 2')).toHaveAttribute('aria-selected','true');
  await expect(object(page,'Crossplot 1')).toHaveAccessibleDescription('Crossplot · core.csv');
  await openObject(page,'Crossplot 1');
  await expect(page.getByRole('heading',{name:'core.csv'})).toBeVisible();
  await expect(visible(sessionDock(page),'crossplot')).toHaveCount(1);

  page.once('dialog',dialog=>{expect(dialog.message()).toContain('“core.csv”? It takes with it charts and tables: 2.');void dialog.dismiss();});
  await objectAction(page,'core.csv','Remove');
  await expect(object(page,'Table 1')).toBeVisible();
  await objectAction(page,'Table 1','Delete');
  page.once('dialog',dialog=>{expect(dialog.message()).toContain('charts and tables: 1.');void dialog.accept();});
  await objectAction(page,'core.csv','Remove');
  await expect(object(page,'Crossplot 1')).toHaveCount(0);
  // Its deleted table cannot come back without the data.
  await expect(deleted(page)).toBeHidden();
  await expect(object(page,'Crossplot 2')).toBeVisible();
});
