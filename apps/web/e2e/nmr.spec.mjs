import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,openImport,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
/** Synthetic rock: 201 depths, five separate bins, and the curves that a company would make with its own cutoff. */
const bins=i=>{const center=2.6+1.2*Math.sin(i/32);return [0,1,2,3,4].map(bin=>8*Math.exp(-((bin-center)**2))+.05);};
const las=(own=bins)=>['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null','WELL. Synthetic 1 : well','~Curve','DEPT.M : Measured depth',
  'PC1.pu :','PC2.pu :','PC3.pu :','PC4.pu :','PC5.pu :','TPHI.pu : Total porosity','BVI.pu : Bound fluid','T2LM.ms : Mean T2','~A',
  ...Array.from({length:201},(_,i)=>{const values=own(i).map(value=>Number(value.toFixed(3))),sum=values.reduce((a,b)=>a+b);return [(1000+i/10).toFixed(1),...values,sum.toFixed(3),(values[0]+values[1]).toFixed(3),(10**(1+.6*Math.sin(i/32))).toFixed(2)].join(' ');})].join('\n');
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const field=(page,name)=>model(page).getByLabel(name,{exact:true});
const cells=page=>model(page).locator('.model-flow tbody td');
const outdated=page=>model(page).getByText('Outdated',{exact:true});
const median=async page=>Number((await cells(page).nth(1).textContent()).replace(',',''));
/** Pixels of a cutoff line on the depth plot. */
const painted=(scope,color)=>scope.locator('canvas').evaluateAll((all,color)=>{
  const wanted=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16));
  return all.reduce((count,canvas)=>{const data=canvas.getContext('2d')?.getImageData(0,0,canvas.width,canvas.height).data??[];for(let i=0;i<data.length;i+=4)if(data[i+3]>200&&wanted.every((value,channel)=>Math.abs(data[i+channel]-value)<6))count++;return count;},0);
},color);
const create=async(page,name)=>{
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: '+name,exact:true}).click();
  await expect(model(page).getByRole('heading',{name:new RegExp('^'+name+' \\d$')})).toBeVisible();
};
async function start(page,edges='1 4 10 30 100 1000',name='Permeability by Timur and Coates'){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await openImport(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name:'nmr.las',mimeType:'application/octet-stream',buffer:Buffer.from(las())});
  const review=page.getByTestId('las-import');
  if(edges!==null){
    await review.getByRole('button',{name:'Check and build'}).click();
    const form=page.getByRole('form',{name:'NMR spectrum'});
    await form.getByLabel(/^Separate/).check();
    if(edges)await form.getByLabel('T2 boundaries, ms').fill(edges);
    await form.getByRole('button',{name:'Build spectrum'}).click();
  }
  await review.getByRole('button',{name:'Add and open the logs'}).click();
  await create(page,name);
}

