import {expect,test} from '@playwright/test';
import {closeProject, object, objectAction, openImport, openObject, openSettings, panel, screenObject, sessionDock, settingsButton} from './studio.mjs';
import {openV1} from './v1.mjs';

const core='phi;k;well\n10;1;A\n14;8;A\n18;40;A\n22;200;B\n26;900;B';
/** A table with declared porosity and permeability, and one subset for each named well. */
async function start(page,wells=['A','B'],size={width:1440,height:900}){
  await page.setViewportSize(size);
  await page.goto('/import');
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name:'core.csv',mimeType:'text/csv',buffer:Buffer.from(core)});
  for(const [header,quantity,unit] of [['phi','porosity_fraction','%'],['k','absolute_permeability_m2','mD']]){
    await importer.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await importer.getByLabel(header+' source unit',{exact:true}).selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  const dock=sessionDock(page);
  for(const well of wells){
    await objectAction(page,'core.csv','New subset');
    const editor=dock.getByRole('form',{name:'New subset'});
    await editor.getByLabel('Subset name').fill('Well '+well);
    await editor.getByLabel('Filter field').selectOption({label:'well'});
    await editor.getByLabel('Operator').selectOption('category');
    await editor.getByLabel('Values (select one or more)').selectOption(well);
    await editor.getByRole('button',{name:'Create subset'}).click();
    await expect(editor).toHaveCount(0);
  }
  return dock;
}
const crossplots=dock=>dock.getByTestId('dock-panel-crossplot').filter({visible:true});
const records=chart=>chart.getByRole('group',{name:'Chart data'}).getByRole('status');
async function add(page,kind){
  await sessionDock(page).getByRole('button',{name:'Add tab'}).last().click();
  await page.getByRole('menuitem',{name:kind,exact:true}).click();
}
async function tabAction(page,tab,action){
  await sessionDock(page).getByRole('button',{name:'Tab actions: '+tab}).click();
  await page.getByRole('menuitem',{name:action}).click();
  // A closed menu returns the focus to its button and would take it from the next step.
  await expect(page.getByRole('menu')).toHaveCount(0);
}
/** Counts pixels of a color inside a chart. */
const painted=(chart,color)=>chart.getByRole('img',{name:/Crossplot of/}).locator('canvas').first().evaluate((canvas,color)=>{
  const wanted=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16)),data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let count=0;
  for(let i=0;i<data.length;i+=4)if(data[i+3]>200&&wanted.every((value,channel)=>Math.abs(data[i+channel]-value)<3))count++;
  return count;
},color);

test('checkboxes act on the screen, and a detached chart beside it keeps its own set',async({page},info)=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const dock=await start(page);
  await add(page,'Histogram');
  await add(page,'Table');
  await expect(records(dock.getByTestId('dock-panel-table'))).toContainText('5 of 5 records · all checked subsets together');
  await object(page,'Well B').press(' ');
  await expect(object(page,'Well B')).not.toBeChecked();
  for(const [tab,kind] of [['Table 1','table'],['Histogram 1','histogram'],['Crossplot 1','crossplot']]){
    await dock.getByRole('tab',{name:new RegExp(tab)}).click();
    await expect(records(dock.getByTestId('dock-panel-'+kind))).toHaveText('3 of 5 records');
  }
  await dock.getByRole('button',{name:'Close Histogram 1'}).click();
  await dock.getByRole('button',{name:'Close Table 1'}).click();

  // The view of the first chart: limits, histograms, and marker size.
  const settings=await openSettings(dock);
  await settings.getByRole('textbox',{name:'X min',exact:true}).fill('5');
  await settings.getByRole('textbox',{name:'X max',exact:true}).fill('45');
  await settings.getByRole('button',{name:'Apply X',exact:true}).click();
  await settings.getByLabel('Marker size',{exact:true}).press('ArrowRight');
  await settings.getByRole('textbox',{name:'X max',exact:true}).press('Escape');
  await expect(settings).toHaveCount(0);
  await expect(settingsButton(dock)).toBeFocused();

  await add(page,'Crossplot');
  await tabAction(page,'Crossplot 2','Place on the right');
  await expect(crossplots(dock)).toHaveCount(2);
  const left=crossplots(dock).first(),right=crossplots(dock).last();
  await expect(object(page,'Subsets')).toHaveAccessibleDescription('Whole screen');
  await right.getByRole('button',{name:'Own set'}).click();
  // The own set starts as a copy.
  await expect(records(right)).toHaveText('3 of 5 records');
  await expect(object(page,'Subsets')).toHaveAccessibleDescription('Own set: Crossplot 2');
  await object(page,'Well A').press(' ');
  await object(page,'Well B').press(' ');
  await expect(records(right)).toHaveText('2 of 5 records');
  await expect(records(left)).toHaveText('3 of 5 records');
  await page.screenshot({path:info.outputPath('two-charts.png')});

  await dock.getByRole('tab',{name:/Crossplot 1/}).click();
  await expect(object(page,'Subsets')).toHaveAccessibleDescription('Whole screen');
  await expect(object(page,'Well A')).toBeChecked();
  // Two series and one again: limits and appearance of the chart stay.
  await object(page,'Well B').press(' ');
  await expect(left.getByRole('list',{name:'Compared series'}).getByRole('listitem')).toHaveCount(2);
  await openSettings(left);
  const limits=left.getByRole('textbox',{name:'X max',exact:true}),size=left.getByRole('slider',{name:'Marker size',exact:true});
  await expect(limits).toHaveValue('45');
  await expect(size).toHaveValue('6');
  await object(page,'Well A').press(' ');
  await object(page,'Well B').press(' ');
  await expect(records(left)).toHaveText('5 of 5 records');
  await expect(limits).toHaveValue('45');
  await expect(size).toHaveValue('6');
  await expect(records(right)).toHaveText('2 of 5 records');

  // The selection is common to both columns. In a narrow column the settings cover a part of the chart.
  await left.getByRole('button',{name:'Close chart settings'}).click();
  await left.getByText(/Displayed pairs/).click();
  await left.getByRole('button',{name:/Select pair/}).last().click();
  await expect(right.getByTestId('linked-plot-count')).toHaveText('1 selected points visible');

  await right.getByRole('button',{name:'Own set'}).click();
  await expect(records(right)).toHaveText('5 of 5 records');
  await right.getByRole('button',{name:'Own set'}).click();
  await expect(records(right)).toHaveText('2 of 5 records');

  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await expect(object(page,'Выборки')).toHaveAccessibleDescription('Свой набор: Кросс-плот 2');
  await expect(object(page,'Well B')).toBeChecked();
  await page.getByRole('combobox',{name:'Язык'}).selectOption('en');
  // A narrow window has one column and keeps both charts.
  await page.setViewportSize({width:940,height:800});
  await expect(crossplots(dock)).toHaveCount(1);
  await expect(dock.getByRole('tab')).toHaveCount(2);
  await dock.getByRole('button',{name:'Tab actions: Crossplot 2'}).click();
  await expect(page.getByRole('menuitem',{name:/Place on the right/})).toBeDisabled();
  expect(errors).toEqual([]);
});

