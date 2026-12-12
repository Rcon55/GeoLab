import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('local file, statistics, explicit units and safe subset download', async ({ page, baseURL }) => {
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
  await page.goto('/explorer');
  const explorer = page.locator('#explorer');
  await explorer.getByLabel('Local data file').setInputFiles({
    name: 'private-test.csv', mimeType: 'text/csv',
    buffer: Buffer.from('well;phi;k;secret\nWell-X;25;100;secret-a\nWell-X;30;50;secret-b\nWell-Y;;10;secret-c'),
  });
  await expect(explorer.getByText('3 rows · 4 columns · 1 empty cells')).toBeVisible();
  await expect(explorer.getByRole('heading', { name: 'Column quality & descriptive statistics' })).toBeVisible();
  await explorer.getByLabel('Distribution column').selectOption('1');
  await expect(explorer.getByRole('img', {name:'Histogram of phi'})).toBeVisible();
  await explorer.getByLabel('X column').selectOption('1');
  await explorer.getByLabel('Y column').selectOption('2');
  await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
  await expect(explorer.getByText('2 valid pairs; 1 excluded; 2 plotted.')).toBeVisible();
  await expect(explorer.getByRole('img',{name:'Crossplot of phi and k'}).locator('canvas').first()).toBeVisible();
  await expect(explorer.getByRole('img',{name:'Histogram of phi'}).locator('canvas').first()).toBeVisible();
  await explorer.getByLabel('Log₁₀ X (positive values only)').check();
  await expect(explorer.getByText('2 valid pairs; 1 excluded; 2 plotted.')).toBeVisible();
  await explorer.getByLabel('Color / group series by').selectOption('3');
  await expect(explorer.getByText('2 series',{exact:true})).toBeVisible();
  await explorer.getByRole('button',{name:'Select all plotted rows'}).click();
  await expect(explorer.getByTestId('distribution-scope')).toHaveText('Selected rows: 2');
  await expect(explorer.getByRole('heading',{name:'Selected source rows'})).toBeVisible();
  await explorer.getByLabel('Follow crossplot selection').uncheck();
  await expect(explorer.getByTestId('distribution-scope')).toHaveText('All rows: 3');
  await explorer.getByLabel('Follow crossplot selection').check();
  await explorer.getByRole('button',{name:'Clear selection'}).click();
  await expect(explorer.getByTestId('distribution-scope')).toHaveText('All rows: 3');
  await explorer.getByLabel('Optional sample grouping').selectOption('0');
  const porosity = explorer.getByTestId('mapping-porosity_fraction');
  const perm = explorer.getByTestId('mapping-absolute_permeability_m2');
  await porosity.getByLabel('Porosity', { exact: true }).selectOption('1');
  await explorer.getByRole('button', { name: 'Prepare local preview' }).click();
  await expect(explorer.getByRole('alert')).toContainText('Unknown field or unit');
  await porosity.getByLabel('Source unit').selectOption('%');
  await perm.getByLabel('Absolute permeability', { exact: true }).selectOption('2');
  await perm.getByLabel('Source unit').selectOption('mD');
  await explorer.getByRole('button', { name: 'Prepare local preview' }).click();
  const download = explorer.getByRole('button', { name: 'Download local CSV' });
  await expect(download).toBeDisabled();
  await explorer.getByLabel(/I have checked the selected fields/).check();
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await pending;
  const path = await file.path();
  const csv = await readFile(path, 'utf8');
  expect(csv).toContain('"sample_id","porosity_fraction","absolute_permeability_m2"');
  expect(csv).toContain('"sample-1","0.25"');
  expect(csv).not.toMatch(/Well-X|Well-Y|secret|private-test/);
  expect(outbound).toEqual([]);
  await explorer.getByRole('button', {name:'Clear',exact:true}).click();
  await expect(explorer.getByRole('heading', {name:'private-test.csv'})).toHaveCount(0);
});

test('shared Python hydrostatic model executes in Chromium', async ({ page }) => {
  await page.goto('/capillary');
  const lab = page.locator('#lab');
  const start = Date.now();
  await lab.getByRole('button', { name: 'Calculate in Python' }).click();
  await expect(lab.locator('output')).toContainText('19.6133 kPa', { timeout: 70000 });
  console.log('Initial calculation (including Pyodide load):', Date.now() - start, 'ms');
  await lab.getByLabel('Height (m)').fill('100');
  await lab.getByRole('button', { name: 'Calculate in Python' }).click();
  await expect(lab.locator('output')).toContainText('196.133 kPa');
});

