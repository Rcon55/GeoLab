import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
const porosity=i=>.2+.05*Math.sin(i/40);
/** Synthetic well, 601 depths. Five depths have no resistivity. */
const las=(well='Synthetic 1')=>['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null',`WELL. ${well} : well`,
  '~Curve','DEPT.M : Measured depth','GR.GAPI : Gamma ray','RHOB.G/CC : Bulk density','RT.OHMM : Deep resistivity','~A',
  ...Array.from({length:601},(_,i)=>[(1000+i/10).toFixed(1),(50-20*Math.cos(i/60)).toFixed(3),(2.65-1.65*porosity(i)).toFixed(4),i>=400&&i<405?'-999.25':(.07/(porosity(i)**2*(i<300?.09:1))).toFixed(4)].join(' '))].join('\n');
const page1=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const model=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const step=(page,name)=>page1(page).getByRole('group',{name,exact:true});
const result=page=>page1(page).locator('.chain-result tbody tr');
async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name:'well.las',mimeType:'application/octet-stream',buffer:Buffer.from(las())});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await expect(object(page,'Synthetic 1')).toBeVisible();
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Log interpretation',exact:true}).click();
  await expect(page1(page).getByRole('heading',{name:'Log interpretation 1',exact:true})).toBeVisible();
}
const back=page=>object(page,'Log interpretation 1').click();
async function fill(page){
  for(const [name,title,fields] of [['Shale volume','Shale volume 1',{'Clean line, gAPI':'30','Shale line, gAPI':'120'}],['Porosity','Density porosity 1',{'Matrix density, g/cm³':'2.65','Fluid density, g/cm³':'1','Shale density, g/cm³':'2.5'}],
    ['Water saturation','Water saturation 1',{'Water resistivity Rw, Ω·m':'0.07'}]]){
    await expect(step(page,name).getByRole('checkbox',{name:/^The values fit/})).toBeDisabled();
    await step(page,name).getByRole('button',{name:'Open the model: '+name}).click();
    for(const [label,value] of Object.entries(fields))await model(page,title).getByLabel(label,{exact:true}).fill(value);
    await back(page);
    await step(page,name).getByRole('checkbox',{name:/^The values fit/}).check();
  }
}

