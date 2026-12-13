import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function openImport(page) {
  await page.goto('/import');
  return page.locator('#local-import');
}
async function openExplorer(page, importer) {
  await importer.getByRole('button', {name:'Open in Data Explorer',exact:true}).click();
  return page.locator('#explorer');
}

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
  const importer = await openImport(page);
  await importer.getByLabel('Local data file').setInputFiles({
    name: 'private-test.csv', mimeType: 'text/csv',
    buffer: Buffer.from('well;phi;k;secret\nWell-X;25;100;secret-a\nWell-X;30;50;secret-b\nWell-Y;;10;secret-c'),
  });
  await expect(importer.getByText('3 rows · 4 columns · 1 empty cells')).toBeVisible();
  await expect(importer.getByRole('heading', { name: 'Column quality & descriptive statistics' })).toBeVisible();
  const explorer = await openExplorer(page, importer);
  await expect(explorer.getByLabel('Local data file')).toHaveCount(0);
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
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Import',exact:true}).click();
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
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Data Explorer'}).click();
  await expect(explorer.getByRole('heading', {name:'private-test.csv'})).toHaveCount(0);
});

test('shared Python hydrostatic model executes in Chromium', async ({ page }) => {
  await page.goto('/capillary');
  const lab = page.locator('#lab');
  await lab.getByText('Hydrostatic pressure',{exact:true}).click();
  const start = Date.now();
  await lab.getByRole('button', { name: 'Calculate in Python' }).click();
  await expect(lab.locator('output')).toContainText('19.6133 kPa', { timeout: 70000 });
  console.log('Initial calculation (including Pyodide load):', Date.now() - start, 'ms');
  await lab.getByLabel('Height (m)').fill('100');
  await lab.getByRole('button', { name: 'Calculate in Python' }).click();
  await expect(lab.locator('output')).toContainText('196.133 kPa');
});

test('detached crossplot shares settings and selected rows and docks on close', async ({page})=>{
  const importer=await openImport(page);
  await importer.getByLabel('Local data file').setInputFiles({
    name:'window-test.csv',mimeType:'text/csv',
    buffer:Buffer.from('id;phi;k\nA;20;100\nB;25;200\nC;;300')
  });
  const explorer=await openExplorer(page,importer);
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
  await explorer.getByRole('button',{name:'Remove selection',exact:true}).click();
  await closed;
});

test('module routes, legacy links and local workspace preservation',async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'GeoLab Studio'})).toBeVisible();
  const nav=page.getByRole('navigation',{name:'Modules'});
  await nav.getByRole('link',{name:'Data Explorer'}).click();
  await expect(page).toHaveURL(/\/explorer$/);
  await nav.getByRole('link',{name:'Import',exact:true}).click();
  await page.getByRole('button',{name:'Try synthetic data'}).click();
  await openExplorer(page,page.locator('#local-import'));
  await expect(page.getByRole('heading',{name:'Synthetic core sample'})).toBeVisible();
  await nav.getByRole('link',{name:'Open Data'}).click();
  await expect(page).toHaveURL(/\/datasets$/);
  await expect(page.getByRole('heading',{name:'Research data catalog'})).toBeVisible();
  await expect(page.locator('#explorer')).toBeHidden();
  await page.goBack();
  await expect(page.getByRole('heading',{name:'Synthetic core sample'})).toBeVisible();
  await page.goto('/#lab');
  await expect(page).toHaveURL(/\/capillary$/);
  await expect(page.getByRole('heading',{name:'Capillary Lab',exact:true})).toBeVisible();
  await page.goto('/datasets');
  await expect(page.getByRole('heading',{name:'Research data catalog'})).toBeVisible();
});

test('Data Manager is separate and fails closed without configuration',async({page})=>{await page.goto('/manager');await expect(page.getByRole('heading',{name:'Data Manager'})).toBeVisible();await expect(page.locator('#manager').getByRole('status')).toContainText('not configured');await expect(page.getByRole('button',{name:'Upload original'})).toHaveCount(0);});

test('Database Browser is separate and requires configured access',async({page})=>{await page.goto('/database');await expect(page.getByRole('heading',{name:'Database Browser'})).toBeVisible();await expect(page.locator('#database').getByRole('status')).toContainText('not configured');await expect(page.locator('#database table')).toHaveCount(0);});