test('detached crossplot shares settings and selected rows and docks on close', async ({page})=>{
  await page.goto('/explorer');
  const explorer=page.locator('#explorer');
  await explorer.getByLabel('Local data file').setInputFiles({
    name:'window-test.csv',mimeType:'text/csv',
    buffer:Buffer.from('id;phi;k\nA;20;100\nB;25;200\nC;;300')
  });
  await explorer.getByLabel('X column').selectOption('1');
  await explorer.getByLabel('Y column').selectOption('2');
  const wait=page.waitForEvent('popup');
  await explorer.getByRole('button',{name:/Open in separate window/}).click();
  const popup=await wait;
  await expect(popup).toHaveTitle('GeoLab — Crossplot');
  await expect(popup.getByRole('img',{name:'Crossplot of phi and k'}).locator('canvas').first()).toBeVisible();
  await expect(explorer.getByText('Crossplot is open in a separate window')).toBeVisible();
  await expect(explorer.getByRole('img',{name:'Crossplot of phi and k'})).toHaveCount(0);
  await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
  await expect(popup.getByLabel('Log₁₀ Y (positive values only)')).toBeChecked();
  await popup.getByLabel('Y column').selectOption('1');
  await expect(explorer.getByLabel('Y column')).toHaveValue('1');
  await expect(popup.getByRole('img',{name:'Crossplot of phi and phi'}).locator('canvas').first()).toBeVisible();
  await popup.getByRole('button',{name:'Select all plotted rows'}).click();
  await expect(explorer.getByTestId('distribution-scope')).toHaveText('Selected rows: 2');
  await popup.close();
  await expect(explorer.getByRole('img',{name:'Crossplot of phi and phi'}).locator('canvas').first()).toBeVisible();
  await expect(explorer.getByTestId('distribution-scope')).toHaveText('Selected rows: 2');
  await explorer.getByRole('button',{name:'Hide settings'}).click();
  await expect(explorer.getByLabel('X column')).toHaveCount(0);
  await explorer.getByRole('button',{name:'Show settings'}).click();
  await expect(explorer.getByLabel('X column')).toHaveValue('1');
  const second=page.waitForEvent('popup');
  await explorer.getByRole('button',{name:/Open in separate window/}).click();
  const again=await second;
  await expect(again.getByRole('img',{name:'Crossplot of phi and phi'}).locator('canvas').first()).toBeVisible();
  const closed=again.waitForEvent('close');
  await explorer.getByRole('button',{name:'Clear',exact:true}).click();
  await closed;
});

test('module routes, legacy links and local workspace preservation',async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'GeoLab Studio'})).toBeVisible();
  const nav=page.getByRole('navigation',{name:'Modules'});
  await nav.getByRole('link',{name:'Data Explorer'}).click();
  await expect(page).toHaveURL(/\/explorer$/);
  await page.getByRole('button',{name:'Try synthetic data'}).click();
  await expect(page.getByRole('heading',{name:'Synthetic core sample'})).toBeVisible();
  await nav.getByRole('link',{name:'Open Data'}).click();
  await expect(page).toHaveURL(/\/datasets$/);
  await expect(page.getByRole('heading',{name:'Research data catalog'})).toBeVisible();
  await expect(page.locator('#explorer')).toBeHidden();
  await page.goBack();
  await expect(page.getByRole('heading',{name:'Synthetic core sample'})).toBeVisible();
  await page.goto('/#lab');
  await expect(page).toHaveURL(/\/capillary$/);
  await expect(page.getByRole('heading',{name:'Hydrostatic pressure'})).toBeVisible();
  await page.goto('/datasets');
  await expect(page.getByRole('heading',{name:'Research data catalog'})).toBeVisible();
});

test('Data Manager is separate and fails closed without configuration',async({page})=>{await page.goto('/manager');await expect(page.getByRole('heading',{name:'Data Manager'})).toBeVisible();await expect(page.locator('#manager').getByRole('status')).toContainText('not configured');await expect(page.getByRole('button',{name:'Upload original'})).toHaveCount(0);});

test('Database Browser is separate and requires configured access',async({page})=>{await page.goto('/database');await expect(page.getByRole('heading',{name:'Database Browser'})).toBeVisible();await expect(page.locator('#database').getByRole('status')).toContainText('not configured');await expect(page.locator('#database table')).toHaveCount(0);});

