import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,objectAction,openFile,openImport,openSettings,panel,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:120000});
const {data:{steps},result}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/leverett_cases.json',import.meta.url),'utf8'));
const MD=9.869233e-16;
const csv='sample;phi;k;pc;sw\n'+steps.sample.map((sample,index)=>
  [sample,steps.porosity[index]*100,steps.permeability[index]/MD,steps.pressure[index]/1000,steps.saturation[index]*100].join(';')).join('\n');
const quantities=[['phi','porosity_fraction','%'],['k','absolute_permeability_m2','mD'],['pc','capillary_pressure_pa','kPa'],['sw','water_saturation_fraction','%']];

async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name:'core.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  for(const [header,quantity,unit] of quantities){
    await importer.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await importer.getByLabel(header+' source unit',{exact:true}).selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  await expect(object(page,'core.csv')).toBeVisible();
}
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const rows=page=>model(page).locator('.model-fits > tbody > tr');
async function create(page,name){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: J-function',exact:true}).click();
  await expect(model(page).getByRole('heading',{name,exact:true})).toBeVisible();
}
async function calculate(page){
  await model(page).getByLabel('Fluids',{exact:true}).selectOption('air-water');
  await model(page).getByLabel('The conditions fit my experiment').check();
  await expect(rows(page)).toHaveCount(3,{timeout:60000});
}
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const outdated=scope=>scope.getByText('Outdated',{exact:true});
const errors=async page=>rows(page).evaluateAll(items=>items.map(item=>item.children[2].textContent));
const canvas=scope=>scope.getByRole('img',{name:/Crossplot of/}).locator('canvas').first();
/** Pixels of a line's color. */
const painted=(scope,color)=>canvas(scope).evaluate((canvas,color)=>{
  const wanted=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16)),data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let count=0;
  for(let i=0;i<data.length;i+=4)if(data[i+3]>200&&wanted.every((value,channel)=>Math.abs(data[i+channel]-value)<3))count++;
  return count;
},color);

test('the J-function is in the tree before there are data, and names what it needs',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/workspace');
  await object(page,'Models').focus();
  await object(page,'Models').press('Enter');
  await expect(page).toHaveURL(/\/models$/);
  await page.getByRole('button',{name:'Create: J-function',exact:true}).press('Enter');
  const notice=page.locator('.model-waits');
  await expect(notice).toContainText('capillary pressure and saturation');
  await expect(notice.getByRole('button',{name:'Create the model'})).toBeDisabled();
  await page.locator('#local-import').getByRole('button',{name:'Try synthetic data'}).click();
  await page.locator('#local-import').getByRole('button',{name:'Confirm and build chart',exact:true}).click();
  await openImport(page);
  await notice.getByRole('button',{name:'Create the model'}).click();
  await expect(model(page).getByRole('heading',{name:'J-function 1',exact:true})).toBeVisible();
  await openImport(page);
  await expect(notice).toHaveCount(0);
});