test('manual scales, marginal toggles and page wheel scrolling',async({page})=>{
 const importer=await openImport(page);
 await importer.getByLabel('Local data file').setInputFiles({name:'scales.csv',mimeType:'text/csv',buffer:Buffer.from('phi;k\n10;1\n20;10\n30;100')});
 const explorer=await openExplorer(page,importer);
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
 const graph=explorer.getByRole('img',{name:'Crossplot of phi and k'});
 await expect(graph.locator('canvas').first()).toBeVisible();
 const scale=explorer.getByRole('group',{name:'Axis scales'});
 await expect(scale.getByLabel('X histogram')).toBeChecked();
 await expect(scale.getByLabel('Y histogram')).toBeChecked();
 await explorer.getByText('Grid, legend & histograms',{exact:true}).click();
 await explorer.getByLabel('X grid',{exact:true}).uncheck();
 await explorer.getByLabel('Show series legend').uncheck();
 await explorer.getByLabel('X tick step',{exact:true}).fill('5');
 await explorer.getByRole('button',{name:'Apply X step',exact:true}).click();
 await explorer.getByRole('slider', {name:/Histogram bins/}).fill('30');
 await expect(graph.locator('canvas').first()).toBeVisible();
 await scale.getByLabel('X min',{exact:true}).fill('15');
 await scale.getByLabel('X max',{exact:true}).fill('25');
 await scale.getByRole('button',{name:'Apply X',exact:true}).click();
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 1 plotted.')).toBeVisible();
 await scale.getByLabel('Y histogram').uncheck();
 await expect(graph.locator('canvas').first()).toBeVisible();
 await scale.getByRole('button',{name:'Auto X',exact:true}).click();
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
 await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
 await expect(scale.getByLabel('Y min',{exact:true})).toHaveValue('0.1');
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
 await expect(scale.getByLabel('X min',{exact:true})).toHaveValue('15');
});