test('manual scales, marginal toggles and page wheel scrolling',async({page})=>{
 await page.goto('/explorer');
 const explorer=page.locator('#explorer');
 await explorer.getByLabel('Local data file').setInputFiles({name:'scales.csv',mimeType:'text/csv',buffer:Buffer.from('phi;k\n10;1\n20;10\n30;100')});
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
 const graph=explorer.getByRole('img',{name:'Crossplot of phi and k'});
 await expect(graph.locator('canvas').first()).toBeVisible();
 const scale=explorer.getByRole('group',{name:'Axis scales'});
 await expect(scale.getByLabel('X histogram')).toBeChecked();
 await expect(scale.getByLabel('Y histogram')).toBeChecked();
 await scale.getByLabel('X min',{exact:true}).fill('15');
 await scale.getByLabel('X max',{exact:true}).fill('25');
 await scale.getByRole('button',{name:'Apply X',exact:true}).click();
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 1 plotted.')).toBeVisible();
 await scale.getByLabel('Y histogram').uncheck();
 await expect(graph.locator('canvas').first()).toBeVisible();
 await scale.getByRole('button',{name:'Auto X',exact:true}).click();
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
 await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
 await scale.getByLabel('Y min',{exact:true}).fill('0');
 await scale.getByRole('button',{name:'Apply Y',exact:true}).click();
 await expect(scale.getByRole('alert')).toContainText('positive');
 await scale.getByRole('button',{name:'Auto both'}).click();
 await expect(scale.getByRole('alert')).toHaveCount(0);
 await graph.scrollIntoViewIfNeeded();
 const box=await graph.boundingBox();if(!box)throw new Error('No plot bounding box');
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 const before=await page.evaluate(()=>window.scrollY);
 await page.mouse.wheel(0,300);
 await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(before);
 const pending=page.waitForEvent('popup');
 await explorer.getByRole('button',{name:/Open in separate window/}).click();
 const popup=await pending;
 const popScale=popup.getByRole('group',{name:'Axis scales'});
 await popScale.getByLabel('X min',{exact:true}).fill('15');
 await popScale.getByLabel('X max',{exact:true}).fill('25');
 await popScale.getByRole('button',{name:'Apply X',exact:true}).click();
 await expect(popup.getByText('3 valid pairs; 0 excluded; 1 plotted.')).toBeVisible();
 await popup.close();
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 1 plotted.')).toBeVisible();
 await expect(explorer.getByLabel('X min',{exact:true})).toHaveValue('15');
});

test('tiny SI permeability does not collapse on log Y; histograms can be hidden together',async({page})=>{
 await page.goto('/explorer');
 const explorer=page.locator('#explorer');
 await explorer.getByLabel('Decimal separator').selectOption('.');
 await explorer.getByLabel('Local data file').setInputFiles({name:'tiny-permeability.csv',mimeType:'text/csv',buffer:Buffer.from('phi;k_m2\n0.04;1e-21\n0.10;1e-18\n0.20;1e-14')});
 await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
 await explorer.getByLabel('Marker size',{exact:true}).fill('15');
 await explorer.getByLabel('Marker opacity').fill('100');
 const graph=explorer.getByRole('img',{name:'Crossplot of phi and k_m2'});
 await expect(graph.locator('canvas').first()).toBeVisible();
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
 // Verify painted marker geometry, not merely that a canvas exists. The teal
 // scatter markers are distinct from the muted histogram color.
 const spread=()=>graph.evaluate(host=>{
  const ys=[];
  for(const c of host.querySelectorAll('canvas')){
   const ctx=c.getContext('2d');if(!ctx)continue;
   const {data}=ctx.getImageData(0,0,c.width,c.height);
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;if(data[i+3]>245&&Math.abs(data[i]-23)<=2&&Math.abs(data[i+1]-107)<=2&&Math.abs(data[i+2]-98)<=2){ys.push(y/c.height);break;}}
  }
  return ys.length?Math.max(...ys)-Math.min(...ys):0;
 });
 await expect.poll(spread).toBeGreaterThan(.25);
 await explorer.getByRole('button',{name:'Hide histograms',exact:true}).click();
 await expect(explorer.getByLabel('X histogram')).not.toBeChecked();
 await expect(explorer.getByLabel('Y histogram')).not.toBeChecked();
 await expect.poll(spread).toBeGreaterThan(.35);
 await explorer.getByRole('button',{name:'Show histograms',exact:true}).click();
 await expect(explorer.getByLabel('X histogram')).toBeChecked();
 await expect(explorer.getByLabel('Y histogram')).toBeChecked();
 await expect.poll(spread).toBeGreaterThan(.25);
});

