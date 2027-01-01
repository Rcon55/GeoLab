import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,openImport,panel,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
const {cases:[{input:{rows}}]}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/core_permeability_cases.json',import.meta.url),'utf8'));
const MD=9.869233e-16,cell=(value,factor=1)=>value===null?'':String(Number((value*factor).toPrecision(8)));
const csv='sample;well;condition;phi;k\n'+rows.sample.map((sample,i)=>[sample??'',rows.well[i],rows.condition[i],cell(rows.porosity[i],100),cell(rows.permeability[i],1/MD)].join(';')).join('\n');
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const outdated=scope=>scope.getByText('Outdated',{exact:true});
const classes=page=>model(page).locator('.model-classes tbody tr');
const counts=page=>classes(page).evaluateAll(items=>items.slice(0,-2).map(item=>item.children[2].textContent));
const canvas=scope=>scope.getByRole('img').locator('canvas').first();
/** Pixels of a line's color. */
const painted=(scope,color)=>canvas(scope).evaluate((canvas,color)=>{
  const wanted=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16)),data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let count=0;
  for(let i=0;i<data.length;i+=4)if(data[i+3]>200&&wanted.every((value,channel)=>Math.abs(data[i+channel]-value)<3))count++;
  return count;
},color);
async function start(page,text=csv,more=[]){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name:'core.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
  for(const [header,quantity,unit] of [['phi','porosity_fraction','%'],['k','absolute_permeability_m2','mD'],...more]){
    await importer.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await importer.getByLabel(header+' source unit',{exact:true}).selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  await expect(object(page,'core.csv')).toBeVisible();
}
async function create(page){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Permeability by FZI',exact:true}).click();
  await expect(model(page).getByRole('heading',{name:'Permeability by FZI 1',exact:true})).toBeVisible();
}
const field=(page,name)=>model(page).getByLabel(name,{exact:true});
async function calculate(page,limits){
  await field(page,'Use the condition').selectOption('800 psi');
  await field(page,'Limits of FZI, µm').fill(limits);
  await field(page,'The limits fit my rock').check();
  await expect(classes(page)).toHaveCount(limits.split(';').length+3,{timeout:60000});
}

test('core is divided by rock types or by own limits, and the page explains the scatter',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  await create(page);
  const own=model(page);
  await expect(own.getByRole('combobox',{name:'Permeability',exact:true}).locator('option:checked')).toHaveText('k, mD');
  await expect(own).toContainText('Choose one test condition.');
  await expect(own.getByRole('button',{name:'Take from rock types'})).toBeDisabled();
  await expect(own.getByRole('button',{name:'RQI and φz'})).toBeDisabled();
  await field(page,'Use the condition').selectOption('800 psi');
  await expect(own).toContainText('Enter the limits of the classes');
  await own.getByRole('button',{name:'Take from rock types'}).click();
  await expect(field(page,'Limits of FZI, µm')).toHaveValue('0.35; 0.577; 0.951; 1.57; 2.59; 4.26',{timeout:60000});
  await expect(own).toContainText('(DRT) from 8 to 14');
  // The preset only fills the field.
  await expect(own).toContainText('Confirm the limits.');
  await field(page,'The limits fit my rock').check();
  await expect(classes(page)).toHaveCount(9,{timeout:30000});
  await field(page,'Limits of FZI, µm').fill('0,6; 2');
  await expect(own).not.toContainText('(DRT) from 8 to 14');
  await expect(outdated(own)).toBeVisible();
  await expect(classes(page)).toHaveCount(9);
  await field(page,'The limits fit my rock').check();
  await expect(classes(page)).toHaveCount(5,{timeout:30000});
  await expect(outdated(own)).toHaveCount(0);
  expect(await counts(page)).toEqual(['8','8','9']);
  await expect(classes(page).nth(3)).toContainText('×1.45');
  await expect(classes(page).nth(4)).toContainText('×6.41');
  await expect(own.getByTestId('model-used')).toHaveText('Samples used: 25');
  await expect(own.locator('.model-excluded')).toContainText('2, different values of one sample');
  await expect(own).toContainText('not the error for rock whose class is unknown');
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('FZI = 2.81 µm');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  expect(problems).toEqual([]);
});