test('one chain sets the interval once, calculates three models and comes back with the project',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  for(const name of ['Shale volume 1','Density porosity 1','Water saturation 1'])await expect(object(page,name)).toHaveAttribute('aria-level','3');
  await fill(page);
  await expect(result(page)).toHaveCount(3,{timeout:90000});
  await expect(result(page).nth(2)).toContainText('no resistivity reading: 5');
  await page1(page).getByRole('button',{name:'How the chain works'}).click();
  await expect(page.getByRole('dialog')).toContainText('The chain adds no formulas.');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();

  // One interval for all. Every step asks for consent again.
  await page1(page).getByLabel('Interval from, m',{exact:true}).fill('1010');
  await expect(page1(page).getByRole('checkbox',{name:/^The values fit/,checked:true})).toHaveCount(0);
  for(const name of ['Shale volume','Porosity','Water saturation'])await step(page,name).getByRole('checkbox',{name:/^The values fit/}).check();
  await expect(result(page).nth(2).locator('td').first()).toHaveText('501',{timeout:60000});
  await expect(page1(page).getByText('Outdated',{exact:true})).toHaveCount(0);
  await object(page,'Density porosity 1').click();
  const own=model(page,'Density porosity 1');
  await expect(own.getByLabel('Interval from, m',{exact:true})).toHaveValue('1010');
  await expect(own.getByLabel('Interval from, m',{exact:true})).toBeDisabled();
  await own.getByRole('button',{name:'Change in the chain'}).click();

  await page1(page).getByRole('button',{name:'Table of the chain'}).click();
  const table=model(page,'Table of the chain · Log interpretation 1');
  for(const text of ['Calculated by the model: Log interpretation 1','501','Gamma ray','Shale volume Vsh','Effective porosity φe','Water saturation Sw'])await expect(table).toContainText(text);
  // By hand at 1010 m: Vsh=(51.914-30)/90, φt=.2+.05·sin 2.5, φe=φt-Vsh·.15/1.65, and the well was made with Sw=0.3.
  const row=(await table.getByRole('row').nth(1).getByRole('cell').allInnerTexts()).map(Number);
  for(const value of [1010,.2435,.2299,.2078,.3])expect(row.some(cell=>Math.abs(cell-value)<2e-4),value+' in '+row).toBe(true);
  await back(page);
  await page1(page).getByRole('button',{name:'Depth plot of the chain'}).click();
  const plot=model(page,'Depth plot of the chain · Log interpretation 1');
  await expect(page1(page).filter({hasText:'Steps'})).toHaveAttribute('aria-label','Log interpretation 1');
  await expect(plot).toContainText('Water saturation 1 (Log interpretation 1)');
  for(const text of ['GR','RT','RHOB','Vsh','PHIT','PHIE','Sw'])await expect(plot).toContainText(text);
  await back(page);

  // Without shale Simandoux asks, and the equation stays.
  await step(page,'Water saturation').getByLabel('Equation').selectOption('simandoux');
  await page1(page).getByRole('checkbox',{name:'Use shale volume'}).uncheck();
  await expect(step(page,'Water saturation')).toContainText('Simandoux needs shale volume.');
  await expect(step(page,'Water saturation').getByLabel('Equation')).toHaveValue('simandoux');
  await page1(page).getByRole('checkbox',{name:'Use shale volume'}).check();
  await step(page,'Water saturation').getByLabel('Equation').selectOption('archie');
  await step(page,'Water saturation').getByRole('checkbox',{name:/^The values fit/}).check();
  await expect(page1(page).getByText('Outdated',{exact:true})).toHaveCount(0,{timeout:60000});
  await saveSession(page);
  const saved=await chosenFile(page);

  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Log interpretation 1').click({timeout:30000});
  await expect(result(next)).toHaveCount(3);
  await expect(result(next).nth(2).locator('td').first()).toHaveText('501');
  await expect(page1(next).getByText('Outdated',{exact:true})).toHaveCount(0);
  await expect(object(next,'Water saturation 1')).toHaveAttribute('aria-level','3');
  await other.close();
  expect(problems).toEqual([]);
});

test('a chain leaves with its models, comes back by undo, and can be taken apart',async({page})=>{
  await start(page);
  const models=['Shale volume 1','Density porosity 1','Water saturation 1'];
  await object(page,'Density porosity 1').press('Delete');
  await expect(object(page,'Density porosity 1')).toBeVisible();
  page.once('dialog',dialog=>{expect(dialog.message()).toContain('Shale volume 1, Density porosity 1, Water saturation 1');void dialog.accept();});
  await object(page,'Log interpretation 1').press('Delete');
  for(const name of models)await expect(object(page,name)).toHaveCount(0);
  await page.getByRole('button',{name:'Undo'}).click();
  for(const name of models)await expect(object(page,name)).toHaveAttribute('aria-level','3');
  await back(page);
  await page1(page).getByLabel('Interval to, m',{exact:true}).fill('1050');
  await page1(page).getByRole('button',{name:'Take the chain apart'}).click();
  await expect(object(page,'Log interpretation 1')).toHaveCount(0);
  for(const name of models)await expect(object(page,name)).toHaveAttribute('aria-level','2');
  await object(page,'Density porosity 1').click();
  await expect(model(page,'Density porosity 1').getByLabel('Interval to, m',{exact:true})).toHaveValue('1050');
  await expect(model(page,'Density porosity 1').getByLabel('Interval to, m',{exact:true})).toBeEnabled();
});

