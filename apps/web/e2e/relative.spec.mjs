import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,openImport,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
const {cases:[{input:{rows}},,,{input:{rows:curved}}]}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/relative_permeability_cases.json',import.meta.url),'utf8'));
const csvOf=rows=>'sample;branch;sw;krw;kro\n'+rows.sample.map((sample,i)=>[sample,rows.branch[i],Number((rows.saturation[i]*100).toFixed(6)),rows.kr1[i],rows.kr2[i]].join(';')).join('\n');
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const outdated=scope=>scope.getByText('Outdated',{exact:true});
const curves=page=>model(page).locator('.model-relative tbody tr');
const field=(page,name)=>model(page).getByLabel(name,{exact:true});
const canvas=scope=>scope.getByRole('img').locator('canvas').first();
/** Pixels of a line's color. */
const painted=(scope,color)=>canvas(scope).evaluate((canvas,color)=>{
  const wanted=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16)),data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let count=0;
  for(let i=0;i<data.length;i+=4)if(data[i+3]>200&&wanted.every((value,channel)=>Math.abs(data[i+channel]-value)<3))count++;
  return count;
},color);
async function load(page,rows){
  await page.goto('/import');
  await replaceDialog(page);
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name:'kr.csv',mimeType:'text/csv',buffer:Buffer.from(csvOf(rows))});
  // The headers name the quantities, and the unit is always chosen by the user.
  for(const [header,quantity,unit] of [['sw','water_saturation_fraction','%'],['krw','relative_permeability_fraction','fraction'],['kro','relative_permeability_fraction','fraction']]){
    if(header!=='sw')await expect(importer.getByLabel(header+' quantity',{exact:true})).toHaveValue(quantity);
    await importer.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await importer.getByLabel(header+' source unit',{exact:true}).selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
}
async function create(page,equation='Corey'){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Relative permeability by '+equation,exact:true}).click();
  await expect(model(page).getByRole('heading',{name:`Relative permeability by ${equation} 1`,exact:true})).toBeVisible();
}

test('core is fitted by Corey, and the charts come back with the project',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await load(page,rows);
  await expect(object(page,'kr.csv')).toBeVisible();
  await create(page);
  const own=model(page);
  await expect(own).toContainText('Choose the pair of phases.');
  await expect(own).toContainText('Capillary end effects make measured relative permeability too low.');
  await field(page,'Pair of phases').selectOption('water-oil');
  await expect(own.getByRole('combobox',{name:'kr: water',exact:true}).locator('option:checked')).toHaveText('krw, fraction');
  await field(page,'Saturation in the data').selectOption('1');
  await field(page,'Values are divided by').selectOption('absolute');
  await expect(own).toContainText('Choose where each end point comes from.');
  await own.getByRole('button',{name:'Take all from the last points'}).click();
  await expect(own.getByRole('button',{name:'Relative permeability',exact:true})).toBeDisabled();
  await field(page,'The phases and the end points fit my data').check();
  await expect(curves(page)).toHaveCount(8,{timeout:60000});
  await expect(curves(page).first()).toContainText('A · drainage');
  await expect(curves(page).first().locator('td').nth(1)).toHaveText('3.01');
  await expect(curves(page).first().locator('td').last()).toHaveText('3.26 / 2.74');
  await expect(own).toContainText('Zero values: 8.');
  // A typed end point takes the consent back.
  await field(page,'Residual saturation: water, %').selectOption('typed');
  await own.getByLabel('Residual saturation: water, %: typed value',{exact:true}).fill('10');
  await field(page,'The phases and the end points fit my data').check();
  await expect(own.getByText('Nothing was measured at the residual saturation of the other phase.').first()).toBeVisible({timeout:30000});
  await expect(curves(page)).toHaveCount(4);
  await own.getByRole('button',{name:'Take all from the last points'}).click();
  await expect(outdated(own)).toBeVisible();
  await field(page,'The phases and the end points fit my data').check();
  await expect(curves(page)).toHaveCount(8,{timeout:30000});
  await field(page,'Samples on new charts').selectOption('A');
  const names=['Relative permeability','Relative permeability, logarithmic','Calculated and measured kr','Table of parameters','Table of curves'].map(title=>[title,title+' · A · Relative permeability by Corey 1']);
  for(const [title,name] of names){
    await object(page,'Relative permeability by Corey 1').click();
    await model(page).getByRole('button',{name:title,exact:true}).click();
    await expect(chart(page,name)).toBeVisible();
    await expect(chart(page,name).getByRole('alert')).toHaveCount(0);
  }
  await object(page,names[3][1]).click();
  await expect(chart(page,names[3][1])).toContainText('3.00966');
  await object(page,names[0][1]).click();
  const plot=chart(page,names[0][1]);
  await expect(plot).toContainText('28 rows');
  for(const color of ['#1f6fb2','#15803d'])await expect.poll(()=>painted(plot,color)).toBeGreaterThan(100);
  await object(page,names[1][1]).click();
  await expect(chart(page,names[1][1]).getByLabel('Log₁₀ Y',{exact:true})).toBeChecked();
  await expect.poll(()=>painted(chart(page,names[1][1]),'#15803d')).toBeGreaterThan(100);
  await saveSession(page);
  const saved=await chosenFile(page);
  // Results are read from the file, so the other computer needs no Python to show them.
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Relative permeability by Corey 1').click({timeout:30000});
  await expect(curves(next)).toHaveCount(8);
  await expect(outdated(model(next))).toHaveCount(0);
  await object(next,names[0][1]).click();
  await expect.poll(()=>painted(chart(next,names[0][1]),'#1f6fb2')).toBeGreaterThan(100);
  await other.close();
  expect(problems).toEqual([]);
});