test('a spectrum gives permeability with its cutoff on the depth plot, and the project keeps it',async({page,browser},info)=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  const own=model(page);
  await expect(field(page,'Bound fluid from').locator('option:checked')).toHaveText('Spectrum: PC');
  await expect(own).toContainText('Tell whether porosity is total or effective.');
  await field(page,'Which porosity').selectOption('total');
  await expect(own).toContainText('Enter the T2 cutoff of bound fluid.');
  await field(page,'Usual values').selectOption('carbonate');
  await expect(own).toContainText('There is no generally accepted C for carbonates.');
  await expect(own).toContainText('Enter the coefficient C.');
  await field(page,'Usual values').selectOption('sandstone');
  await expect(field(page,'Coefficient C')).toHaveValue('10');
  await expect(own).toContainText('Confirm that the values fit this interval.');
  await field(page,'The values fit this interval').check();
  await expect(cells(page)).toHaveCount(12,{timeout:60000});
  await expect(own).toContainText('The cutoff of 33 ms is inside bin 4');
  await expect(cells(page).nth(3)).toHaveText('201');
  const before=await median(page);
  // The same depths with C twice as large are sixteen times less permeable.
  await field(page,'Coefficient C').fill('20');
  await expect.poll(()=>median(page),{timeout:30000}).toBeLessThan(before/15);
  expect(await median(page)).toBeGreaterThan(before/17);
  await expect(field(page,'Usual values').locator('option:checked')).toHaveText('Own value');
  await field(page,'Coefficient C').fill('10');
  await field(page,'Which porosity').selectOption('effective');
  await expect(field(page,'T2 cutoff of clay water, ms')).toHaveValue('3');
  await field(page,'The values fit this interval').check();
  await expect(own).toContainText('The cutoff of 3 ms is inside bin 1',{timeout:30000});
  await expect(outdated(page)).toHaveCount(0);
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('144 mD');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  await own.getByRole('button',{name:'Table of values',exact:true}).click();
  await expect(chart(page,'Table of values · Permeability by Timur and Coates 1')).toContainText('Bound fluid [%]');
  await object(page,'Permeability by Timur and Coates 1').click();
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  const plot=chart(page,'Depth plot · Permeability by Timur and Coates 1');
  await expect(plot).toContainText('PERM_TC');await expect(plot).toContainText('Cutoff: 33 ms');await expect(plot).toContainText('Cutoff: 3 ms');await expect(plot.getByRole('alert')).toHaveCount(0);
  for(const color of ['#b91c1c','#a16207'])await expect.poll(()=>painted(plot,color)).toBeGreaterThan(50);
  await page.screenshot({path:info.outputPath('plot.png')});
  await saveSession(page);
  const saved=await chosenFile(page);
  await object(page,'Permeability by Timur and Coates 1').click();
  const shown=await cells(page).allTextContents();
  expect(problems).toEqual([]);

  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Permeability by Timur and Coates 1').click({timeout:30000});
  expect(await cells(next).allTextContents()).toEqual(shown);
  await expect(outdated(next)).toHaveCount(0);
  await object(next,'Depth plot · Permeability by Timur and Coates 1').click();
  await expect.poll(()=>painted(chart(next,'Depth plot · Permeability by Timur and Coates 1'),'#b91c1c')).toBeGreaterThan(50);
  await other.close();
});