test('charts of the classes share the selection, and the model comes back with the project',async({page,browser})=>{
  await start(page);
  await create(page);
  await calculate(page,'0.6; 2');
  await model(page).getByRole('button',{name:'Permeability and porosity',exact:true}).click();
  const plot=chart(page,'Permeability and porosity · Permeability by FZI 1');
  await expect(plot).toContainText('25 rows');
  await expect(plot.getByLabel('Log₁₀ Y',{exact:true})).toBeChecked();
  for(const color of ['#1f6fb2','#c2410c','#15803d','#6b7280'])await expect.poll(()=>painted(plot,color)).toBeGreaterThan(20);
  await plot.getByRole('button',{name:'Select area'}).click();
  await canvas(plot).scrollIntoViewIfNeeded();
  const box=await canvas(plot).boundingBox();
  await page.mouse.move(box.x+90,box.y+85);await page.mouse.down();await page.mouse.move(box.x+box.width-45,box.y+box.height-75,{steps:8});await page.mouse.up();
  await expect(plot.getByTestId('linked-plot-count')).not.toHaveText(/^0 /);
  for(const title of ['RQI and φz','FZI histogram','Line of the class and measured','Table of values']){
    await object(page,'Permeability by FZI 1').click();
    await model(page).getByRole('button',{name:title,exact:true}).click();
    await expect(chart(page,title+' · Permeability by FZI 1')).toBeVisible();
    await expect(chart(page,title+' · Permeability by FZI 1').getByRole('alert')).toHaveCount(0);
  }
  await expect(chart(page,'Table of values · Permeability by FZI 1')).toContainText('Class 3');
  await saveSession(page);
  const saved=await chosenFile(page);

  // Results are read from the file, so the other computer needs no Python to show them.
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Permeability by FZI 1').click({timeout:30000});
  expect(await counts(next)).toEqual(['8','8','9']);
  await expect(outdated(model(next))).toHaveCount(0);
  await expect(field(next,'Limits of FZI, µm')).toHaveValue('0.6; 2');
  await object(next,'Permeability and porosity · Permeability by FZI 1').click();
  await expect.poll(()=>painted(chart(next,'Permeability and porosity · Permeability by FZI 1'),'#15803d')).toBeGreaterThan(20);
  await other.close();
});

test('classes become subsets that stay, and making them can be undone',async({page})=>{
  await start(page);
  await create(page);
  await calculate(page,'0.6; 2');
  const own=model(page),subset=name=>panel(page).getByRole('treeitem',{name,exact:true}),names=['FZI 1: <0.6 µm','FZI 2: 0.6–2 µm','FZI 3: ≥2 µm'];
  await own.getByRole('button',{name:'Make subsets by classes'}).click();
  for(const name of names)await expect(subset(name)).toBeVisible();
  await expect(own).toContainText('The subsets match the classes.');
  await own.getByRole('button',{name:'Undo',exact:true}).click();
  for(const name of names)await expect(subset(name)).toHaveCount(0);
  await own.getByRole('button',{name:'Make subsets by classes'}).click();
  await expect(subset(names[2])).toBeVisible();
  // Another limit leaves the subsets as they are and says so.
  await field(page,'Limits of FZI, µm').fill('2');
  await field(page,'The limits fit my rock').check();
  await expect(classes(page)).toHaveCount(4,{timeout:30000});
  await expect(own).toContainText('no longer match the classes');
  for(const name of names)await expect(subset(name)).toBeVisible();
  await own.getByRole('button',{name:'Make the subsets again'}).click();
  await expect(subset('FZI 1: <2 µm')).toBeVisible();await expect(subset('FZI 2: ≥2 µm')).toBeVisible();
  await expect(subset(names[2])).toHaveCount(0);
  await own.getByRole('button',{name:'Undo',exact:true}).click();
  for(const name of names)await expect(subset(name)).toBeVisible();
  await expect(own).toContainText('no longer match the classes');
});

test('R35 waits for the kind of permeability, warns about it and stays beside FZI',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Permeability by R35',exact:true}).click();
  const own=model(page);
  await expect(own.getByRole('heading',{name:'Permeability by R35 1',exact:true})).toBeVisible();
  await expect(own.getByRole('button',{name:'RQI and φz'})).toHaveCount(0);
  await field(page,'Use the condition').selectOption('800 psi');
  await expect(own).toContainText('Choose the kind of permeability.');
  await field(page,'Kind of permeability').selectOption('klinkenberg');
  await expect(own).toContainText('The coefficients of Winland were found for permeability to air');
  await field(page,'Kind of permeability').selectOption('air');
  await expect(own).not.toContainText('The coefficients of Winland were found');
  await own.getByRole('button',{name:'Take usual pore throat sizes'}).click();
  await expect(field(page,'Limits of R35, µm')).toHaveValue('0.1; 0.5; 2; 10');
  await field(page,'The limits fit my rock').check();
  await expect(classes(page)).toHaveCount(7,{timeout:60000});
  expect((await counts(page)).map(text=>parseInt(text)).reduce((sum,count)=>sum+count)).toBe(25);
  for(const title of ['Permeability and porosity','R35 histogram','Line of the class and measured']){
    await object(page,'Permeability by R35 1').click();
    await model(page).getByRole('button',{name:title,exact:true}).click();
    await expect(chart(page,title+' · Permeability by R35 1').getByRole('img').locator('canvas').first()).toBeVisible();
    await expect(chart(page,title+' · Permeability by R35 1').getByRole('alert')).toHaveCount(0);
  }
  await object(page,'Permeability by R35 1').click();
  await model(page).getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('R35 = 6.08 µm');
  expect(problems).toEqual([]);
});