test('curves are made from typed parameters without any data',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await create(page);
  const own=model(page);
  await expect(own.getByRole('radio',{name:'Parameters without measurements'})).toBeChecked();
  await field(page,'Pair of phases').selectOption('water-gas');
  for(const [name,value] of [['Residual saturation: water, %','20'],['Residual saturation: gas, %','20'],['End of the curve: water','0,5'],['End of the curve: gas','1'],['Exponent n: water','2'],['Exponent n: gas','3']])await field(page,name).fill(value);
  await expect(own.getByRole('button',{name:'Relative permeability',exact:true})).toBeEnabled({timeout:60000});
  await own.getByRole('button',{name:'Relative permeability',exact:true}).click();
  const plot=chart(page,'Relative permeability · Relative permeability by Corey 1');
  for(const color of ['#1f6fb2','#c2410c'])await expect.poll(()=>painted(plot,color)).toBeGreaterThan(100);
  await model(page).getByRole('button',{name:'Help: Exponent n: water'}).click();
  await expect(page.getByRole('note')).toContainText('Usually from 1 to 6.');
  await page.keyboard.press('Escape');
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('0.5 · 0.5² = 0.125');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  await saveSession(page);
  const saved=await chosenFile(page);
  const other=await browser.newContext(),next=await other.newPage();
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Relative permeability by Corey 1').click({timeout:30000});
  await expect(field(next,'Exponent n: gas')).toHaveValue('3');
  await other.close();
  expect(problems).toEqual([]);
});