test('a category is assigned on the chart, turns gray, and changes no counts',async({page},info)=>{
  const dock=await start(page,[]),chart=crossplots(dock);
  await expect(object(page,'Categories')).toHaveCount(0);
  const surface=chart.getByRole('img',{name:/Crossplot of/}),height=()=>surface.boundingBox().then(box=>[box.y,box.height]);
  await expect(surface.locator('canvas').first()).toBeVisible();
  // The first drawing settles within a few frames.
  let before;
  await expect.poll(async()=>{const last=before;before=await height();return String(last)===String(before);}).toBe(true);
  await openSettings(chart);
  await chart.getByRole('button',{name:'Select all plotted rows'}).click();
  await chart.getByRole('button',{name:'Close chart settings'}).click();
  const actions=chart.getByRole('group',{name:'Selected rows'});
  await expect(actions).toContainText('5 selected rows');
  await actions.getByRole('button',{name:'Assign category'}).click();
  const form=page.getByRole('form',{name:'New category'});
  await form.getByLabel('Category name').fill('Reservoir');
  await form.getByLabel('Category color').fill('#e600ba');
  await form.getByRole('button',{name:'Create and assign'}).click();
  const category=object(page,'Reservoir');
  await expect(category).toBeChecked();
  await expect(category).toHaveAccessibleDescription('5 records');
  await actions.getByRole('button',{name:'Clear selection'}).click();
  await expect(actions.getByRole('button')).toHaveCount(0);
  expect(await height()).toEqual(before);
  await openSettings(chart);
  // The legend is drawn at full opacity, so its mark has the exact color once the points do.
  await chart.getByLabel('Marker opacity',{exact:true}).press('End');
  await expect.poll(()=>painted(chart,'#e600ba')).toBeGreaterThan(50);

  await category.press(' ');
  await expect(category).not.toBeChecked();
  await expect.poll(()=>painted(chart,'#e600ba')).toBe(0);
  expect(await painted(chart,'#9ca3af')).toBeGreaterThan(50);
  await expect(chart.getByText('5 valid pairs; 0 excluded; 5 plotted.')).toBeVisible();
  await expect(chart.getByText(/Marginal denominator/)).toContainText('5');
  await page.screenshot({path:info.outputPath('gray-category.png')});

  // Under a numeric scale the category is only an outline.
  await chart.getByLabel('Numeric color field').selectOption({label:'phi'});
  await expect.poll(()=>painted(chart,'#9ca3af')).toBe(0);
  await category.press(' ');
  await expect.poll(()=>painted(chart,'#e600ba')).toBeGreaterThan(20);
  await chart.getByLabel('Numeric color field').selectOption('-1');

  // The name selects the rows. A name in use is refused.
  await category.click();
  await expect(chart.getByTestId('linked-plot-count')).toHaveText('5 selected points visible');
  await actions.getByRole('button',{name:'Assign category'}).click();
  await form.getByLabel('Category name').fill('Reservoir');
  await expect(form.getByRole('alert')).toHaveText('A category with this name exists.');
  await form.getByLabel('Category name').press('Escape');
  await expect(form).toHaveCount(0);

  page.once('dialog',dialog=>{expect(dialog.message()).toContain('“Reservoir”: 5');void dialog.dismiss();});
  await objectAction(page,'Reservoir','Delete');
  await expect(category).toHaveCount(1);
  page.once('dialog',dialog=>void dialog.accept());
  await objectAction(page,'Reservoir','Delete');
  await expect(object(page,'Categories')).toHaveCount(0);
  await expect(actions).toContainText('5 selected rows');
});