test('ready curves need no spectrum and no cutoff',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page,null);
  const own=model(page);
  await expect(field(page,'Bound fluid from').locator('option:checked')).toHaveText('Curves of the file');
  await expect(field(page,'NMR porosity').locator('option:checked')).toHaveText('TPHI, pu');
  await expect(field(page,'Bound fluid').locator('option:checked')).toHaveText('BVI, pu');
  await expect(field(page,'T2 cutoff of bound fluid, ms')).toHaveCount(0);
  await field(page,'Which porosity').selectOption('total');
  await expect(own).toContainText('Check that the curve of bound fluid holds clay water.');
  await field(page,'Usual values').selectOption('sandstone');
  await field(page,'The values fit this interval').check();
  await expect(cells(page)).toHaveCount(12,{timeout:60000});
  await own.getByRole('button',{name:'Depth plot',exact:true}).click();
  await expect(chart(page,'Depth plot · Permeability by Timur and Coates 1')).toContainText('PHI_NMR');
  expect(problems).toEqual([]);
});
test('a spectrum without times cannot be cut',async({page})=>{
  await start(page,'');
  await field(page,'Bound fluid from').selectOption({index:1});
  await expect(field(page,'Bound fluid from').locator('option:checked')).toHaveText('Spectrum: PC · times not known');
  await expect(model(page)).toContainText('The relaxation times of this spectrum are not known');
  await expect(model(page).getByRole('button',{name:'Depth plot'})).toBeDisabled();
});
test('SDR takes a ready mean or an open spectrum, and both models meet on one chart',async({page,browser},info)=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page,'4 10 30 100 1000','Permeability by SDR');
  const own=model(page);
  await expect(field(page,'Mean T2 from').locator('option:checked')).toHaveText('Curves of the file');
  await expect(field(page,'Mean T2').locator('option:checked')).toHaveText('T2LM, ms');
  await field(page,'Which porosity').selectOption('effective');
  await field(page,'Usual values').selectOption('sandstone');
  await field(page,'The values fit this interval').check();
  await expect(cells(page)).toHaveCount(12,{timeout:60000});
  // The spectrum holds total porosity, and its first bin has no middle until the person gives one.
  await field(page,'Mean T2 from').selectOption({index:1});
  await expect(field(page,'Which porosity')).toHaveCount(0);
  await expect(own).toContainText('Enter the lower boundary of the first bin.');
  await field(page,'Lower boundary of the first bin, ms').fill('1');
  await field(page,'The values fit this interval').check();
  await expect(outdated(page)).toHaveCount(0,{timeout:30000});
  await expect(own).toContainText('Use it only where pores hold water.');
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('= 16 mD');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  await own.getByRole('button',{name:'Depth plot',exact:true}).click();
  await expect(chart(page,'Depth plot · Permeability by SDR 1')).toContainText('PERM_SDR');
  await expect.poll(()=>painted(chart(page,'Depth plot · Permeability by SDR 1'),'#e11d48')).toBeGreaterThan(50);
  await create(page,'Permeability by Timur and Coates');
  await object(page,'Permeability by SDR 1').click();
  const against=name=>model(page).getByRole('button',{name:'Compare with: '+name,exact:true});
  await expect(against('Permeability by Timur and Coates 2')).toBeDisabled();
  await object(page,'Permeability by Timur and Coates 2').click();
  await expect(field(page,'T2 cutoff of bound fluid, ms')).toBeVisible();
  await field(page,'Which porosity').selectOption('total');
  await field(page,'Usual values').selectOption('sandstone');
  await field(page,'The values fit this interval').check();
  await expect(cells(page)).toHaveCount(12,{timeout:30000});
  await against('Permeability by SDR 1').click();
  const title='Compare with: Permeability by SDR 1 · Permeability by Timur and Coates 2',plot=chart(page,title);
  await expect(plot).toContainText('201 rows');await expect(plot.getByRole('alert')).toHaveCount(0);
  await expect(plot.getByLabel('Log₁₀ X',{exact:true})).toBeChecked();
  await page.screenshot({path:info.outputPath('compare.png')});
  await saveSession(page);
  const saved=await chosenFile(page);
  expect(problems).toEqual([]);

  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,title).click({timeout:30000});
  await expect(chart(next,title)).toContainText('201 rows');
  await object(next,'Permeability by SDR 1').click();
  await expect(cells(next)).toHaveCount(12);await expect(outdated(next)).toHaveCount(0);
  await other.close();
});

