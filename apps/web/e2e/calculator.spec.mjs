import {expect,test} from '@playwright/test';
import {chosenFile,object,objectAction,openCatalog,openImport,replaceDialog,reopenSession,sessionDock} from './studio.mjs';

/** Synthetic well: 201 depths every half a metre. Density goes from 2.65 to 2.25 g/cm³ and is missing at ten depths. */
const row=i=>[(1000+i/2).toFixed(1),(20+i/2).toFixed(2),i>=50&&i<60?'-999.25':(2650-2*i).toFixed(1),(10+i).toFixed(2)];
const las=(name,density)=>['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null',`WELL. ${name} : well`,
  '~Curve','DEPT.M : Measured depth','GR.GAPI : Gamma ray',`${density}.K/M3 : Bulk density`,'RT.OHMM : Deep resistivity','~A',...Array.from({length:201},(_,i)=>row(i).join(' '))].join('\n');
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const text=page=>model(page).getByRole('textbox',{name:'Formulas'});
const result=(page,name)=>model(page).getByTestId('formula-results').locator('tbody tr').filter({has:page.getByRole('rowheader',{name,exact:true})});
const input=(page,name)=>model(page).getByLabel('Curve: '+name,{exact:true});
async function add(page,name,density='RHOB'){
  await page.locator('#local-import input[type=file]').setInputFiles({name:name+'.las',mimeType:'application/octet-stream',buffer:Buffer.from(las(name,density))});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
  await expect(object(page,name)).toBeVisible();
}
async function create(page){
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Curve calculation',exact:true}).click();
  await expect(text(page)).toBeVisible();
}
test.beforeEach(async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await add(page,'Well 1');
});

