import {expect,test} from '@playwright/test';
import {chosenFile,object,objectAction,openCatalog,openImport,openFile,panel,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
/** Synthetic well: 1001 depths every 0.1 m from 1000 to 1100 m. Porosity is 20% on average, shale volume 0–100%. Ten density readings are missing. */
const las=['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null','WELL. Synthetic 1 : well',
  '~Curve','DEPT.M : Measured depth','GR.GAPI : Gamma ray','RHOB.G/CC : Bulk density','NPHI.V/V : Neutron porosity','DT.US/F : Compressional slowness','~A',
  ...Array.from({length:1001},(_,i)=>{const pores=.2+.05*Math.sin(i/40);return [(1000+i/10).toFixed(1),(80-60*Math.cos(i/60)).toFixed(3),i>=500&&i<510?'-999.25':(2.65-1.65*pores).toFixed(4),pores.toFixed(4),(55.5+133.5*pores).toFixed(3)].join(' ');})].join('\n');
/** Two points on the log and one below it. Core is 1 percentage point below the log. */
const core='Well;Depth (m);Porosity (%)\nS-1;1010.04;21.99\nS-1;1020;14.21\nS-1;1300;20\nS-2;1030;30';
const name='Density and neutron porosity 1';
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const outdated=scope=>scope.getByText('Outdated',{exact:true});
const cells=scope=>scope.locator('.model-porosity tbody td');
const median=async(page,row)=>Number((await cells(model(page)).nth(row*4+1).textContent()).replace('%',''));
async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name:'well.las',mimeType:'application/octet-stream',buffer:Buffer.from(las)});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await expect(object(page,'Synthetic 1')).toBeVisible();
}
async function create(page,title,name){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: '+title,exact:true}).click();
  await expect(model(page).getByRole('heading',{name,exact:true})).toBeVisible();
}
async function shale(page,line='120'){
  await create(page,'Shale volume','Shale volume 1');
  await model(page).getByLabel('Clean line, gAPI',{exact:true}).fill('20');
  await model(page).getByLabel('Shale line, gAPI',{exact:true}).fill(line);
  await model(page).getByLabel('The lines fit this interval').check();
  await expect(model(page).locator('.model-shale tbody td')).toHaveCount(3,{timeout:60000});
}

test('porosity without shale is calculated from density and from sonic',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  await create(page,'Density porosity','Density porosity 1');
  const own=model(page),field=name=>own.getByLabel(name,{exact:true});
  await expect(field('Density curve').locator('option:checked')).toHaveText('RHOB, G/CC');
  await expect(own).toContainText('Choose where shale volume comes from.');
  await field('Shale volume from').selectOption({label:'No shale correction'});
  await expect(own).toContainText('Enter the properties of the rock.');
  await field('Rock').selectOption({label:'Sandstone, 2.65'});
  await field('Fluid').selectOption({label:'Fresh water, 1'});
  await expect(field('Matrix density, g/cm³')).toHaveValue('2.65');
  await expect(own).toContainText('Confirm that the values fit this interval.');
  await field('The values fit this interval').check();
  await expect(cells(own)).toHaveCount(8,{timeout:60000});
  await expect(cells(own).nth(3)).toHaveText('991');
  expect(await median(page,0)).toBeCloseTo(20,-.5);
  expect(await median(page,1)).toBe(await median(page,0));
  await expect(own.locator('.model-excluded-depths')).toContainText('no density reading1010');
  // A typed value is not one of the usual ones.
  const before=await median(page,0);
  await field('Matrix density, g/cm³').fill('2,71');
  await expect(field('Rock').locator('option:checked')).toHaveText('Limestone, 2.71');
  await expect.poll(()=>median(page,0),{timeout:30000}).toBeGreaterThan(before+2);
  await field('Matrix density, g/cm³').fill('2.68');
  await expect(field('Rock').locator('option:checked')).toHaveText('Own value');
  await field('Interval to, m').fill('1040');
  await expect(field('The values fit this interval')).not.toBeChecked();
  await expect(outdated(own)).toBeVisible();
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('By sonic, the Wyllie equation');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();

  await create(page,'Sonic porosity','Sonic porosity 2');
  await field('Shale volume from').selectOption('none');
  await field('Rock').selectOption({label:'Sandstone, 55.5'});
  await field('Fluid').selectOption({label:'Fresh water, 189'});
  await field('The values fit this interval').check();
  await expect(cells(own).nth(3)).toHaveText('1,001',{timeout:60000});
  expect(problems).toEqual([]);
});

