import { test, expect } from '@playwright/test';
import {panel, object, openedObject, openImport, openObject, sessionDock} from './studio.mjs';
import { readFile } from 'node:fs/promises';

async function startImport(page) {
  await page.goto('/import');
  return page.locator('#local-import');
}
async function openAnalysis(page, importer) {
  await importer.getByRole('button', {name:'Add table only',exact:true}).click();
  await importer.getByRole('button', {name:/^Explore /}).last().click();
  return sessionDock(page);
}

test('local file, explicit units and safe subset download', async ({ page, baseURL }) => {
  const outbound = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL).origin) {
      outbound.push(url.origin);
      await route.abort();
    } else {
      await route.continue();
    }
  });
  const importer = await startImport(page);
  await importer.getByLabel('Local data file').setInputFiles({
    name: 'private-test.csv', mimeType: 'text/csv',
    buffer: Buffer.from('well;phi;k;secret\nWell-X;25;100;secret-a\nWell-X;30;50;secret-b\nWell-Y;;10;secret-c'),
  });
  await expect(importer.getByRole('heading', { name: 'Check the columns' })).toBeVisible();
  await expect(importer.getByText('3 rows · 4 columns')).toBeVisible();
  await expect(importer.getByText('25 … 30 · empty: 1')).toBeVisible();
  const workspace = await openAnalysis(page, importer);
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(workspace.getByLabel('Local data file')).toHaveCount(0);
  await openImport(page);
  await importer.getByRole('button', {name:/Prepare a numeric subset/}).click();
  await importer.getByLabel('Optional sample grouping').selectOption('0');
  const porosity = importer.getByTestId('mapping-porosity_fraction');
  const perm = importer.getByTestId('mapping-absolute_permeability_m2');
  await porosity.getByLabel('Porosity', { exact: true }).selectOption('1');
  await importer.getByRole('button', { name: 'Prepare local preview' }).click();
  await expect(importer.getByRole('alert')).toContainText('Unknown field or unit');
  await porosity.getByLabel('Source unit').selectOption('%');
  await perm.getByLabel('Absolute permeability', { exact: true }).selectOption('2');
  await perm.getByLabel('Source unit').selectOption('mD');
  await importer.getByRole('button', { name: 'Prepare local preview' }).click();
  const download = importer.getByRole('button', { name: 'Download local CSV' });
  await expect(download).toBeDisabled();
  await importer.getByLabel(/I have checked the selected fields/).check();
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await pending;
  const path = await file.path();
  const csv = await readFile(path, 'utf8');
  expect(csv).toContain('"sample_id","porosity_fraction","absolute_permeability_m2"');
  expect(csv).toContain('"sample-1","0.25"');
  expect(csv).not.toMatch(/Well-X|Well-Y|secret|private-test/);
  expect(outbound).toEqual([]);
  await importer.getByRole('button', {name:'Remove private-test.csv',exact:true}).click();
  await expect(object(page,'private-test.csv')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId('dock-workspace')).toHaveCount(0);
});

test('objects, legacy links and local workspace preservation',async({page})=>{
  await page.goto('/');
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByTestId('workspace-empty')).toBeVisible();
  await openImport(page);
  await page.getByRole('button',{name:'Try synthetic data'}).click();
  const workspace=await openAnalysis(page,page.locator('#local-import'));
  await expect(openedObject(page)).toHaveAccessibleName('Synthetic core sample');
  await expect(workspace).toBeVisible();
  await openObject(page,'Capillary Lab');
  await expect(page).toHaveURL(/\/capillary$/);
  await expect(workspace).toBeHidden();
  await page.goBack();
  await expect(openedObject(page)).toHaveAccessibleName('Synthetic core sample');
  await expect(workspace).toBeVisible();
  // Old bookmarks open the new place, keep their query and add no history entry.
  await page.goto('/hydrostatic');
  for(const [address,target] of [
    ['/?lang=ru','/workspace?lang=ru'],['/explorer?lang=ru','/workspace?lang=ru'],['/?lang=ru#explorer','/workspace?lang=ru'],
    ['/database?lang=ru','/import?lang=ru'],['/manager','/import'],
    ['/datasets?lang=ru','/import?lang=ru#sources'],['/?lang=ru#data','/import?lang=ru#sources'],['/#lab','/capillary'],
  ]){
    await page.goto(address);
    await expect(page).toHaveURL(url=>url.pathname+url.search+url.hash===target);
    await page.goBack();
    await expect(page).toHaveURL(/\/hydrostatic$/);
  }
  await page.goto('/unknown');
  await expect(page.getByText('Page not found')).toBeVisible();
});