test('a model names what is missing, calculates and explains itself',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  await create(page,'J-function 1');
  const own=model(page);
  await expect(own.getByRole('combobox',{name:'Sample name',exact:true})).toHaveValue(/.+/);
  await expect(own.getByRole('combobox',{name:'Permeability',exact:true}).locator('option:checked')).toHaveText('k, mD');
  await expect(own.getByText('Enter the interfacial tension.')).toBeVisible();
  // An unfinished model waits in the tree with what was entered.
  await own.getByLabel('Tension σ, mN/m',{exact:true}).fill('55');
  await expect(object(page,'J-function 1')).toHaveAccessibleDescription(/^not calculated/);
  await openCatalog(page);
  await expect(page.getByRole('region',{name:'Capillary',exact:true})).toContainText('Needs: porosity, permeability');
  await object(page,'J-function 1').click();
  await expect(own.getByLabel('Tension σ, mN/m',{exact:true})).toHaveValue('55');
  await own.getByLabel('Fluids',{exact:true}).selectOption('air-water');
  await expect(own.getByText('Confirm that the conditions fit your experiment. The calculation starts after that.')).toBeVisible();
  await expect(own.getByRole('button',{name:'J and saturation',exact:true})).toBeDisabled();
  await calculate(page);
  await expect(own.getByTestId('model-used')).toHaveText(`Used: ${result.samples.length} samples, ${result.J.length} steps`);
  await expect(own.getByText('Steps left out: 5, pressure is not positive')).toBeVisible();
  await expect(object(page,'J-function 1')).not.toHaveAccessibleDescription(/not calculated/);
  // The typed conditions are the user's own again.
  await own.getByLabel('Tension σ, mN/m',{exact:true}).fill('70');
  await expect(own.getByLabel('The conditions fit my experiment')).not.toBeChecked();
  await expect(own.getByLabel('Fluids',{exact:true})).toHaveValue('');
  await expect(outdated(own)).toBeVisible();

  const help=own.getByRole('button',{name:'Help: Contact angle θ, °'});
  await help.focus();
  await help.press('Enter');
  await expect(page.getByRole('note')).toContainText('near 90° the calculation loses its meaning');
  await help.press('Escape');
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(help).toBeFocused();
  // Every parameter has its own help.
  await expect(own.locator('.model-field')).toHaveCount(7);
  await expect(own.locator('.model-field').getByRole('button',{name:/^Help: /})).toHaveCount(7);

  await own.getByRole('button',{name:'Theory'}).click();
  const theory=page.getByRole('dialog',{name:'Theory: Leverett J-function'});
  await expect(theory.locator('math')).toHaveCount(5);
  await expect(theory).toContainText('give J = 0.5, 1 and 2');
  await page.keyboard.press('Escape');
  await expect(theory).toHaveCount(0);
  await expect(own.getByLabel('Tension σ, mN/m',{exact:true})).toHaveValue('70');
  expect(problems).toEqual([]);
});

test('charts of a model open beside it, follow it and lead to the source',async({page})=>{
  await start(page);
  await create(page,'J-function 1');
  await calculate(page);
  const own=model(page),plot=chart(page,'J and saturation · J-function 1');
  await own.getByRole('button',{name:'J and saturation',exact:true}).click();
  await expect(plot).toContainText('Calculated by the model: J-function 1 · 40 rows');
  await expect(plot.getByLabel('Log₁₀ Y',{exact:true})).toBeChecked();
  const [left,right]=[await own.boundingBox(),await plot.boundingBox()];
  expect(right.x).toBeGreaterThanOrEqual(left.x+left.width-1);
  for(const color of ['#b4480f','#1d5fbf'])await expect.poll(()=>painted(plot,color)).toBeGreaterThan(50);

  const settings=await openSettings(plot);
  await settings.getByRole('slider',{name:'Marker size'}).fill('11');
  await settings.getByRole('slider',{name:'Marker size'}).press('Escape');
  const before=await canvas(plot).evaluate(canvas=>canvas.toDataURL());
  const first=await errors(page);
  await own.getByLabel('Residual saturation Swr, %',{exact:true}).fill('10');
  await expect.poll(()=>errors(page),{timeout:30000}).not.toEqual(first);
  await expect(outdated(plot)).toHaveCount(0);
  await expect.poll(()=>canvas(plot).evaluate(canvas=>canvas.toDataURL())).not.toBe(before);
  await expect((await openSettings(plot)).getByRole('slider',{name:'Marker size'})).toHaveValue('11');
  await plot.getByRole('slider',{name:'Marker size'}).press('Escape');

  await own.getByRole('button',{name:'Errors by sample',exact:true}).click();
  const table=chart(page,'Errors by sample · J-function 1');
  await expect(table).toContainText('Synthetic-5');
  await table.locator('tbody').getByRole('checkbox').first().click();
  await object(page,'J and saturation · J-function 1').click();
  await expect(chart(page,'J and saturation · J-function 1')).toContainText('1 selected rows');
  // A category belongs to the source record. Turned off for the model, it is gray and stays in the calculation.
  const shown=chart(page,'J and saturation · J-function 1');
  await shown.getByRole('button',{name:'Assign category'}).click();
  await page.getByLabel('Category name').fill('Zone');
  await page.getByRole('button',{name:'Create and assign'}).click();
  await expect(object(page,'Zone')).toBeChecked();
  await expect.poll(()=>painted(shown,'#7c3aed')).toBeGreaterThan(5);
  await object(page,'Zone').press(' ');
  await expect(object(page,'Zone')).not.toBeChecked();
  await expect.poll(()=>painted(shown,'#7c3aed')).toBe(0);
  await expect(own.getByTestId('model-used')).toHaveText('Used: 5 samples, 40 steps');
  // A table of the source on the same screen marks the same record.
  await sessionDock(page).getByRole('button',{name:'Add tab'}).last().click();
  await page.getByRole('menuitem',{name:'Table',exact:true}).click();
  const source=chart(page,'Table 2');
  await expect(source).toContainText('45 of 45 records');
  await expect(source).toContainText('1 selected rows');
  for(const title of ['Pressure and saturation','Calculated and measured','Residuals and permeability']){
    await object(page,'J-function 1').click();
    await model(page).getByRole('button',{name:title,exact:true}).click();
    await expect(canvas(chart(page,title+' · J-function 1'))).toBeVisible();
  }
});