test('LET is fitted next to Corey and says where Corey is enough',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await load(page,curved);
  await expect(object(page,'kr.csv')).toBeVisible();
  await create(page,'LET');
  const own=model(page),rivals=scope=>scope.locator('.model-rivals tbody tr');
  await field(page,'Pair of phases').selectOption('water-oil');
  await field(page,'Saturation in the data').selectOption('1');
  await field(page,'Values are divided by').selectOption('absolute');
  await own.getByRole('button',{name:'Take all from the last points'}).click();
  await field(page,'The phases and the end points fit my data').check();
  await expect(curves(page)).toHaveCount(4,{timeout:60000});
  await expect(own.getByTestId('let-check')).toHaveText('LET describes the points better than Corey in 2 of 4 curves. For the others Corey is enough.');
  expect(await rivals(own).evaluateAll(rows=>rows.map(row=>row.lastChild.textContent))).toEqual(['LET','LET','Corey is enough','Corey is enough']);
  await field(page,'Samples on new charts').selectOption('S');
  await own.getByRole('button',{name:'LET and Corey',exact:true}).click();
  const name='LET and Corey · S · Relative permeability by LET 1',plot=chart(page,name);
  await expect(plot).toContainText('16 rows');
  await expect(plot.getByLabel('Log₁₀ Y',{exact:true})).toBeChecked();
  for(const color of ['#1f6fb2','#15803d','#8b5cf6','#b45309'])await expect.poll(()=>painted(plot,color)).toBeGreaterThan(60);
  await object(page,'Relative permeability by LET 1').click();
  await model(page).getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('the fraction is 0.25 / (0.25 + 0.25) = 0.5');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  await saveSession(page);
  const saved=await chosenFile(page);
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Relative permeability by LET 1').click({timeout:30000});
  await expect(rivals(model(next))).toHaveCount(4);
  await expect(outdated(model(next))).toHaveCount(0);
  await object(next,name).click();
  await expect.poll(()=>painted(chart(next,name),'#8b5cf6')).toBeGreaterThan(60);
  await other.close();
  // The same page takes six numbers instead of measurements.
  await own.getByRole('radio',{name:'Parameters without measurements'}).check();
  await expect(own).toContainText('Enter both residual saturations');
  await expect(field(page,'T: oil')).toBeVisible();
  expect(problems).toEqual([]);
});

test('one curve is fitted to all samples and checked without each of them',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await load(page,rows);
  await expect(object(page,'kr.csv')).toBeVisible();
  await create(page);
  const own=model(page),common=scope=>scope.locator('.model-common tbody tr'),held=scope=>scope.locator('.model-held tbody tr');
  await field(page,'Pair of phases').selectOption('water-oil');
  await field(page,'Saturation in the data').selectOption('1');
  await field(page,'Values are divided by').selectOption('absolute');
  await own.getByRole('button',{name:'Take all from the last points'}).click();
  await field(page,'The phases and the end points fit my data').check();
  await expect(curves(page)).toHaveCount(8,{timeout:60000});
  await expect(common(own)).toHaveCount(0);
  await expect(own.getByRole('button',{name:'Common curve of the samples',exact:true})).toHaveCount(0);
  await field(page,'Fit one curve to all samples').check();
  await expect(common(own)).toHaveCount(4,{timeout:30000});
  await expect(held(own)).toHaveCount(2);
  // Own curves are the closest, and a sample that the fit has not seen is the farthest.
  for(const row of await common(own).all()){
    const [alone,together,without]=(await row.locator('td').allTextContents()).slice(-3).map(text=>Number(text.slice(1)));
    expect(alone).toBeLessThanOrEqual(together);
    expect(together).toBeLessThanOrEqual(without);
  }
  const names=['Common curve of the samples','Prediction without the sample'].map(title=>[title,title+' · Relative permeability by Corey 1']);
  for(const [title,name] of names){
    await object(page,'Relative permeability by Corey 1').click();
    await model(page).getByRole('button',{name:title,exact:true}).click();
    await expect(chart(page,name)).toContainText('40 rows');
    await expect(chart(page,name).getByRole('alert')).toHaveCount(0);
  }
  await expect.poll(()=>painted(chart(page,names[1][1]),'#6b7280')).toBeGreaterThan(60);
  await object(page,names[0][1]).click();
  for(const color of ['#1f6fb2','#15803d'])await expect.poll(()=>painted(chart(page,names[0][1]),color)).toBeGreaterThan(100);
  await saveSession(page);
  const saved=await chosenFile(page);
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Relative permeability by Corey 1').click({timeout:30000});
  await expect(common(model(next))).toHaveCount(4);
  await expect(outdated(model(next))).toHaveCount(0);
  await object(next,names[0][1]).click();
  await expect.poll(()=>painted(chart(next,names[0][1]),'#1f6fb2')).toBeGreaterThan(100);
  await other.close();
  expect(problems).toEqual([]);
});