test('removed pages explain where the data went and open the source catalog in Import',async({page})=>{
  const outbound=[];
  page.on('request',request=>{if(/auth|geolab_admins|geolab_browser/.test(request.url()))outbound.push(request.url());});
  for(const address of ['/database','/manager']){
    await page.goto(address);
    await expect(page.getByText('This page was removed')).toBeVisible();
    await expect(page.locator('input[type=password]')).toHaveCount(0);
  }
  await openObject(page,'Capillary Lab');
  await openImport(page);
  await expect(page.getByText('This page was removed')).toHaveCount(0);
  await page.goto('/import#sources');
  const catalog=page.locator('#sources');
  await expect(catalog.getByRole('heading',{name:'Research data catalog'})).toBeInViewport();
  const all=await catalog.getByRole('article').count();
  await catalog.getByLabel('Search sources').fill('mesaverde');
  await expect.poll(()=>catalog.getByRole('article').count()).toBeLessThan(all);
  await catalog.getByLabel('Search sources').fill('no such source');
  await expect(catalog.getByText('No matching sources.')).toBeVisible();
  await catalog.getByLabel('Search sources').fill('');
  await catalog.getByLabel('Record license confirmed').check();
  await expect.poll(()=>catalog.getByRole('article').count()).toBeLessThan(all);
  expect(outbound).toEqual([]);
});