/** 201 depths, porosity from 5 to 35%. Core of two rocks stands on the same depths. */
const pores=i=>.2+.15*Math.sin(i/32),las=['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null','WELL. Synthetic 1 : well','~Curve','DEPT.M : Measured depth','RHOB.G/CC : Bulk density','PHIT.V/V : Total porosity','~A',
  ...Array.from({length:201},(_,i)=>[(1000+i/10).toFixed(1),(2.65-1.65*pores(i)).toFixed(4),pores(i).toFixed(4)].join(' '))].join('\n');
const rock=(fzi,phi)=>.0314**-2*fzi**2*phi**3/(1-phi)**2;
const plugs='sample;depth;phi;k\n'+Array.from({length:10},(_,i)=>{const at=5+i*19,phi=Math.min(.3,Math.max(.1,pores(at)));return [`P${i}`,(1000+at/10).toFixed(1),(phi*100).toFixed(2),rock(i%2?3:.5,phi).toPrecision(5)].join(';');}).join('\n');
test('porosity of a log and a class of core give permeability, which follows the porosity model',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page,plugs,[['depth','depth_m','m']]);
  await create(page);
  await field(page,'Limits of FZI, µm').fill('1.2');await field(page,'The limits fit my rock').check();
  await expect(classes(page)).toHaveCount(4,{timeout:60000});
  await expect(model(page).getByRole('button',{name:'Calculate along the log'})).toBeDisabled();
  await openImport(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name:'well.las',mimeType:'application/octet-stream',buffer:Buffer.from(las)});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Density porosity',exact:true}).click();
  await field(page,'Rock').selectOption('sandstone');await field(page,'Fluid').selectOption('fresh');await field(page,'Shale volume from').selectOption('none');await field(page,'The values fit this interval').check();
  await expect(model(page).locator('.model-porosity tbody td').first()).toBeVisible({timeout:60000});
  await object(page,'Permeability by FZI 1').click();
  await model(page).getByRole('button',{name:'Calculate along the log'}).click();
  const own=model(page).filter({hasText:'Rock class from core'}),pick=name=>own.getByLabel(name,{exact:true}),cells=own.locator('.model-flow tbody td');
  await expect(own.getByRole('heading',{name:'Permeability along the log 1',exact:true})).toBeVisible();
  await expect(pick('Permeability model for core').locator('option:checked')).toHaveText('Permeability by FZI 1');
  await expect(pick('Porosity from').locator('option:checked')).toHaveText('Model: Density porosity 1');
  await expect(own).toContainText('Choose the class of the rock.');
  await pick('Class of the rock').selectOption({label:'FZI 2: ≥1.2 µm, samples: 5'});
  await expect(own).toContainText('Confirm that the interval is rock of this class.');
  await pick('The interval is rock of this class').check();
  await expect(cells).toHaveCount(4,{timeout:60000});
  await expect(cells.nth(3)).toHaveText('201');
  // FZI of 3 µm at the median porosity of the log.
  const median=Number((await cells.nth(1).textContent()).replace(',',''));
  expect(median).toBeGreaterThan(90);expect(median).toBeLessThan(160);
  await expect(own.locator('.model-beyond')).toContainText('Porosity is outside the samples of the class');
  await own.getByRole('button',{name:'Choose core',exact:true}).click();
  await own.getByLabel('Well column').selectOption('');
  await own.getByRole('button',{name:'Confirm and show core'}).click();
  await own.getByRole('button',{name:'Depth plot',exact:true}).click();
  const plot=chart(page,'Depth plot · Permeability along the log 1');
  await expect(plot).toBeVisible();await expect(plot).toContainText('PERM_OUT');
  await expect(plot.getByRole('alert')).toHaveCount(0);

  // Another matrix density changes porosity, and the curve follows while its page is closed.
  await object(page,'Density porosity 1').click();
  await field(page,'Matrix density, g/cm³').fill('2.71');await field(page,'The values fit this interval').check();
  await object(page,'Permeability along the log 1').click();
  await expect.poll(async()=>Number((await cells.nth(1).textContent()).replace(',','')),{timeout:60000}).toBeGreaterThan(median*1.2);
  await expect(outdated(own)).toHaveCount(0);
  await saveSession(page);
  const saved=await chosenFile(page),shown=await cells.allTextContents();
  // A moved limit is another rock: nothing is calculated until the class is chosen again.
  await object(page,'Permeability by FZI 1').click();
  await field(page,'Limits of FZI, µm').fill('1');await field(page,'The limits fit my rock').check();
  await object(page,'Permeability along the log 1').click();
  await expect(own).toContainText('The core model has no such class any more.',{timeout:30000});
  await expect(outdated(own)).toBeVisible();
  expect(problems).toEqual([]);

  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Permeability along the log 1').click({timeout:30000});
  expect(await model(next).locator('.model-flow tbody td').allTextContents()).toEqual(shown);
  await expect(outdated(model(next))).toHaveCount(0);
  await object(next,'Depth plot · Permeability along the log 1').click();
  await expect(chart(next,'Depth plot · Permeability along the log 1')).toContainText('PERM');
  await other.close();
});