test('Studio shell, theme, compact navigation and local import handoff',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  const nav=page.getByRole('navigation',{name:'Modules'});
  await expect(page.getByRole('heading',{name:'Import local data'})).toBeVisible();
  await page.getByRole('button',{name:'Collapse navigation'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button',{name:'Expand navigation'})).toBeVisible();
  await expect(nav.getByRole('link',{name:'Data Explorer'})).toBeVisible();
  await page.getByRole('button',{name:'Expand navigation'}).click();
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await expect(page.locator('body')).toHaveClass(/bp6-dark/);
  await page.reload();
  await expect(page.locator('body')).toHaveClass(/bp6-dark/);
  await page.getByRole('button',{name:'Try synthetic data'}).click();
  await page.getByRole('button',{name:'Open in Data Explorer'}).click();
  await expect(page).toHaveURL(/\/explorer$/);
  await expect(page.getByRole('heading',{name:'Synthetic core sample'})).toBeVisible();
  await nav.getByRole('link',{name:'Open Data'}).click();
  await page.goBack();
  await expect(page.getByRole('heading',{name:'Synthetic core sample'})).toBeVisible();
  await page.screenshot({path:'test-results/studio-dark.png',fullPage:false});
  await page.getByRole('button',{name:'Switch to light theme'}).click();
  await expect(page.locator('body')).not.toHaveClass(/bp6-dark/);
  await page.screenshot({path:'test-results/studio-light.png',fullPage:false});
  await page.setViewportSize({width:390,height:844});
  await expect(nav.getByRole('link',{name:'Data Explorer'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:'test-results/studio-mobile.png',fullPage:false});
});

test('dock workspace adds independent panels, tabs, closes and retains local source',async({page})=>{
 await page.setViewportSize({width:1600,height:1000});
 await page.goto('/workspace');
 await page.getByRole('button',{name:'Try synthetic data'}).click();
 const workspace=page.getByTestId('dock-workspace');
 await expect(workspace.getByTestId('dock-panel-crossplot')).toBeVisible();
 await expect(workspace.getByTestId('dock-panel-table')).toBeVisible();
 await expect(workspace.getByRole('img',{name:/Crossplot of/}).locator('canvas').first()).toBeVisible();
 await expect(workspace.getByRole('button',{name:'Add curve plot'})).toBeDisabled();
 await workspace.getByLabel('New panel position').selectOption('below');
 await workspace.getByRole('button',{name:'Add histogram'}).click();
 await expect(workspace.getByTestId('dock-panel-histogram')).toBeVisible();
 await workspace.getByLabel('New panel position').selectOption('within');
 await workspace.getByRole('button',{name:'Add crossplot'}).click();
 const crossplots=workspace.getByTestId('dock-panel-crossplot');
 await expect(crossplots).toHaveCount(2);
 const inspector=workspace.getByRole('complementary',{name:'Chart settings'});
 const chart=inspector.getByLabel('Chart to configure');
 const yColumn=inspector.getByRole('combobox',{name:'Y column',exact:true});
 await expect(inspector.getByRole('button',{name:/close/i})).toHaveCount(0);
 await chart.selectOption({label:'Crossplot 4'});
 await yColumn.selectOption('3');
 await expect(yColumn).toHaveValue('3');
 await inspector.getByText('Series appearance',{exact:true}).filter({visible:true}).click();
 await inspector.getByRole('textbox',{name:'Series label'}).fill('Reference samples');
 await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
 await expect(chart).toBeHidden();
 await expect(crossplots).toHaveCount(2);
 await inspector.getByRole('button',{name:'Restore chart settings'}).click();
 await expect(yColumn).toHaveValue('3');
 await chart.selectOption({label:'Crossplot 1'});
 await expect(yColumn).toHaveValue('2');
 await chart.selectOption({label:'Histogram 3'});
 await expect(inspector.getByRole('combobox',{name:/Histogram column/})).toBeVisible();
 await chart.selectOption({label:'Crossplot 4'});
 await expect(yColumn).toHaveValue('3');
 await expect(inspector.getByRole('textbox',{name:'Series label'})).toHaveValue('Reference samples');
 await crossplots.last().getByRole('button',{name:'Close Crossplot 4',exact:true}).click();
 await expect(crossplots).toHaveCount(1);
 await expect(yColumn).toHaveValue('2');
 await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Open Data'}).click();
 await page.goBack();
 await expect(workspace.getByTestId('dock-panel-histogram')).toBeVisible();
 await page.getByRole('button',{name:'Switch to dark theme'}).click();
 await expect(workspace.getByTestId('dock-panel-table')).toBeVisible();
 await page.screenshot({path:'test-results/dock-workspace-dark.png',fullPage:false});
 await page.getByRole('button',{name:'Switch to light theme'}).click();
 await page.screenshot({path:'test-results/dock-workspace-light.png',fullPage:false});
 await workspace.getByTestId('dock-panel-histogram').getByRole('button',{name:'Close Histogram 3',exact:true}).click();
 await crossplots.first().getByRole('button',{name:'Close Crossplot 1',exact:true}).click();
 await expect(inspector.getByText('Add a chart to configure it here.')).toBeVisible();
 await page.getByRole('button',{name:'Clear',exact:true}).click();
 await expect(workspace).toHaveCount(0);
});