test('Studio shell, theme, compact panel and local import handoff',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await expect(page.getByRole('heading',{name:'Import local data'})).toBeVisible();
  await page.getByRole('button',{name:'Collapse object panel'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button',{name:'Expand object panel'})).toBeFocused();
  await expect(page.getByRole('tree')).toBeHidden();
  await expect(panel(page).getByRole('link',{name:'Import',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Expand object panel'}).click();
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await expect(page.locator('body')).toHaveClass(/bp6-dark/);
  await page.reload();
  await expect(page.locator('body')).toHaveClass(/bp6-dark/);
  await page.getByRole('button',{name:'Try synthetic data'}).click();
  await openAnalysis(page,page.locator('#local-import'));
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(openedObject(page)).toHaveAccessibleName('Synthetic core sample');
  await page.screenshot({path:'test-results/studio-dark.png',fullPage:false});
  await page.getByRole('button',{name:'Switch to light theme'}).click();
  await expect(page.locator('body')).not.toHaveClass(/bp6-dark/);
  await page.screenshot({path:'test-results/studio-light.png',fullPage:false});
  // On a narrow screen the panel covers the work area and closes when an object opens.
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByRole('tree')).toBeHidden();
  await page.getByRole('button',{name:'Expand object panel'}).click();
  await page.screenshot({path:'test-results/studio-mobile.png',fullPage:false});
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tree')).toBeHidden();
  await page.getByRole('button',{name:'Expand object panel'}).click();
  await openObject(page,'Capillary Lab');
  await expect(page.getByRole('tree')).toBeHidden();
  await expect(page.getByRole('heading',{name:'Capillary Lab'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('dock workspace adds independent panels, tabs, closes and retains local source',async({page})=>{
 await page.setViewportSize({width:1600,height:1000});
 await page.goto('/import');
 await page.getByRole('button',{name:'Try synthetic data'}).click();
 await page.getByRole('button',{name:'Add table only',exact:true}).click();
 await openObject(page,'Synthetic core sample');
 const workspace=sessionDock(page);
 await expect(workspace.getByTestId('dock-panel-crossplot')).toBeVisible();
 await expect(workspace.getByTestId('dock-panel-table')).toHaveCount(0);
 await expect(workspace.getByRole('img',{name:/Crossplot of/}).locator('canvas').first()).toBeVisible();

 const plot=workspace.getByRole('img',{name:/Crossplot of/}).first();
 await expect.poll(()=>plot.locator('canvas').first().evaluate(canvas=>{
  const content=canvas.closest('.dock-panel-content');
  const style=getComputedStyle(content);
  const available=content.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  return Math.abs(available-canvas.getBoundingClientRect().width);
 })).toBeLessThanOrEqual(2);
 const before=(await plot.boundingBox()).height;
 const resize=workspace.getByRole('separator',{name:'Resize workspace vertically'});
 await resize.focus();
 await resize.press('ArrowDown');
 await expect.poll(async()=>(await plot.boundingBox()).height).toBeGreaterThan(before+20);
 const afterKey=(await plot.boundingBox()).height;
 await resize.evaluate(handle=>handle.scrollIntoView({block:'center'}));
 const grip=await resize.boundingBox();
 await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
 await page.mouse.down();
 await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2+65,{steps:4});
 await page.mouse.up();
 await expect.poll(async()=>(await plot.boundingBox()).height).toBeGreaterThan(afterKey+40);
 await expect(workspace.getByText('Crossplot 1',{exact:true}).filter({visible:true})).toHaveCount(1);
 await expect(workspace.getByText('Drag tabs to move', {exact:false})).toHaveCount(0);
 await workspace.getByRole('button',{name:'Add tab'}).click();
 await expect(page.getByRole('menuitem',{name:'Curve plot'})).toBeDisabled();
 await page.getByRole('menuitem',{name:'Histogram'}).click();
 await expect(workspace.getByTestId('dock-panel-histogram')).toBeVisible();
 await expect(plot).toBeHidden();
 await workspace.getByRole('button',{name:'Add tab'}).click();
 await page.getByRole('menuitem',{name:'Crossplot'}).click();
 const crossplots=workspace.getByTestId('dock-panel-crossplot');
 await expect(crossplots).toHaveCount(2);
 await expect(workspace.locator('.dv-groupview')).toHaveCount(1);
 const inspector=workspace.getByRole('complementary',{name:'Chart settings'});
 const chart=inspector.getByLabel('Chart to configure');
 const visiblePlot=crossplots.filter({visible:true});
 const yColumn=visiblePlot.getByRole('combobox',{name:'Y axis',exact:true});
 await inspector.getByRole('button',{name:'Restore chart settings'}).click();
 await expect(inspector.getByRole('button',{name:/close/i})).toHaveCount(0);
 await chart.selectOption({label:'Crossplot 3'});
 const xColumn=visiblePlot.getByRole('combobox',{name:'X axis',exact:true});
 await expect(xColumn).toHaveValue('1');
 await inspector.getByRole('checkbox',{name:'Reverse Y',exact:true}).check();
 await inspector.getByRole('button',{name:'Swap X and Y'}).click();
 await expect(xColumn).toHaveValue('2');
 await expect(yColumn).toHaveValue('1');
 await expect(inspector.getByRole('checkbox',{name:'Reverse X',exact:true})).toBeChecked();
 await inspector.getByRole('button',{name:'Swap X and Y'}).click();
 await yColumn.selectOption('3');
 await expect(yColumn).toHaveValue('3');
 await inspector.getByText('Series appearance',{exact:true}).filter({visible:true}).click();
 await inspector.getByRole('textbox',{name:'Series label'}).fill('Reference samples');
 await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
 await expect(chart).toBeHidden();
 await expect(crossplots).toHaveCount(2);
 await inspector.getByRole('button',{name:'Restore chart settings'}).click();
 await expect(yColumn).toHaveValue('3');
 await workspace.getByRole('tab',{name:/Crossplot 1/}).click();
 await expect(yColumn).toHaveValue('2');
 await chart.selectOption({label:'Histogram 2'});
 await expect(inspector.getByRole('combobox',{name:/Histogram column/})).toBeVisible();
 await inspector.getByLabel('Histogram column',{exact:true}).selectOption('2');
 await inspector.getByLabel('Compare groups by').selectOption('0');
 await inspector.getByLabel('Group A',{exact:true}).selectOption({label:'A'});
 await inspector.getByLabel('Group B',{exact:true}).selectOption({label:'B'});
 await inspector.getByLabel('Histogram X scale').selectOption('log');
 await inspector.getByLabel('Histogram Y scale').selectOption('log');
 await inspector.getByLabel('Bar gap').fill('28');
 await inspector.getByLabel('Show cumulative percent').check();
 await workspace.getByRole('tab',{name:/Histogram 2/}).click();
 const histogram=workspace.getByTestId('dock-panel-histogram');
 await expect(histogram.getByText('A · A: 3 plotted')).toBeVisible();
 await expect(histogram.getByText('B · B: 3 plotted')).toBeVisible();
 await expect(histogram.getByText('Cumulative percentages use the plotted values in each group.')).toBeVisible();
 const graph=histogram.getByRole('img',{name:'Histogram of k_md'});
 await expect.poll(()=>graph.evaluate(host=>{
  const canvas=host.querySelector('canvas');
  const top=Math.round(canvas.height*0.25);
  const data=canvas.getContext('2d').getImageData(0,top,canvas.width,canvas.height-top).data;
  const colors=new Set();
  for(let i=0;i<data.length;i+=4){
   if(data[i+3]!==255)continue;
   const color=data[i]*65536+data[i+1]*256+data[i+2];
   if(color===0x176b62||color===0xc0762a)colors.add(color);
  }
  return colors.size;
 })).toBe(2);
 await inspector.getByRole('textbox',{name:'X min',exact:true}).fill('1');
 await inspector.getByRole('textbox',{name:'X max',exact:true}).fill('10');
 await inspector.getByRole('button',{name:'Apply X',exact:true}).click();
 await expect(histogram.getByText('B · B: 0 plotted · 3 outside X range')).toBeVisible();
 await inspector.getByRole('button',{name:'Auto X',exact:true}).click();
 await expect(histogram.getByText('B · B: 3 plotted')).toBeVisible();
 await chart.selectOption({label:'Crossplot 3'});
 await workspace.getByRole('tab',{name:/Crossplot 3/}).click();
 await expect(yColumn).toHaveValue('3');
 await expect(inspector.getByRole('textbox',{name:'Series label'})).toHaveValue('Reference samples');
 await workspace.getByRole('button',{name:'Close Crossplot 3',exact:true}).click();
 await expect(crossplots).toHaveCount(1);
 await workspace.getByRole('tab',{name:/Crossplot 1/}).click();
 await expect(yColumn).toHaveValue('2');
 await openObject(page, 'Capillary Lab');
 await page.goBack();
 await expect(workspace.getByRole('tab').getByText('Histogram 2',{exact:true}).filter({visible:true})).toHaveCount(1);
 await workspace.getByRole('button',{name:'Add tab'}).click();
 await page.getByRole('menuitem',{name:'Table'}).click();
 await page.getByRole('button',{name:'Switch to dark theme'}).click();
 await expect(workspace.getByTestId('dock-panel-table')).toBeVisible();
 await page.screenshot({path:'test-results/dock-workspace-dark.png',fullPage:false});
 await page.getByRole('button',{name:'Switch to light theme'}).click();
 await page.screenshot({path:'test-results/dock-workspace-light.png',fullPage:false});
 await workspace.getByRole('button',{name:'Close Histogram 2',exact:true}).click();
 await workspace.getByRole('button',{name:'Close Crossplot 1',exact:true}).click();
 await expect(inspector.getByText('Add a chart to configure it here.')).toBeVisible();
 await openImport(page);
 await page.getByRole('button',{name:'Remove Synthetic core sample',exact:true}).click();
 await page.goBack();
 await expect(page.getByText('The selected workspace dataset is unavailable.')).toBeVisible();
 await expect(workspace).toHaveCount(0);
});

test('language changes the interface in place and survives reload', async ({page}) => {
  await page.goto('/import');
  await page.getByLabel('Language').selectOption('ru');
  await expect(page.locator('html')).toHaveAttribute('lang','ru');
  await expect(page.getByRole('heading',{name:'Импорт локальных данных'})).toBeVisible();
  await page.getByLabel('Выбрать локальный файл').setInputFiles({
    name:'core-source.csv',mimeType:'text/csv',
    buffer:Buffer.from('original_phi;original_k\n10;20\n30;40'),
  });
  await page.getByRole('button',{name:'Только добавить таблицу',exact:true}).click();
  await openObject(page,'core-source.csv');
  const workspace=sessionDock(page);
  await workspace.getByLabel('Ось X').selectOption({label:'original_phi'});
  await workspace.getByLabel('Ось Y').selectOption({label:'original_k'});
  await workspace.getByRole('button',{name:'Построить график'}).click();
  await expect(workspace.getByRole('img',{name:'Кросс-плот original_phi и original_k'})).toBeVisible();
  await workspace.getByRole('button',{name:'Добавить вкладку'}).click();
  await page.getByRole('menuitem',{name:'Гистограмма',exact:true}).click();
  await expect(workspace.getByRole('tab').getByText('Гистограмма 2',{exact:true})).toBeVisible();
  const inspector=workspace.getByRole('complementary',{name:'Настройки графика'});
  await inspector.getByRole('button',{name:'Развернуть настройки графика'}).click();
  await inspector.getByLabel('График для настройки').selectOption({label:'Гистограмма 2'});
  await inspector.getByLabel('Шкала X гистограммы').selectOption({label:'Логарифмическая'});
  await inspector.getByLabel('Показать накопленный процент').check();
  await expect(workspace.getByText('Накопленный процент рассчитывается по отображаемым значениям каждой группы.')).toBeVisible();
  await page.getByLabel('Язык').selectOption('en');
  await expect(workspace.getByRole('tab').getByText('Histogram 2',{exact:true})).toBeVisible();
  const englishInspector=workspace.getByRole('complementary',{name:'Chart settings'});
  await expect(englishInspector.getByLabel('Histogram X scale')).toHaveValue('log');
  await expect(englishInspector.getByLabel('Show cumulative percent')).toBeChecked();
  await expect(page.getByRole('heading',{name:'core-source.csv',exact:true})).toBeVisible();
  await page.getByLabel('Language').selectOption('ru');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','ru');
  await expect(page.getByText('Пока ничего не открыто')).toBeVisible();
});

test.describe('Russian browser preference',()=>{
  test.use({locale:'ru-RU'});
  test('defaults to Russian and respects an explicit English choice',async({page})=>{
    await page.goto('/');
    await expect(page.getByRole('complementary',{name:'Объекты'})).toBeVisible();
    await page.getByLabel('Язык').selectOption('en');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang','en');
    await expect(page.getByRole('complementary',{name:'Objects'})).toBeVisible();
  });
});

test('workspace table sorts and filters before pagination and manages visible column order',async({page})=>{
 await page.goto('/import');
 const rows = Array.from({length:45},(_,index)=>{
  const value = 45-index;
  return `row-${value};${value},5;${value%2?'alpha':'beta'}`;
 });
 await page.getByLabel('Local data file').setInputFiles({
  name:'table-demo.csv', mimeType:'text/csv',
  buffer:Buffer.from(['sample;score;group',...rows,'missing;;beta'].join('\n')),
 });
 await page.getByRole('button',{name:'Add table only',exact:true}).click();
 await openObject(page,'table-demo.csv');
 const workspace = sessionDock(page);
 await workspace.getByRole('button',{name:'Add tab'}).click();
 await page.getByRole('menuitem',{name:'Table',exact:true}).click();
 const panel = workspace.getByTestId('dock-panel-table').filter({visible:true});
 const score = panel.getByRole('columnheader',{name:'score'});
 const columns = panel.getByRole('columnheader').filter({has:page.getByRole('button')});
 const firstRow = panel.locator('tbody tr').first();
 await panel.getByLabel('Rows per page').selectOption('20');
 await score.getByRole('button').click();
 await expect(score).toHaveAttribute('aria-sort','ascending');
 await expect(firstRow).toContainText('1,5');
 await score.getByRole('button').click();
 await expect(score).toHaveAttribute('aria-sort','descending');
 await expect(firstRow).toContainText('45,5');
 await panel.getByRole('button',{name:'Next',exact:true}).click();
 await expect(firstRow).toContainText('25,5');

 await panel.getByRole('button',{name:'Filters',exact:true}).click();
 await panel.getByRole('button',{name:'Add filter',exact:true}).click();
 await panel.getByLabel('Filter field').selectOption({label:'score'});
 await panel.getByLabel('Operator').selectOption('gte');
 await panel.getByRole('button',{name:'Apply filters'}).click();
 await expect(panel.getByRole('alert')).toBeVisible();
 await expect(panel.getByText('Page 2 / 3')).toBeVisible();
 await panel.getByLabel('Number',{exact:true}).fill('20,5');
 await panel.getByRole('button',{name:'Apply filters'}).click();
 await expect(panel.getByText('26 / 46 rows')).toBeVisible();
 await expect(firstRow).toContainText('45,5');

 await panel.getByRole('button',{name:'Columns',exact:true}).click();
 await panel.getByRole('checkbox',{name:'sample',exact:true}).uncheck();
 await panel.getByRole('button',{name:'Move column up: group',exact:true}).click();
 await expect(columns).toHaveText(['group',/^score/]);
 await expect(firstRow.locator('td:not(.workspace-row-selection)')).toHaveText(['alpha','45,5']);

 await workspace.getByRole('button',{name:'Add tab'}).click();
 await page.getByRole('menuitem',{name:'Table',exact:true}).click();
 await expect(columns).toHaveText(['sample','score','group']);
 await expect(panel.getByText('46 / 46 rows')).toBeVisible();
 await workspace.getByRole('tab',{name:/Table 2/}).click();
 await expect(columns).toHaveText(['group',/^score/]);
 await expect(panel.getByText('26 / 46 rows')).toBeVisible();
 await panel.getByRole('button',{name:'Reset columns'}).click();
 await expect(columns).toHaveText(['sample',/^score/,'group']);
 await panel.getByRole('button',{name:/^Filters/}).click();
 await panel.getByRole('button',{name:'Clear filters'}).click();
 await expect(panel.getByText('46 / 46 rows')).toBeVisible();
});

test('workspace links brushed points and sorted table rows, and shares category color',async({page})=>{
 await page.setViewportSize({width:1600,height:1050});
 await page.goto('/import');
 await page.getByLabel('Local data file').setInputFiles({
  name:'linked.csv', mimeType:'text/csv',
  buffer:Buffer.from('sample;x;y;z\nfirst;1;1;10\nmiddle;5;5;4\nlast;9;9;7'),
 });
 await page.getByRole('button',{name:'Add table only',exact:true}).click();
 await openObject(page,'linked.csv');
 const workspace=sessionDock(page);
 const plot=workspace.getByTestId('dock-panel-crossplot').filter({visible:true});
 await plot.getByLabel('X axis').selectOption({label:'x'});
 await plot.getByLabel('Y axis').selectOption({label:'y'});
 await plot.getByRole('button',{name:'Build chart'}).click();
 const inspector=workspace.getByRole('complementary',{name:'Chart settings'});
 await inspector.getByRole('button',{name:'Restore chart settings'}).click();
 const scales=inspector.getByRole('group',{name:'Axis scales'});
 await scales.getByRole('checkbox',{name:'X histogram'}).uncheck();
 await scales.getByRole('checkbox',{name:'Y histogram'}).uncheck();
 for(const axis of ['X','Y']){
  await scales.getByRole('textbox',{name:axis+' min'}).fill('0');
  await scales.getByRole('textbox',{name:axis+' max'}).fill('10');
  await scales.getByRole('button',{name:'Apply '+axis,exact:true}).click();
 }
 await plot.getByRole('button',{name:'Select area'}).click();
 const canvas=plot.getByRole('img').locator('canvas').first();
 await canvas.scrollIntoViewIfNeeded();
 const bounds=await canvas.boundingBox();
 const x=fraction=>bounds.x+82+fraction*(bounds.width-117);
 const y=fraction=>bounds.y+bounds.height-63-fraction*(bounds.height-138);
 await page.mouse.move(x(.04),y(.04));
 await page.mouse.down();
 await page.mouse.move(x(.2),y(.2),{steps:8});
 await page.mouse.up();
 await expect(plot.getByTestId('linked-plot-count')).toHaveText('1 selected points visible');

 await workspace.getByRole('button',{name:'Add tab'}).click();
 await page.getByRole('menuitem',{name:'Table',exact:true}).click();
 const table=workspace.getByTestId('dock-panel-table');
 const first=table.getByRole('checkbox',{name:'Select source row 1',exact:true});
 const last=table.getByRole('checkbox',{name:'Select source row 3',exact:true});
 await expect(first).toBeChecked();
 await expect(last).not.toBeChecked();
 await table.getByRole('columnheader',{name:'sample'}).getByRole('button').click();
 await table.getByRole('checkbox',{name:'Show selected rows only'}).check();
 await expect(table.locator('tbody tr')).toHaveCount(1);
 await expect(first).toBeChecked();
 await table.getByRole('checkbox',{name:'Show selected rows only'}).uncheck();
 await last.check();

 await workspace.locator('details.workspace-selection summary').click();
 await workspace.getByRole('textbox',{name:'Category name'}).fill('Cluster A');
 await workspace.getByLabel('Category color').fill('#e600ba');
 await workspace.getByRole('button',{name:'Create and assign'}).click();
 await expect(table.locator('tbody [title="Cluster A"]')).toHaveCount(2);
 const category=workspace.getByRole('list',{name:'Selection categories'}).getByRole('button',{name:'Cluster A (2)'});
 await expect(category).toBeVisible();
 await workspace.getByRole('tab',{name:/Crossplot 1/}).click();
 await expect(plot.getByTestId('linked-plot-count')).toHaveText('2 selected points visible');
 // Verify the visual selection stroke on the point selected from the table.
 await expect.poll(()=>canvas.evaluate(element=>{
  const width=element.clientWidth,height=element.clientHeight;
  const ratio=element.width/width;
  const x=Math.round((82+.9*(width-117))*ratio);
  const y=Math.round((height-63-.9*(height-138))*ratio);
  const pixels=element.getContext('2d').getImageData(x-5,y-5,11,11).data;
  return Array.from({length:pixels.length/4},(_,index)=>index*4)
   .some(i=>pixels[i]<35&&pixels[i+1]<45&&pixels[i+2]<65&&pixels[i+3]>230);
 })).toBeTruthy();

 await workspace.getByRole('button',{name:'Add tab'}).click();
 await page.getByRole('menuitem',{name:'Crossplot',exact:true}).click();
 await plot.getByLabel('X axis').selectOption({label:'x'});
 await plot.getByLabel('Y axis').selectOption({label:'y'});
 await plot.getByRole('button',{name:'Build chart'}).click();
 await inspector.getByLabel('Chart to configure').selectOption({label:'Crossplot 3'});
 await plot.getByRole('combobox',{name:'Y axis',exact:true}).selectOption({label:'z'});
 await expect(plot.getByRole('img',{name:'Crossplot of x and z'})).toBeVisible();
 await expect(plot.getByTestId('linked-plot-count')).toHaveText('2 selected points visible');
 await workspace.locator('details.workspace-selection').getByRole('button',{name:'Clear selection'}).click();
 await expect(plot.getByTestId('linked-plot-count')).toHaveText('0 selected points visible');
 await expect.poll(()=>canvas.evaluate(element=>{
  const pixels=element.getContext('2d').getImageData(0,0,element.width,element.height).data;
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i]>205&&pixels[i+1]<20&&pixels[i+2]>165&&pixels[i+3]>100)return true;
  }
  return false;
 })).toBeTruthy();
 await category.click();
 await expect(plot.getByTestId('linked-plot-count')).toHaveText('2 selected points visible');
});