test('tiny SI permeability does not collapse on log Y; histograms can be hidden together',async({page})=>{
 await page.addInitScript(()=>{
  const original=CanvasRenderingContext2D.prototype.fillText;
  window.powerTicks=new Set();
  CanvasRenderingContext2D.prototype.fillText=function(label,...args){
   if(/^10⁻[⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(label))window.powerTicks.add(label);
   return original.call(this,label,...args);
  };
 });
 const importer=await openImport(page);
 await importer.getByLabel('Decimal separator').selectOption('.');
 await importer.getByLabel('Local data file').setInputFiles({name:'tiny-permeability.csv',mimeType:'text/csv',buffer:Buffer.from('phi;k_m2\n0.04;1e-21\n0.10;1e-18\n0.20;1e-14')});
 const explorer=await openExplorer(page,importer);
 await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
 await explorer.getByLabel('Marker size', {exact:true}).fill('15');
 await explorer.getByLabel('Marker opacity').fill('100');
 const graph=explorer.getByRole('img',{name:'Crossplot of phi and k_m2'});
 await expect.poll(()=>page.evaluate(()=>window.powerTicks.size)).toBeGreaterThan(0);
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

test('crossplot edits and resets styles independently by series', async ({page}) => {
  const importer = await openImport(page);
  await importer.getByLabel('Local data file').setInputFiles({
    name: 'grouped.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('phi;k;facies\n1;10;A\n2;20;B'),
  });
  const explorer = await openExplorer(page, importer);
  await explorer.getByLabel('Color / group series by').selectOption({label: 'facies'});
  await explorer.getByText('Series appearance', {exact:true}).click();
  const series = explorer.getByLabel('Series to style');
  await series.selectOption({label: 'Value: A'});
  await explorer.getByLabel('Series label', {exact:true}).fill('Sandstone');
  await explorer.getByLabel('Series marker', {exact:true}).selectOption('diamond');
  await explorer.getByLabel('Series marker size').fill('15');
  await explorer.getByLabel('Series opacity').fill('100');
  await explorer.getByLabel('Custom series color').check();
  await explorer.getByLabel('Series color', {exact:true}).fill('#e300c3');
  const hasCustomColor = () => explorer.getByRole('img', {name:'Crossplot of phi and k'}).evaluate(host => {
    for (const canvas of host.querySelectorAll('canvas')) {
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 227 && pixels[i + 1] === 0 && pixels[i + 2] === 195 && pixels[i + 3] === 255) return true;
      }
    }
    return false;
  });
  await expect.poll(hasCustomColor).toBe(true);
  await series.selectOption({label: 'Value: B'});
  await expect(explorer.getByLabel('Series label', {exact:true})).toHaveValue('');
  await expect(explorer.getByLabel('Series marker', {exact:true})).toHaveValue('');
  await series.selectOption({label: 'Value: A'});
  await expect(explorer.getByLabel('Series label', {exact:true})).toHaveValue('Sandstone');
  await expect(explorer.getByLabel('Series marker', {exact:true})).toHaveValue('diamond');
  await explorer.getByRole('button', {name:'Reset series appearance'}).click();
  await expect.poll(hasCustomColor).toBe(false);
  await expect(explorer.getByLabel('Series marker', {exact:true})).toHaveValue('');
});

test('independent selections filter one source and overlay mixed units across imports', async ({page})=>{
  const importer=await openImport(page);
  const upload=importer.getByLabel('Local data file');
  await upload.setInputFiles({name:'percent.csv',mimeType:'text/csv',buffer:Buffer.from('phi;depth;well\n20;2400;A\n25;2500;A\n30;2500;B')});
  const declare=async(unit)=>{
    const mapping=importer.getByTestId('active-import-preview');
    await mapping.getByRole('button',{name:'Measurement quantities and source units',exact:true}).click();
    await mapping.getByLabel('phi quantity',{exact:true}).selectOption('porosity_fraction');
    await mapping.getByLabel('phi source unit',{exact:true}).selectOption(unit);
    await mapping.getByLabel('depth quantity',{exact:true}).selectOption('depth_m');
    await mapping.getByLabel('depth source unit',{exact:true}).selectOption('m');
  };
  await declare('%');
  await importer.getByRole('button',{name:'Add to available data'}).click();
  await importer.getByLabel('Decimal separator').selectOption('.');
  await upload.setInputFiles({name:'fraction.csv',mimeType:'text/csv',buffer:Buffer.from('phi;depth;well\n0.25;2500;C')});
  await declare('fraction');
  const explorer=await openExplorer(page,importer);
  await explorer.getByLabel('Available dataset').selectOption({label:'percent.csv (Local)'});
  await explorer.getByRole('button',{name:'Add selection'}).click();
  await explorer.getByRole('button',{name:'Add selection'}).click();
  const cards=explorer.locator('section.explorer-block');
  const lower=cards.nth(1),upper=cards.nth(2);
  for(const [card,name,start,end] of [[lower,'Lower',2400,2500],[upper,'Upper',2500,2600]]){
    await card.getByLabel('Selection name').fill(name);
    await card.getByRole('button',{name:'Add filter'}).click();
    await card.getByLabel('Filter field').selectOption({label:'depth [m]'});
    await card.getByLabel('Operator').selectOption('range');
    await card.getByLabel('Lower bound',{exact:true}).fill(String(start));
    await card.getByLabel('Upper bound',{exact:true}).fill(String(end));
    await card.getByRole('button',{name:'Add filter'}).click();
    await card.getByLabel('Filter field').last().selectOption({label:'well'});
    await card.getByLabel('Operator').last().selectOption('category');
    await card.getByLabel('Values (select one or more)').selectOption('A');
    await expect(card.getByRole('status')).toHaveText('1 of 3 records match');
  }
  await explorer.getByLabel('X quantity').selectOption('porosity_fraction');
  await explorer.getByLabel('Y quantity').selectOption('depth_m');
  for(let i=0;i<3;i++){
    const card=cards.nth(i);
    await card.getByLabel('X source column').selectOption({label:'phi'});
    await card.getByLabel('Y source column').selectOption({label:'depth'});
  }
  await expect(explorer.getByText('3 series',{exact:true})).toBeVisible();
  await explorer.getByRole('button',{name:'Select all plotted rows'}).click();
  const selected=explorer.getByRole('heading',{name:'Selected source rows'}).locator('..');
  await expect(selected.getByRole('cell',{name:'0.25',exact:true})).toHaveCount(2);
  await expect(selected.getByRole('cell',{name:'fraction.csv',exact:true})).toHaveCount(1);
  await expect(selected.getByRole('cell',{name:'percent.csv',exact:true})).toHaveCount(2);
  await explorer.getByLabel('Unit system').selectOption('us');
  await upper.getByText('Filtered table',{exact:true}).click();
  await expect(upper.getByRole('columnheader',{name:'depth [ft]'})).toBeVisible();
  await expect(upper.getByRole('status')).toHaveText('1 of 3 records match');
  await expect(explorer.getByRole('img',{name:'Crossplot of Porosity [%] and Depth [ft]'})).toBeVisible();
  await explorer.getByLabel('Y display unit').selectOption('m');
  await expect(explorer.getByRole('img',{name:'Crossplot of Porosity [%] and Depth [m]'})).toBeVisible();
  await explorer.getByLabel('Log₁₀ Y (positive values only)').check();
  await explorer.getByRole('button',{name:'Swap X and Y'}).click();
  await expect(explorer.getByRole('img',{name:'Crossplot of Depth [m] and Porosity [%]'})).toBeVisible();
  await expect(explorer.getByLabel('X quantity')).toHaveValue('depth_m');
  await expect(explorer.getByLabel('X display unit')).toHaveValue('m');
  await expect(upper.getByLabel('X source column').locator('option:checked')).toHaveText('depth');
  await expect(explorer.getByLabel('Log₁₀ X (positive values only)')).toBeChecked();
  await expect(explorer.getByText('3 series',{exact:true})).toBeVisible();
  await expect(upper.getByRole('columnheader',{name:'depth [ft]'})).toBeVisible();
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Open Data'}).click();
  await page.goBack();
  await expect(upper.getByLabel('Lower bound',{exact:true})).toHaveValue('2500');
});

test('dock workspace adds independent panels, tabs, closes and retains local source',async({page})=>{
 await page.setViewportSize({width:1600,height:1000});
 await page.goto('/import');
 await page.getByRole('button',{name:'Try synthetic data'}).click();
 await page.getByRole('button',{name:'Add to available data',exact:true}).click();
 await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Workspace',exact:true}).click();
 const workspace=page.getByTestId('dock-workspace');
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
 const yColumn=inspector.getByRole('combobox',{name:'Y column',exact:true});
 await inspector.getByRole('button',{name:'Restore chart settings'}).click();
 await expect(inspector.getByRole('button',{name:/close/i})).toHaveCount(0);
 await chart.selectOption({label:'Crossplot 3'});
 const xColumn=inspector.getByRole('combobox',{name:'X column',exact:true});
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
 await chart.selectOption({label:'Crossplot 1'});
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
 await expect(yColumn).toHaveValue('2');
 await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Open Data'}).click();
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
 await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Import',exact:true}).click();
 await page.getByRole('button',{name:'Remove Synthetic core sample',exact:true}).click();
 await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Workspace',exact:true}).click();
 await expect(workspace).toHaveCount(0);
});

test('language changes the interface in place and survives reload', async ({page}) => {
  await page.goto('/import');
  await page.getByLabel('Language').selectOption('ru');
  await expect(page.locator('html')).toHaveAttribute('lang','ru');
  await expect(page.getByRole('heading',{name:'Импорт локальных данных'})).toBeVisible();
  await page.getByLabel('Локальный файл').setInputFiles({
    name:'core-source.csv',mimeType:'text/csv',
    buffer:Buffer.from('original_phi;original_k\n10;20\n30;40'),
  });
  await page.getByRole('button',{name:'Добавить в доступные наборы',exact:true}).click();
  await page.getByRole('navigation',{name:'Модули'}).getByRole('link',{name:'Рабочая область',exact:true}).click();
  const workspace=page.getByTestId('dock-workspace');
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
  await expect(page.getByLabel('Workspace dataset')).toContainText('core-source.csv (Local)');
  await page.getByLabel('Language').selectOption('ru');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','ru');
  await expect(page.getByRole('heading',{name:'Рабочая область',exact:true})).toBeVisible();
});

test.describe('Russian browser preference',()=>{
  test.use({locale:'ru-RU'});
  test('defaults to Russian and respects an explicit English choice',async({page})=>{
    await page.goto('/');
    await expect(page.getByRole('navigation',{name:'Модули'})).toBeVisible();
    await page.getByLabel('Язык').selectOption('en');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang','en');
    await expect(page.getByRole('navigation',{name:'Modules'})).toBeVisible();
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
 await page.getByRole('button',{name:'Add to available data',exact:true}).click();
 await page.getByRole('link',{name:'Workspace',exact:true}).click();
 const workspace = page.getByTestId('dock-workspace');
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
 await page.getByRole('button',{name:'Add to available data',exact:true}).click();
 await page.getByRole('link',{name:'Workspace',exact:true}).click();
 const workspace=page.getByTestId('dock-workspace');
 const plot=workspace.getByTestId('dock-panel-crossplot').filter({visible:true});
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
 await inspector.getByLabel('Chart to configure').selectOption({label:'Crossplot 3'});
 await inspector.getByRole('combobox',{name:'Y column',exact:true}).selectOption({label:'z'});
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