test('conditions open as a tab, and a changed draft is not lost silently',async({page})=>{
  const dock=await start(page,['A']);
  await object(page,'Well A').press('Enter');
  const editor=dock.getByRole('form',{name:'Subset conditions'});
  await editor.getByLabel('Values (select one or more)').selectOption('B');
  await expect(editor.getByRole('status')).toContainText('2 of 5 records');
  const chart=dock.getByTestId('dock-panel-crossplot');
  // Until the draft is applied, charts use the saved conditions.
  await dock.getByRole('tab',{name:/Crossplot 1/}).click();
  await expect(records(chart)).toHaveText('3 of 5 records');
  page.once('dialog',dialog=>void dialog.dismiss());
  await dock.getByRole('button',{name:'Close Conditions: Well A'}).click();
  await dock.getByRole('tab',{name:/Conditions/}).click();
  await editor.getByRole('button',{name:'Apply conditions'}).click();
  await expect(editor.getByRole('status')).toContainText('Conditions applied.');
  await dock.getByRole('button',{name:'Close Conditions: Well A'}).click();
  await expect(records(chart)).toHaveText('2 of 5 records');

  // A subset without rows is not replaced by the whole table.
  await object(page,'Well A').click();
  await editor.getByLabel('Filter field').selectOption({label:'phi [%]'});
  await editor.getByLabel('Operator').selectOption('gte');
  await editor.getByLabel('Number',{exact:true}).fill('90');
  await editor.getByRole('button',{name:'Apply conditions'}).click();
  await editor.getByRole('button',{name:'Close'}).click();
  await expect(records(chart)).toHaveText('0 of 5 records');
  await expect(chart.getByText('No rows match the checked subsets.')).toBeVisible();

  page.once('dialog',dialog=>{expect(dialog.message()).toContain('“Well A”: 1');void dialog.accept();});
  await object(page,'Well A').press('Delete');
  await expect(object(page,'Subsets')).toHaveCount(0);
  await expect(records(chart)).toHaveText('5 of 5 records');
});

test('checkboxes explain why they do not work outside a screen',async({page})=>{
  await start(page,['A']);
  await openImport(page);
  const subset=object(page,'Well A');
  await expect(object(page,'Subsets')).toHaveAccessibleDescription('Open a dataset to use the checkboxes.');
  await subset.press(' ');
  await expect(subset).not.toBeChecked();
  await openObject(page,'core.csv');
  await expect(subset).toBeChecked();
  // The checkbox of another dataset is unavailable on this screen, and its name opens its own screen.
  const importer=page.locator('#local-import');
  await openImport(page);
  await importer.getByLabel('Local data file').setInputFiles({name:'other.csv',mimeType:'text/csv',buffer:Buffer.from('a;b\n1;2\n3;4')});
  await importer.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  await expect(subset).toHaveAccessibleDescription('core.csv · The subset belongs to another dataset.');
  await subset.click();
  await expect(screenObject(page,'core.csv')).toHaveAttribute('aria-selected','true');
  await expect(sessionDock(page).getByRole('form',{name:'Subset conditions'})).toBeVisible();
  await openV1(page,{text:'a;b\n1;2\n3;4'});
  await expect(object(page,'Subsets')).toHaveAccessibleDescription('Checkboxes do not work for a project file yet.');
  await closeProject(page);
  await expect(subset).toBeChecked();
});

test('settings leave room for the chart in a small window',async({page},info)=>{
  const dock=await start(page,['A'],{width:1280,height:720}),chart=crossplots(dock);
  await openSettings(chart);
  await chart.getByRole('tab',{name:'Axes'}).click();
  await chart.getByRole('combobox',{name:'X axis',exact:true}).selectOption({label:'k'});
  await expect(chart.getByRole('img',{name:/Crossplot of k \[mD\]/})).toBeInViewport({ratio:1});
  await expect(chart.getByRole('combobox',{name:'X axis',exact:true})).toBeInViewport({ratio:1});
  expect(await page.evaluate(()=>document.querySelector('main').scrollHeight-document.querySelector('main').clientHeight)).toBe(0);
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await page.screenshot({path:info.outputPath('settings-1280-dark.png')});
  await expect(panel(page).locator('.object-subset')).toHaveCount(1);
});