test('a copy is a variant, both stand on one depth plot, and another well takes the numbers without confirmation',async({page})=>{
  await start(page);
  await fill(page);
  await expect(result(page)).toHaveCount(3,{timeout:90000});
  await page1(page).getByRole('button',{name:'Make a copy'}).click();
  const copy=model(page,'Log interpretation 2'),rows=copy.locator('.chain-result tbody tr');
  // The result comes with the copy.
  await expect(rows).toHaveCount(3);
  await expect(copy.getByText('Up to date',{exact:true})).toHaveCount(3);
  await expect(object(page,'Shale volume 2')).toHaveAttribute('aria-level','3');
  await copy.getByLabel('Relation').selectOption('larionov_older');
  await expect(copy.getByText('Up to date',{exact:true})).toHaveCount(3,{timeout:60000});
  await copy.getByRole('button',{name:'Compare with: Log interpretation 1'}).click();
  const plot=model(page,'Compare with: Log interpretation 1 · Log interpretation 2');
  for(const name of ['Log interpretation 1','Log interpretation 2'])await expect(plot.locator('.track-chain',{hasText:name})).toHaveCount(3);
  await expect(plot.locator('.track-legend')).toHaveCount(9);
  await back(page);
  await expect(page1(page).getByText('Outdated',{exact:true})).toHaveCount(0);
  await expect(step(page,'Shale volume').getByLabel('Relation')).toHaveValue('linear');
  await expect(page1(page).getByRole('button',{name:'Apply to another well'})).toBeDisabled();

  await page.getByRole('link',{name:'Import',exact:true}).click();
  await page.locator('#local-import input[type=file]').setInputFiles({name:'second.las',mimeType:'application/octet-stream',buffer:Buffer.from(las('Synthetic 2'))});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await expect(object(page,'Synthetic 2')).toBeVisible();
  await back(page);
  await page1(page).getByRole('button',{name:'Apply to another well'}).click();
  await page.getByRole('menuitem',{name:'Synthetic 2'}).click();
  const next=model(page,'Log interpretation 3');
  await expect(next).toContainText('The first numbers came from Log interpretation 1, well Synthetic 1.');
  for(const text of ['Check for this well','Gamma ray: GR','Clean line, gAPI: 30','Water resistivity Rw, Ω·m: 0.07'])await expect(next).toContainText(text);
  await expect(next.getByRole('checkbox',{name:/^The values fit/,checked:true})).toHaveCount(0);
  await expect(next.locator('.chain-result')).toHaveCount(0);
  for(const name of ['Shale volume','Porosity','Water saturation'])await next.getByRole('checkbox',{name:'The values fit this interval: '+name}).check();
  await expect(next.locator('.chain-result tbody tr')).toHaveCount(3,{timeout:60000});
  await expect(next).not.toContainText('Check for this well');
});

test('ready models become a chain, and a difference in the interval is a choice',async({page})=>{
  await start(page);
  await page1(page).getByRole('button',{name:'Take the chain apart'}).click();
  await object(page,'Water saturation 1').click();
  await model(page,'Water saturation 1').getByRole('button',{name:'Make a chain'}).click();
  await expect(model(page,'Log interpretation 2')).toBeVisible();
  await expect(object(page,'Density porosity 1')).toHaveAttribute('aria-level','3');
  await model(page,'Log interpretation 2').getByRole('button',{name:'Take the chain apart'}).click();
  await object(page,'Shale volume 1').click();
  await model(page,'Shale volume 1').getByLabel('Interval from, m',{exact:true}).fill('1020');
  await object(page,'Water saturation 1').click();
  const water=model(page,'Water saturation 1');
  await expect(water).toContainText('To make a chain, choose one interval for all its models');
  await expect(water).toContainText('Density porosity 1, Water saturation 1: start of the curves – end of the curves');
  await water.locator('p',{hasText:'Shale volume 1: 1020'}).getByRole('button',{name:'Take this interval'}).click();
  await expect(model(page,'Log interpretation 3').getByLabel('Interval from, m',{exact:true})).toHaveValue('1020');
});
