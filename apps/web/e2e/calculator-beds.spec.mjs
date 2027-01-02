import {expect,test} from '@playwright/test';
import {click,mark,open,tracks} from './picking.mjs';
import {object,objectAction,openCatalog,reopenSession,sessionDock} from './studio.mjs';

const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const field=(page,name)=>model(page).getByLabel(name,{exact:true});
const text=page=>model(page).getByRole('textbox',{name:'Formulas'});
const cells=(page,name)=>model(page).getByTestId('formula-results').locator('tbody tr').filter({has:page.getByRole('rowheader',{name,exact:true})}).locator('.formula-number');
async function create(page,title){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: '+title,exact:true}).click();
  await expect(model(page)).toBeVisible();
}
/** Three beds with readings of the gamma ray near 35, 90 and 40 gAPI. The second one is set by hand. */
async function beds(page){
  await open(page);
  await page.setViewportSize({width:1440,height:900});
  await mark(page);
  for(const depth of [1019.5,1050.5,1070.5,1090])await click(page,depth);
  await tracks(page).getByRole('button',{name:'Readings',exact:true}).click();
  await tracks(page).getByText(/^Bed table/).click();
  await tracks(page).getByRole('button',{name:'GR',exact:true}).click();
  const reading=tracks(page).getByLabel('GR: 2',{exact:true});
  await reading.fill('95');await reading.press('Enter');
}

test('a function of a bed agrees with the readings of its division',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await beds(page);
  const mean=Number(await tracks(page).getByLabel('GR: 1',{exact:true}).inputValue());
  await create(page,'Curve calculation');
  await text(page).fill('bed = mean(GR)\nabove = GR > bed');
  // The only division of the file is taken at once.
  await expect(field(page,'Beds for functions of a bed').locator('option:checked')).toHaveText('Beds 1');
  await expect(model(page).getByTestId('formula-order')).toContainText('the formula by depth first');
  const smallest=Number(await cells(page,'bed').nth(1).textContent());
  expect(Math.abs(smallest-mean)).toBeLessThan(.01);
  await expect(model(page).getByRole('columnheader',{name:'Outside beds'})).toBeVisible();
  expect(Number(await cells(page,'bed').nth(5).textContent())).toBeGreaterThan(250);
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  await expect(chart(page,'Depth plot · Curve calculation 1')).toContainText('bed');
  await reopenSession(page);
  await object(page,'Curve calculation 1').click();
  await expect(field(page,'Beds for functions of a bed').locator('option:checked')).toHaveText('Beds 1');
  expect(Number(await cells(page,'bed').nth(1).textContent())).toBe(smallest);
  // Without its division the line says what it needs.
  page.once('dialog',dialog=>{expect(dialog.message()).toContain('Curve calculation 1');void dialog.accept();});
  await objectAction(page,'Beds 1','Delete');
  await expect(model(page)).toContainText('bed is not calculated: choose the division into beds');
  expect(problems).toEqual([]);
});

test('a calculation by readings takes values set by hand and readings of another calculation',async({page})=>{
  await beds(page);
  await create(page,'Curve calculation');
  await field(page,'Values from').selectOption({label:'Readings: Beds 1'});
  await text(page).fill('index = (GR - 20) / 100\nphi = (2.65 - RHOB) / 1.65\nwrong = mean(GR)');
  await expect(model(page).getByTestId('model-beds')).toHaveText('Beds: 3. Values set by hand: 1.');
  await expect(model(page).getByTestId('formula-order')).toContainText('readings of beds first');
  await expect(cells(page,'index').nth(2)).toHaveText('0.75');
  await expect(model(page)).toContainText('wrong is not calculated: functions of a bed read its samples');
  await expect(model(page)).toContainText('No readings in this division: RHOB.');
  await model(page).getByRole('button',{name:'Take readings'}).click();
  await expect(cells(page,'phi').first()).toHaveText('3');
  await model(page).getByRole('button',{name:'Table of values',exact:true}).click();
  const table=chart(page,'Table of values · Curve calculation 1');
  await expect(table).toContainText('3 rows');
  await expect(table.getByRole('row').filter({hasText:'0.75'})).toContainText('GR');
  await object(page,'Curve calculation 1').click();
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  await expect(chart(page,'Depth plot · Curve calculation 1')).toContainText('One value for a bed, beds: 3.');
  // A curve by depth is read by the same beds.
  await create(page,'Curve calculation');
  await text(page).fill('twice = GR * 2');
  await expect(cells(page,'twice').first()).toHaveText('1,001');
  await object(page,'Curve calculation 1').click();
  await text(page).fill('index = (GR - 20) / 100\nhalf = twice / 2');
  await expect(model(page)).toContainText('No readings in this division: twice.');
  await model(page).getByRole('button',{name:'Take readings'}).click();
  // Its readings are its own: the value set by hand belongs to the other curve.
  await expect(cells(page,'half').first()).toHaveText('3');
  expect(Number(await cells(page,'half').nth(2).textContent())).toBeLessThan(92);
});

test('models take a declared line of a calculation, wait for it and refuse a circle',async({page})=>{
  // Python is downloaded from the CDN for the first calculation.
  test.setTimeout(150000);
  await open(page);
  await page.setViewportSize({width:1440,height:900});
  await create(page,'Curve calculation');
  await text(page).fill('clay = limit((GR - 20) / 100, 0, 1) * 100');
  await field(page,'Quantity: clay').selectOption('shale_volume_fraction');
  await field(page,'Unit: clay').selectOption('%');
  await create(page,'Density porosity');
  const source=field(page,'Shale volume from');
  await source.selectOption({label:'Calculation: clay · Curve calculation 1'});
  await field(page,'Rock').selectOption('sandstone');await field(page,'Fluid').selectOption('fresh');
  await field(page,'Shale density, g/cm³').fill('2.45');
  await field(page,'The values fit this interval').check();
  await expect(model(page)).toContainText('Effective porosity φe',{timeout:90000});
  const effective=()=>model(page).locator('.model-porosity tbody tr').nth(1).innerText(),before=await effective();
  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  await expect(chart(page,'Depth plot · Density porosity 1')).toContainText('clay');
  // A broken line stops the model and keeps its last result.
  await object(page,'Curve calculation 1').click();
  await text(page).fill('clay = limit((GR - 20) / 100, 0, 1) * (');
  await object(page,'Density porosity 1').click();
  await expect(model(page)).toContainText('The line of the calculation has no result.');
  await expect(model(page).getByText('Outdated',{exact:true})).toBeVisible();
  await object(page,'Curve calculation 1').click();
  await text(page).fill('clay = limit((GR - 20) / 200, 0, 1) * 100');
  await object(page,'Density porosity 1').click();
  await expect.poll(effective,{timeout:30000}).not.toBe(before);
  await expect(model(page).getByText('Outdated',{exact:true})).toHaveCount(0);
  // The calculation cannot read the model that reads it.
  await object(page,'Curve calculation 1').click();
  const option=field(page,'Curve: GR').locator('option',{hasText:'closes a circle'});
  await expect(option.first()).toBeDisabled();
  await reopenSession(page);
  await object(page,'Density porosity 1').click();
  await expect(source.locator('option:checked')).toHaveText('Calculation: clay · Curve calculation 1');
  await expect(model(page).getByText('Outdated',{exact:true})).toHaveCount(0);
});
