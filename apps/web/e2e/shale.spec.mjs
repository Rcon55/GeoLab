import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,panel,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:120000});
/** Synthetic well: 1001 depths every 0.1 m from 1000 to 1100 m. GR goes from 20 to 140 gAPI, ten readings are missing. */
const las=(gamma='GR.GAPI')=>['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null','WELL. Synthetic 1 : well',
  '~Curve','DEPT.M : Measured depth',gamma+' : Gamma ray','RHOB.G/CC : Bulk density','~A',
  ...Array.from({length:1001},(_,i)=>[(1000+i/10).toFixed(1),i>=500&&i<510?'-999.25':(80-60*Math.cos(i/60)).toFixed(3),'2.4'].join(' '))].join('\n');
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const outdated=scope=>scope.getByText('Outdated',{exact:true});
const shares=async page=>(await model(page).locator('.model-shale tbody td').allTextContents()).map(text=>Number(text.replace('%','')));
async function start(page,text=las()){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name:'well.las',mimeType:'application/octet-stream',buffer:Buffer.from(text)});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await expect(object(page,'Synthetic 1')).toBeVisible();
}
async function create(page,name='Shale volume 1'){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Shale volume',exact:true}).click();
  await expect(model(page).getByRole('heading',{name,exact:true})).toBeVisible();
}
async function calculate(page){
  await model(page).getByLabel('Clean line, gAPI',{exact:true}).fill('30');
  await model(page).getByLabel('Shale line, gAPI',{exact:true}).fill('120');
  await model(page).getByLabel('The lines fit this interval').check();
  await expect(model(page).locator('.model-shale tbody td')).toHaveCount(3,{timeout:60000});
}

test('shale volume asks for a log, checks the lines, calculates and marks an old result',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/models');
  await page.getByRole('button',{name:'Create: Shale volume',exact:true}).click();
  await expect(page.locator('.model-waits')).toContainText('gamma ray curve in gAPI');
  await expect(page.locator('.model-waits').getByRole('button',{name:'Create the model'})).toBeDisabled();
  await start(page);
  await create(page);
  const own=model(page),field=name=>own.getByLabel(name,{exact:true});
  await expect(own.getByRole('combobox',{name:'Gamma ray curve',exact:true}).locator('option:checked')).toHaveText('GR, GAPI');
  await expect(field('Interval from, m')).toHaveAttribute('placeholder','1,000');
  await expect(own).toContainText('Enter the clean line and the shale line.');
  await expect(own.getByRole('button',{name:'Depth plot',exact:true})).toBeDisabled();
  // The hint is not a choice: the user takes it and confirms.
  await own.getByRole('button',{name:'Use as the lines'}).click();
  await expect(field('Clean line, gAPI')).toHaveValue(/^2\d/);
  await expect(own).toContainText('Confirm that the lines fit this interval.');
  await field('Shale line, gAPI').fill('10');
  await expect(own).toContainText('The shale line must be above the clean line.');
  await calculate(page);
  await expect(own.getByTestId('model-used')).toHaveText('Calculated depths: 991. Without a reading: 10.');
  const linear=await shares(page);
  expect(linear[0]).toBe(0);expect(linear[2]).toBe(100);
  await field('Relation').selectOption('larionov_tertiary');
  await expect.poll(async()=>(await shares(page))[1],{timeout:30000}).toBeLessThan(linear[1]);
  // Another interval needs the lines to be checked again. The old result stays and says so.
  await field('Interval to, m').fill('1040');
  await expect(field('The lines fit this interval')).not.toBeChecked();
  await expect(outdated(own)).toBeVisible();
  await field('The lines fit this interval').check();
  await expect(own.getByTestId('model-used')).toHaveText('Calculated depths: 401. Without a reading: 0.',{timeout:30000});
  await expect(outdated(own)).toHaveCount(0);
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('Larionov, Tertiary rocks');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  expect(problems).toEqual([]);
});

test('charts of shale volume open ready, follow the model and come back with the project',async({page,browser})=>{
  await start(page);
  const wells=await panel(page).getByRole('treeitem',{name:/Synthetic 1/}).count();
  await create(page);
  await calculate(page);
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  const plot=chart(page,'Depth plot · Shale volume 1');
  await expect(plot).toContainText('Calculated by the model: Shale volume 1');
  await expect(plot.getByRole('application')).toBeVisible();
  await expect(plot).toContainText('Vsh');
  await object(page,'Shale volume 1').click();
  await model(page).getByRole('button',{name:'Gamma ray histogram',exact:true}).click();
  const bars=chart(page,'Gamma ray histogram · Shale volume 1');
  await expect(bars.getByRole('list',{name:'Histogram sample counts'})).toContainText('991 plotted');
  await object(page,'Shale volume 1').click();
  await model(page).getByRole('button',{name:'Table of values',exact:true}).click();
  await expect(chart(page,'Table of values · Shale volume 1')).toContainText('Shale volume Vsh');
  // The calculated curve is not data of the project.
  await expect(panel(page).getByRole('treeitem',{name:/Synthetic 1/})).toHaveCount(wells);
  await object(page,'Shale volume 1').click();
  await model(page).getByLabel('Clean line, gAPI',{exact:true}).fill('200');
  await object(page,'Depth plot · Shale volume 1').click();
  await expect(outdated(plot)).toBeVisible();
  await object(page,'Shale volume 1').click();
  await model(page).getByLabel('Clean line, gAPI',{exact:true}).fill('30');
  await expect(outdated(model(page))).toHaveCount(0);
  await saveSession(page);
  const saved=await chosenFile(page);

  // The result is read from the file, so the other computer needs no Python to show it.
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Shale volume 1').click({timeout:30000});
  await expect(model(next).getByTestId('model-used')).toHaveText('Calculated depths: 991. Without a reading: 10.');
  await object(next,'Depth plot · Shale volume 1').click();
  await expect(chart(next,'Depth plot · Shale volume 1').getByRole('application')).toBeVisible();
  await expect(outdated(chart(next,'Depth plot · Shale volume 1'))).toHaveCount(0);
  await other.close();
});

test('a file without gamma ray in gAPI says so',async({page})=>{
  await start(page,las('GR.CPS'));
  await create(page);
  await expect(model(page)).toContainText('This file has no curve in gAPI.');
  await expect(model(page).getByRole('combobox',{name:'Gamma ray curve',exact:true})).toHaveText(/No curve in gAPI/);
});