test('the coefficient is fitted to core at matched depths, applied and returned',async({page,browser},info)=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page,null);
  await field(page,'Which porosity').selectOption('total');
  await field(page,'Usual values').selectOption('sandstone');
  await field(page,'The values fit this interval').check();
  await expect(cells(page)).toHaveCount(12,{timeout:60000});
  const own=model(page),before=await median(page),fit=own.getByTestId('core-fit'),button=name=>own.getByRole('button',{name,exact:true});
  await expect(button('Permeability and core')).toBeDisabled();
  await expect(own).toContainText('There is no table of core with depth and permeability in declared units.');
  // Core of rock whose C is 20, five metres higher than in the log.
  const plugs=Array.from({length:14},(_,index)=>{const i=52+index*10,values=bins(i).map(value=>Number(value.toFixed(3))),sum=values.reduce((a,b)=>a+b),held=values[0]+values[1];return `P${index};${995+i/10};${((sum/20)**4*((sum-held)/held)**2).toPrecision(5)}`;});
  await openImport(page);
  const source=page.locator('#local-import');
  await source.getByLabel('Local data file').setInputFiles({name:'core.csv',mimeType:'text/csv',buffer:Buffer.from(['Plug;depth;k',...plugs,'P99;900;5','P98;1001;0'].join('\n'))});
  for(const [column,quantity,unit] of [['depth','depth_m','m'],['k','absolute_permeability_m2','mD']]){
    await source.getByLabel(column+' quantity',{exact:true}).selectOption(quantity);await source.getByLabel(column+' source unit',{exact:true}).selectOption(unit);
  }
  await source.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  await expect(object(page,'core.csv')).toBeVisible();
  const open=()=>object(page,'Permeability by Timur and Coates 1').click();
  await open();
  await button('Choose core').click();
  await own.getByLabel('Well column').selectOption('');
  await own.getByRole('button',{name:'Confirm and show core'}).click();
  await expect(fit).toContainText('hardly related',{timeout:30000});
  await expect(fit).toContainText('outside the interval — 1');await expect(fit).toContainText('permeability is zero or less — 1');
  await expect(field(page,'Averaging window, m')).toHaveValue('0.5');
  // The core moves down on the tracks, and the fit follows.
  const tracks=sessionDock(page).getByTestId('dock-panel-tracks').filter({visible:true});
  await object(page,'Depth tracks 1').click();
  await tracks.getByRole('button',{name:'Show core'}).click();
  const form=tracks.getByRole('form',{name:'Core of this well'});
  await form.getByLabel('Well column').selectOption('');
  await form.getByRole('button',{name:'Confirm and show core'}).click();
  await tracks.getByRole('button',{name:'Depth match',exact:true}).click();
  await tracks.getByRole('button',{name:/^Core: /}).click();
  await tracks.getByText(/^Core intervals: /).click();
  for(const number of [1,2]){await tracks.getByLabel('Shift, m: '+number,{exact:true}).fill('5');await tracks.getByLabel('Shift, m: '+number,{exact:true}).press('Enter');}
  await open();
  await expect(fit).not.toContainText('hardly related',{timeout:30000});
  await expect(own).toContainText('The fit to core uses it.');
  await expect(button('Apply C = 20')).toBeEnabled();
  expect(await median(page)).toBe(before);
  await button('Apply C = 20').click();
  await expect(field(page,'Coefficient C')).toHaveValue('20');
  await expect(own).toContainText('C is fitted to core: core.csv, samples: 14.');
  await expect.poll(()=>median(page),{timeout:30000}).toBeLessThan(before/15);
  await expect(button('Apply C = 20')).toBeDisabled();
  await fit.scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath('fit.png')});
  await button('Return C = 10').click();
  await expect.poll(()=>median(page),{timeout:30000}).toBe(before);
  await expect(own).not.toContainText('C is fitted to core');
  await button('Apply C = 20').click();
  await expect(outdated(page)).toHaveCount(0,{timeout:30000});
  await button('Permeability and core').click();
  const title='Permeability and core · Permeability by Timur and Coates 1',plot=chart(page,title);
  await expect(plot).toContainText('14 rows');await expect(plot.getByRole('alert')).toHaveCount(0);
  await expect(plot.getByLabel('Log₁₀ X',{exact:true})).toBeChecked();await expect(plot.getByLabel('Log₁₀ Y',{exact:true})).toBeChecked();
  await page.screenshot({path:info.outputPath('core.png')});
  await open();
  const shown=await fit.textContent();
  await saveSession(page);
  const saved=await chosenFile(page);
  expect(problems).toEqual([]);

  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,title).click({timeout:30000});
  await expect(chart(next,title)).toContainText('14 rows');
  await object(next,'Permeability by Timur and Coates 1').click();
  await expect(outdated(next)).toHaveCount(0);
  expect(await model(next).getByTestId('core-fit').textContent()).toBe(shown);
  await expect(model(next).getByRole('button',{name:'Return C = 10',exact:true})).toBeVisible();
  await other.close();
});