test('the prediction for new core stands beside the fit and leads to the worst samples',async({page})=>{
  await start(page);
  await create(page,'J-function 1');
  await calculate(page);
  const own=model(page),block=own.getByRole('group',{name:'Prediction for new core'}),lines=block.locator('.model-prediction > tbody > tr'),worst=block.locator('.model-worst > tbody > tr');
  await expect(block.locator('option',{hasText:'one well'})).toBeDisabled();
  const fits=await errors(page);
  await block.getByRole('button',{name:'Check the prediction',exact:true}).click();
  await expect(lines).toHaveCount(3,{timeout:60000});
  await expect(block).toContainText('Samples left out in turn: 5.');
  await expect(block.getByRole('columnheader',{name:'RMSE of the fit'})).toBeVisible();
  await expect(block.getByRole('columnheader',{name:'RMSE of the prediction'})).toBeVisible();
  expect(await errors(page)).toEqual(fits);
  await expect(worst).toHaveCount(5);
  for(const line of [worst.first(),worst.last()]){
    await line.getByRole('button',{name:/^Show the steps of/}).click();
    await expect(chart(page,'J and saturation · J-function 1')).toContainText('8 selected rows');
  }
  await expect(object(page,'J and saturation · J-function 1')).toHaveCount(1);
  // Another parameter makes another fit, and the old check does not stay with it.
  await own.getByLabel('Residual saturation Swr, %',{exact:true}).fill('10');
  await expect.poll(()=>errors(page),{timeout:30000}).not.toEqual(fits);
  await expect(lines).toHaveCount(0);
  // The column of samples stands for wells here, so one well is one sample.
  await own.getByRole('combobox',{name:/^Well/}).selectOption({label:'sample'});
  await block.getByLabel('Leave out').selectOption('well');
  await expect(block.getByRole('button',{name:'Check the prediction',exact:true})).toBeEnabled({timeout:30000});
  await block.getByRole('button',{name:'Check the prediction',exact:true}).click();
  await expect(block).toContainText('Wells left out in turn: 5.',{timeout:60000});
});

test('a corrected value is calculated again',async({page})=>{
  await start(page);
  await create(page,'J-function 1');
  await calculate(page);
  const before=await errors(page);
  await model(page).getByRole('button',{name:'J and saturation',exact:true}).click();
  await object(page,'core.csv').click();
  const table=sessionDock(page).getByTestId('dock-panel-table').filter({visible:true});
  await table.locator('[data-cell="2:2"]').click();
  await table.getByRole('button',{name:'Correct cells'}).click();
  const dialog=page.getByRole('dialog',{name:'Correct cells'});
  await dialog.getByLabel('New value').fill('999');
  await dialog.getByLabel('Author').fill('Fixture');
  await dialog.getByLabel('Reason').fill('Synthetic correction');
  await dialog.getByRole('button',{name:'Confirm correction'}).click();
  await expect(dialog).toHaveCount(0);
  await object(page,'J and saturation · J-function 1').click();
  await expect.poll(()=>errors(page),{timeout:30000}).not.toEqual(before);
  await expect(outdated(model(page))).toHaveCount(0);
});

