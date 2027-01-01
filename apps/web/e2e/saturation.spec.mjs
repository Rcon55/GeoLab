import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
const porosity=i=>.2+.05*Math.sin(i/40);
/** Synthetic well, 1001 depths. Water with Rw = 0.07 Ω·m fills the pores below 1050 m and 30% of them above. */
const las=['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null','WELL. Synthetic 1 : well',
  '~Curve','DEPT.M : Measured depth','GR.GAPI : Gamma ray','RHOB.G/CC : Bulk density','RT.OHMM : Deep resistivity','PHIT.V/V : Total porosity','~A',
  ...Array.from({length:1001},(_,i)=>[(1000+i/10).toFixed(1),(50-20*Math.cos(i/60)).toFixed(3),(2.65-1.65*porosity(i)).toFixed(4),i<5?'-999.25':(.07/(porosity(i)**2*(i<500?.09:1))).toFixed(4),porosity(i).toFixed(4)].join(' '))].join('\n');
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const outdated=scope=>scope.getByText('Outdated',{exact:true});
const cells=page=>model(page).locator('.model-saturation tbody td');
const share=async(page,column)=>Number((await cells(page).nth(column).textContent()).replace('%',''));
async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name:'well.las',mimeType:'application/octet-stream',buffer:Buffer.from(las)});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await expect(object(page,'Synthetic 1')).toBeVisible();
}
async function create(page,title){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: '+title,exact:true}).click();
  await expect(model(page).getByRole('heading',{name:title+' 1',exact:true})).toBeVisible();
}

test('saturation from a ready porosity curve needs no other model and counts values above one',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  await create(page,'Water saturation');
  const own=model(page),field=name=>own.getByLabel(name,{exact:true});
  await expect(field('Resistivity curve').locator('option:checked')).toHaveText('RT, OHMM');
  await expect(own).toContainText('Choose where porosity comes from.');
  await field('Total porosity from').selectOption({label:'Curve of the file: PHIT, V/V'});
  await expect(own).toContainText('Enter the resistivity of water.');
  // The hint is calculated on request and goes into the model by the button.
  await own.getByText('Estimate Rw from a water-bearing interval').click();
  await expect(own.getByRole('button',{name:'Estimate',exact:true})).toBeDisabled();
  await field('Water from, m').fill('1060');await field('Water to, m').fill('1090');
  await own.getByRole('button',{name:'Estimate',exact:true}).click();
  await expect(own.getByTestId('water-hint')).toContainText('median 0.07 Ω·m',{timeout:60000});
  await expect(field('Water resistivity Rw, Ω·m')).toHaveValue('');
  await own.getByRole('button',{name:'Use as Rw'}).click();
  await expect(field('Water resistivity Rw, Ω·m')).toHaveValue(/^0\.07/);
  await expect(own).toContainText('Confirm that the values fit this interval.');
  await field('The values fit this interval').check();
  await expect(cells(page)).toHaveCount(4,{timeout:60000});
  expect(await share(page,0)).toBeCloseTo(30,0);expect(await share(page,2)).toBeCloseTo(100,0);
  await field('Water resistivity Rw, Ω·m').fill('0.14');
  await expect(own.locator('.model-above')).toContainText('Above 100%: 501 depths',{timeout:30000});
  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('Simandoux, 1963');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  expect(problems).toEqual([]);
});

test('a change of the shale line reaches saturation, and the chain comes back with the project',async({page,browser})=>{
  await start(page);
  await create(page,'Shale volume');
  const field=name=>model(page).getByLabel(name,{exact:true});
  await field('Clean line, gAPI').fill('30');await field('Shale line, gAPI').fill('120');await field('The lines fit this interval').check();
  await expect(model(page).locator('.model-shale tbody td')).toHaveCount(3,{timeout:60000});
  await create(page,'Density porosity');
  await field('Rock').selectOption('sandstone');await field('Fluid').selectOption('fresh');await field('Shale density, g/cm³').fill('2.5');await field('The values fit this interval').check();
  await expect(model(page).locator('.model-porosity tbody td')).toHaveCount(8,{timeout:60000});
  await create(page,'Water saturation');
  await expect(field('Total porosity from').locator('option:checked')).toHaveText('Model: Density porosity 1');
  await field('Equation').selectOption('simandoux');
  await expect(field('Shale volume from').locator('option:checked')).toHaveText('Model: Shale volume 1');
  await field('Water resistivity Rw, Ω·m').fill('0.07');await field('Shale resistivity, Ω·m').fill('3');await field('The values fit this interval').check();
  await expect(cells(page)).toHaveCount(4,{timeout:60000});
  const before=await share(page,1);

  await model(page).getByRole('button',{name:'Pickett plot',exact:true}).click();
  const pickett=chart(page,'Pickett plot · Water saturation 1');
  await expect(pickett).toContainText('996 rows');
  await expect(pickett.getByLabel('Log₁₀ X',{exact:true})).toBeChecked();
  // Points marked on the plot lead to their depths.
  await pickett.getByRole('button',{name:'Select area'}).click();
  const canvas=pickett.getByRole('img').locator('canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();
  await page.mouse.move(box.x+90,box.y+85);await page.mouse.down();await page.mouse.move(box.x+box.width-45,box.y+box.height-75,{steps:8});await page.mouse.up();
  await expect(pickett.getByTestId('linked-plot-count')).not.toHaveText(/^0 /);
  await object(page,'Water saturation 1').click();
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  const plot=chart(page,'Depth plot · Water saturation 1');
  await expect(plot.getByRole('application')).toBeVisible();
  for(const text of ['GR','RT','RHOB','Vsh','PHIT','PHIE','Sw'])await expect(plot).toContainText(text);

  // Shale volume, porosity and saturation follow each other while the last two pages are closed.
  await object(page,'Shale volume 1').click();
  await field('Shale line, gAPI').fill('75');
  await expect(outdated(model(page))).toHaveCount(0,{timeout:30000});
  await object(page,'Depth plot · Water saturation 1').click();
  await expect(outdated(plot)).toHaveCount(0,{timeout:30000});
  await object(page,'Water saturation 1').click();
  await expect.poll(()=>share(page,1)).not.toBe(before);
  const last=await share(page,1);
  await saveSession(page);
  const saved=await chosenFile(page);

  // Results are read from the file, so the other computer needs no Python to show them.
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Water saturation 1').click({timeout:30000});
  await expect.poll(()=>share(next,1)).toBe(last);
  await expect(outdated(model(next))).toHaveCount(0);
  await object(next,'Depth plot · Water saturation 1').click();
  await expect(chart(next,'Depth plot · Water saturation 1').getByRole('application')).toBeVisible();
  await expect(outdated(chart(next,'Depth plot · Water saturation 1'))).toHaveCount(0);
  await other.close();
});
