import {expect,test} from '@playwright/test';
import {exploreDataset, sessionDock, openSettings} from './studio.mjs';

/** Opens one local table in the workspace with its chart settings visible. Porosity and permeability are declared. */
async function openChart(page,name,text,y='k',unit='mD'){
  await page.goto('/import');
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(text)});
  // The earlier file stays on the page until the new one is read.
  await expect(importer.locator('.import-file')).toContainText(name);
  const preview=importer.getByTestId('active-import-preview');
  for(const [header,quantity,source] of [['phi','porosity_fraction','%'],[y,'absolute_permeability_m2',unit]]){
    await preview.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await preview.getByLabel(header+' source unit',{exact:true}).selectOption(source);
  }
  await importer.getByRole('button',{name:'Add table only',exact:true}).click();
  await exploreDataset(page,name);
  const dock=sessionDock(page);
  await openSettings(page);
  return dock;
}
const logY=dock=>dock.getByRole('group',{name:'Chart axes'}).getByRole('checkbox',{name:/Log₁₀ Y/});

test('workspace chart: manual scales, marginal toggles and page wheel scrolling',async({page})=>{
 const explorer=await openChart(page,'scales.csv','phi;k\n10;1\n20;10\n30;100');
 await expect(explorer.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
 const graph=explorer.getByRole('img',{name:'Crossplot of phi [%] and k [mD]'});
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
 await expect(logY(explorer)).toBeChecked();
 await expect(scale.getByLabel('Y min',{exact:true})).toHaveValue('0.1');
 await scale.getByLabel('Y min',{exact:true}).fill('0');
 await scale.getByRole('button',{name:'Apply Y',exact:true}).click();
 await expect(scale.getByRole('alert')).toContainText('positive');
 await scale.getByRole('button',{name:'Auto both'}).click();
 await expect(scale.getByRole('alert')).toHaveCount(0);
 await graph.scrollIntoViewIfNeeded();
 const box=await graph.boundingBox();if(!box)throw new Error('No plot bounding box');
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
 // The panel scrolls before the page does. The chart itself must not consume the wheel.
 const scrolled=()=>graph.evaluate(node=>{let total=window.scrollY;for(let item=node;item;item=item.parentElement)if(item!==document.documentElement)total+=item.scrollTop;return total;});
 const before=await scrolled();
 await page.mouse.wheel(0,300);
 await expect.poll(scrolled).toBeGreaterThan(before);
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

test('workspace chart: tiny SI permeability does not collapse on log Y; histograms can be hidden together',async({page})=>{
 await page.addInitScript(()=>{
  const original=CanvasRenderingContext2D.prototype.fillText;
  window.powerTicks=new Set();
  CanvasRenderingContext2D.prototype.fillText=function(label,...args){
   if(/^10⁻[⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(label))window.powerTicks.add(label);
   return original.call(this,label,...args);
  };
 });
 const explorer=await openChart(page,'tiny-permeability.csv','phi;k_m2\n4;1e-21\n10;1e-18\n20;1e-14','k_m2','m²');
 await expect(logY(explorer)).toBeChecked();
 await explorer.getByLabel('Marker size', {exact:true}).fill('15');
 await explorer.getByLabel('Marker opacity').fill('100');
 const graph=explorer.getByRole('img',{name:'Crossplot of phi [%] and k_m2 [m²]'});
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
 for(const axis of ['X','Y'])await explorer.getByLabel(axis+' histogram').uncheck();
 await expect.poll(spread).toBeGreaterThan(.35);
 for(const axis of ['X','Y'])await explorer.getByLabel(axis+' histogram').check();
 await expect.poll(spread).toBeGreaterThan(.25);
});

test('workspace chart: edits and resets styles independently by series', async ({page}) => {
  const explorer = await openChart(page, 'grouped.csv', 'phi;k;facies\n1;10;A\n2;20;B');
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
  const hasCustomColor = () => explorer.getByRole('img', {name:'Crossplot of phi [%] and k [mD]'}).evaluate(host => {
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

test('workspace chart: a separate window shares settings and selection, and nothing leaves the device',async({page,baseURL})=>{
  const outbound=[];
  // Watching instead of intercepting: interception keeps a separate window from loading its styles.
  page.context().on('request',request=>{
    const url=new URL(request.url());
    if(url.protocol.startsWith('http')&&url.origin!==new URL(baseURL).origin)outbound.push(url.origin);
  });
  const dock=await openChart(page,'private-test.csv','well;phi;k\nWell-X;25;100\nWell-X;30;50\nWell-Y;;10');
  const chart=dock.getByTestId('dock-panel-crossplot');
  await expect(chart.getByText('2 valid pairs; 1 excluded; 2 plotted.')).toBeVisible();
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Histogram',exact:true}).click();
  const histogram=dock.getByTestId('dock-panel-histogram'),scope=histogram.getByTestId('histogram-scope');
  await histogram.getByLabel('Follow selection').check();
  await expect(scope).toHaveText('All rows of this panel: 3');
  await dock.locator('.dv-tab').filter({hasText:'Crossplot 1'}).click();
  const pending=page.waitForEvent('popup');
  await dock.getByRole('button',{name:/Open in separate window/}).click();
  const popup=await pending;
  await expect(popup.getByRole('img',{name:'Crossplot of phi [%] and k [mD]'}).locator('canvas').first()).toBeVisible();
  await popup.getByRole('button',{name:'Select all plotted rows'}).click();
  await popup.close();
  await expect(chart.getByRole('img',{name:'Crossplot of phi [%] and k [mD]'}).locator('canvas').first()).toBeVisible();
  await dock.locator('.dv-tab').filter({hasText:'Histogram 1'}).click();
  await expect(scope).toHaveText('Selected rows: 2');
  // Statistics follow the same rows as the bars.
  await expect(histogram.getByRole('img',{name:/Histogram of/}).locator('canvas').first()).toBeVisible();
  expect(outbound).toEqual([]);
});