test('Python that cannot be downloaded is named, and the calculation can be repeated',async({page})=>{
  await page.context().route('**/pyodide.mjs',route=>route.abort());
  await start(page);
  await create(page,'J-function 1');
  await model(page).getByLabel('Fluids',{exact:true}).selectOption('air-water');
  await model(page).getByLabel('The conditions fit my experiment').check();
  await expect(model(page).getByText(/The calculation did not start/)).toBeVisible({timeout:30000});
  await page.context().unroute('**/pyodide.mjs');
  await model(page).getByRole('button',{name:'Calculate',exact:true}).click();
  await expect(rows(page)).toHaveCount(3,{timeout:60000});
});

test('models are independent and keep their own subsets',async({page})=>{
  await start(page);
  await objectAction(page,'core.csv','New subset');
  const editor=sessionDock(page).getByRole('form',{name:'New subset'});
  await editor.getByLabel('Subset name').fill('Two');
  await editor.getByLabel('Filter field').selectOption({label:'sample'});
  await editor.getByLabel('Operator').selectOption('category');
  await editor.getByLabel('Values (select one or more)').selectOption(['Synthetic-1','Synthetic-2']);
  await editor.getByRole('button',{name:'Create subset'}).click();
  await expect(editor).toHaveCount(0);
  await create(page,'J-function 1');
  await calculate(page);
  const whole=await errors(page);
  await expect(object(page,'Two')).not.toBeChecked();
  await object(page,'Two').press(' ');
  await expect(object(page,'Two')).toBeChecked();
  await expect(model(page).getByTestId('model-used')).toHaveText('Used: 2 samples, 16 steps',{timeout:30000});
  const part=await errors(page);

  await objectAction(page,'J-function 1','Make a copy');
  await object(page,'J-function 2').click();
  await expect(model(page).getByTestId('model-used')).toHaveText('Used: 2 samples, 16 steps');
  await object(page,'Two').press(' ');
  await expect(model(page).getByTestId('model-used')).toHaveText('Used: 5 samples, 40 steps',{timeout:30000});
  expect(await errors(page)).toEqual(whole);
  await object(page,'J-function 1').click();
  await expect.poll(()=>errors(page)).toEqual(part);
  await expect(object(page,'Two')).toBeChecked();
});

test('a deleted model returns with its charts, and a saved one opens without a network',async({page,browser})=>{
  await start(page);
  await create(page,'J-function 1');
  await calculate(page);
  const names=()=>panel(page).getByRole('treeitem').evaluateAll(items=>items.map(item=>item.getAttribute('title')));
  for(const title of ['J and saturation','Errors by sample'])await model(page).getByRole('button',{name:title,exact:true}).click();
  const before=await names();
  page.once('dialog',dialog=>{expect(dialog.message()).toContain('Charts and tables of the model: 2.');void dialog.dismiss();});
  await objectAction(page,'J-function 1','Delete');
  await expect(object(page,'J-function 1')).toBeVisible();
  page.once('dialog',dialog=>void dialog.accept());
  await objectAction(page,'J-function 1','Delete');
  await expect(object(page,'J and saturation · J-function 1')).toHaveCount(0);
  await panel(page).getByRole('button',{name:'Undo'}).click();
  await expect.poll(names).toEqual(before);
  await object(page,'J and saturation · J-function 1').click();
  await expect(model(page)).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  const numbers=await errors(page);
  await saveSession(page);

  const context=await browser.newContext(),clean=await context.newPage();
  await context.route('**cdn.jsdelivr.net/**',route=>route.abort());
  await clean.setViewportSize({width:1440,height:900});
  await clean.goto('/import');
  await expect(clean.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(clean,await chosenFile(page));
  await object(clean,'J and saturation · J-function 1').click({timeout:30000});
  await expect(rows(clean)).toHaveCount(3);
  expect(await errors(clean)).toEqual(numbers);
  await expect(outdated(model(clean))).toHaveCount(0);
  await expect.poll(()=>painted(chart(clean,'J and saturation · J-function 1'),'#1d5fbf')).toBeGreaterThan(50);
  // Without a network a change leaves the last result with its mark.
  await model(clean).getByLabel('Residual saturation Swr, %',{exact:true}).fill('10');
  await expect(model(clean).getByText(/The calculation did not start/)).toBeVisible({timeout:30000});
  await expect(outdated(model(clean))).toBeVisible();
  await expect(outdated(chart(clean,'J and saturation · J-function 1'))).toBeVisible();
  expect(await errors(clean)).toEqual(numbers);
  await context.close();
});