test('own formulas give curves for tracks, tables and export, and come back with the project',async({page})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await create(page);
  await text(page).fill('# density porosity\nphi = (2.65 - RHOB) / 1.65\nhalf = phi / 2');
  // The file is in kg/m³ and the formula is for g/cm³.
  await expect(input(page,'RHOB').locator('option:checked')).toHaveText('RHOB, K/M3');
  await model(page).getByLabel('Unit in the formula: RHOB').selectOption('g/cm³');
  const cells=name=>result(page,name).locator('.formula-number');
  await expect(cells('phi')).toHaveText(['191','0','0.2424','10','0']);
  await expect(cells('half')).toHaveText(['191','0','0.1212','10','0']);
  await model(page).getByLabel('Quantity: phi',{exact:true}).selectOption('porosity_fraction');
  await model(page).getByLabel('Unit: half',{exact:true}).fill('own');

  // A mistake is named with its place, and the other lines stay.
  await text(page).fill('phi = (2,65 - RHOB) / 1.65\nhalf = (GR / 2\nsafe = ln(GR - 30)');
  const errors=model(page).getByTestId('formula-errors');
  await expect(errors.getByRole('listitem')).toHaveText([/Line 1, place 9.*Write a decimal number with a point/,/Line 2, place 15.*closing bracket/]);
  await expect(result(page,'phi')).toHaveCount(0);
  await expect(cells('safe')).toHaveText(['180','-0.6931','4.5','0','21']);
  await errors.getByRole('button').nth(1).click();
  expect(await text(page).evaluate(area=>[document.activeElement===area,area.selectionStart])).toEqual([true,41]);
  await text(page).fill('phi = (2.65 - RHOB) / 1.65\nhalf = phi / 2\nsafe = ln(GR - 30)');
  // What was chosen for the lines and the input is still there.
  await expect(cells('phi')).toHaveText(['191','0','0.2424','10','0']);
  await expect(model(page).getByLabel('Quantity: phi',{exact:true})).toHaveValue('porosity_fraction');
  await expect(model(page).getByLabel('Unit: half',{exact:true})).toHaveValue('own');

  await model(page).getByRole('button',{name:'Depth plot',exact:true}).click();
  const plot=chart(page,'Depth plot · Curve calculation 1');
  await expect(plot).toContainText('Calculated by the model: Curve calculation 1');
  for(const name of ['RHOB','GR','phi','half','safe'])await expect(plot.locator('.track-legend').filter({hasText:name}).first()).toBeVisible();
  await model(page).getByRole('button',{name:'Table of values',exact:true}).click();
  const table=chart(page,'Table of values · Curve calculation 1');
  await expect(table.getByRole('columnheader',{name:/phi/})).toBeVisible();

  await replaceDialog(page);
  await objectAction(page,'Well 1','Export to LAS or CSV…');
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox',{name:/^phi/})).toBeChecked();
  await expect(dialog.getByRole('checkbox',{name:/^half \[own\]/})).toBeChecked();
  await dialog.getByRole('button',{name:/^Save/}).click();
  await expect(dialog).toHaveCount(0);
  expect((await chosenFile(page)).buffer.toString()).toMatch(/phi\s*\.\S* .*phi = \(2\.65 - RHOB\) \/ 1\.65/i);

  await text(page).fill('phi = (2.65 - RHOB) / 1.65\nhalf = phi / 2\nunfinished = (');
  await expect(errors.getByRole('listitem')).toHaveCount(1);
  await reopenSession(page);
  await object(page,'Curve calculation 1').click();
  await expect(text(page)).toHaveValue('phi = (2.65 - RHOB) / 1.65\nhalf = phi / 2\nunfinished = (');
  await expect(cells('phi')).toHaveText(['191','0','0.2424','10','0']);
  await expect(model(page).getByLabel('Unit in the formula: RHOB')).toHaveValue('g/cm³');
  await object(page,'Depth plot · Curve calculation 1').click();
  await expect(plot.locator('.track-legend').filter({hasText:'phi'}).first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('a calculation reads another one, a circle is refused, and a deletion is undone',async({page})=>{
  await create(page);
  await text(page).fill('a = GR * 2');
  await expect(result(page,'a')).toBeVisible();
  await create(page);
  // The only curve of this name belongs to the other calculation.
  await text(page).fill('b = a + 1');
  await expect(input(page,'a').locator('option:checked')).toHaveText('a');
  await expect(result(page,'b').locator('.formula-number').nth(2)).toHaveText('241');
  await object(page,'Curve calculation 1').click();
  await text(page).fill('a = GR * b');
  const own=input(page,'b').locator('option').filter({hasText:/^b/});
  await expect(own).toBeDisabled();
  await expect(own).toContainText('closes a circle: Curve calculation 1 → Curve calculation 2 → Curve calculation 1');
  await expect(model(page)).toContainText('a waits for: b.');
  await text(page).fill('a = GR * 3');
  await object(page,'Curve calculation 2').click();
  await expect(result(page,'b').locator('.formula-number').nth(2)).toHaveText('361');
  const messages=[];page.on('dialog',dialog=>{messages.push(dialog.message());void dialog.accept();});
  await objectAction(page,'Curve calculation 1','Delete');
  expect(messages.join()).toContain('Curve calculation 2');
  await expect(model(page)).toContainText('The chosen source is gone. Choose another one.');
  await page.locator('.object-undo').getByRole('button',{name:'Undo'}).click();
  await expect(result(page,'b').locator('.formula-number').nth(2)).toHaveText('361');
});

test('the curve is put at the cursor, a look-alike name is offered, and another well finds its curves',async({page})=>{
  await openImport(page);
  await add(page,'Well 2');
  await create(page);
  const file=model(page).getByRole('combobox',{name:/^File/});
  await file.selectOption({label:'Well 1'});
  await text(page).fill('a = 2 * ');
  await model(page).getByLabel('Insert a curve').selectOption({label:'RT, OHMM'});
  await expect(text(page)).toHaveValue('a = 2 * RT');
  await expect(text(page)).toBeFocused();
  await page.keyboard.type(' + gr');
  await expect(model(page)).toContainText('There is no curve gr, but there is GR.');
  await model(page).getByRole('button',{name:'Take GR'}).click();
  await expect(result(page,'a').locator('.formula-number').nth(0)).toHaveText('201');
  await file.selectOption({label:'Well 2'});
  await expect(input(page,'RT').locator('option:checked')).toHaveText('RT, OHMM');
  await expect(result(page,'a').locator('.formula-number').nth(0)).toHaveText('201');
});

test('a formula repeats the shale volume of the catalog and follows the model',async({page})=>{
  test.setTimeout(150000);
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Shale volume',exact:true}).click();
  await model(page).getByLabel('Clean line, gAPI',{exact:true}).fill('30');
  await model(page).getByLabel('Shale line, gAPI',{exact:true}).fill('110');
  await model(page).getByLabel('The lines fit this interval').check();
  await expect(model(page).getByRole('button',{name:'Depth plot',exact:true})).toBeEnabled({timeout:90000});
  await create(page);
  await text(page).fill('own = limit((GR - 30) / 80, 0, 1)\ndifference = abs(own - Vsh)');
  await expect(input(page,'Vsh').locator('option:checked')).toContainText('Vsh');
  const largest=()=>result(page,'difference').locator('.formula-number').nth(2).textContent();
  expect(Number(await largest())).toBeLessThan(1e-6);
  await object(page,'Shale volume 1').click();
  await model(page).getByLabel('Shale line, gAPI',{exact:true}).fill('120');
  await model(page).getByLabel('The lines fit this interval').check();
  await expect(model(page).getByText('Outdated')).toHaveCount(0,{timeout:30000});
  await object(page,'Curve calculation 1').click();
  await expect.poll(async()=>Number(await largest()),{timeout:30000}).toBeGreaterThan(.1);
});