test('porosity follows the shale volume model, and its charts come back with the project',async({page,browser})=>{
  await start(page);
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.locator('input[type=file]').setInputFiles({name:'core.csv',mimeType:'text/csv',buffer:Buffer.from(core)});
  for(const [name,quantity,unit] of [['Depth (m)','depth_m','m'],['Porosity (%)','porosity_fraction','%']]){
    await importer.getByLabel(name+' quantity').selectOption(quantity);
    await importer.getByLabel(name+' source unit').selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart'}).click();
  await expect(object(page,'core.csv')).toBeVisible();
  await shale(page);
  await create(page,'Density and neutron porosity','Density and neutron porosity 1');
  const own=model(page),field=name=>own.getByLabel(name,{exact:true});
  await expect(field('Shale volume from').locator('option:checked')).toHaveText('Model: Shale volume 1');
  await field('Rock').selectOption({label:'Sandstone, 2.65'});
  await field('Fluid').selectOption({label:'Fresh water, 1'});
  await field('Shale density, g/cm³').fill('2.45');
  await field('Neutron porosity of shale, fraction').fill('0.35');
  await field('The values fit this interval, and neutron porosity is on the scale of the same rock').check();
  await expect(cells(own)).toHaveCount(8,{timeout:60000});
  // Where shale takes all the porosity, there is no effective porosity.
  const count=async page=>Number((await cells(model(page)).nth(7).textContent()).replace(',','')),before=await count(page);
  expect(before).toBeLessThan(900);
  await expect(own.locator('.model-excluded-depths')).toContainText('porosity is zero or less');

  await expect(own.getByRole('button',{name:'Porosity and core',exact:true})).toBeDisabled();
  await own.getByRole('button',{name:'Choose core',exact:true}).click();
  await own.getByLabel('Well in the core dataset').selectOption('S-1');
  await own.getByRole('button',{name:'Confirm and show core'}).click();
  await expect(own.getByTestId('core-comparison')).toContainText('Compared core points: 2. Total porosity minus core: median +1,');
  await expect(own).toContainText('Not compared: 1 outside the interval');
  await own.getByRole('button',{name:'Porosity and core',exact:true}).click();
  await expect(chart(page,'Porosity and core · '+name)).toContainText('2 rows');
  await object(page,name).click();
  await model(page).getByRole('button',{name:'Density and neutron',exact:true}).click();
  await expect(chart(page,'Density and neutron · '+name)).toContainText('1001 rows');
  await object(page,name).click();
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  const plot=chart(page,'Depth plot · '+name);
  await expect(plot.getByRole('application')).toBeVisible();
  for(const text of ['RHOB','NPHI','Vsh','PHIT','PHIE','3 core points'])await expect(plot).toContainText(text);

  // Another shale line changes porosity although its page stays closed.
  await object(page,'Shale volume 1').click();
  await model(page).getByLabel('Shale line, gAPI',{exact:true}).fill('200');
  await object(page,'Depth plot · '+name).click();
  await expect(outdated(plot)).toBeVisible();
  await object(page,'Shale volume 1').click();
  await expect(outdated(model(page))).toHaveCount(0,{timeout:30000});
  await object(page,'Depth plot · '+name).click();
  await expect(outdated(plot)).toHaveCount(0,{timeout:30000});
  await object(page,name).click();
  await expect.poll(()=>count(page)).toBeGreaterThan(before+50);

  // The input is deleted only with consent, and comes back with its link.
  const asked=[];
  page.on('dialog',dialog=>{asked.push(dialog.message());dialog.accept();});
  await objectAction(page,'Shale volume 1','Delete');
  expect(asked.join()).toContain(name);
  await expect(model(page)).toContainText('The shale volume model is deleted.');
  await expect(outdated(model(page))).toBeVisible();
  await panel(page).getByRole('button',{name:'Undo',exact:true}).click();
  await object(page,name).click();
  await expect(outdated(model(page))).toHaveCount(0);
  await saveSession(page);
  const saved=await chosenFile(page),last=await median(page,1);

  // Results are read from the file, so the other computer needs no Python to show them.
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,name).click({timeout:30000});
  await expect.poll(()=>median(next,1)).toBe(last);
  await expect(outdated(model(next))).toHaveCount(0);
  await expect(model(next).getByLabel('Shale volume from',{exact:true}).locator('option:checked')).toHaveText('Model: Shale volume 1');
  await expect(model(next).getByTestId('core-comparison')).toContainText('Compared core points: 2.');
  await object(next,'Depth plot · '+name).click();
  await expect(chart(next,'Depth plot · '+name)).toContainText('3 core points');
  await expect(outdated(chart(next,'Depth plot · '+name))).toHaveCount(0);
  await other.close();
});
