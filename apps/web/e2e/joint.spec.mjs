import {expect,test} from '@playwright/test';
import {chosenFile,object,openCatalog,openFile,openImport,replaceDialog,saveSession,sessionDock} from './studio.mjs';

// Python is downloaded from the CDN for the first calculation.
test.describe.configure({timeout:150000});
/** Synthetic well: 1001 depths every 0.1 m. Shale 0–60%, pores 5–30%, rock is sandstone. From 1080 m it is limestone. Ten density readings are missing. */
const mix=(i,rock)=>{const shale=.3-.3*Math.cos(i/60),pores=(1-shale)*(.2+.1*Math.sin(i/25)),clean=1-shale-pores,[gr,rho,dt]=rock;
  return {gr:clean*gr+shale*140,rho:clean*rho+shale*2.5+pores,nphi:shale*.35+pores,dt:clean*dt+shale*100+pores*189,rt:1/(pores**2*.5**2/.1+shale*.5/4)};};
const las=['~Version','VERS. 2.0 : version','WRAP. NO : one line','~Well','NULL. -999.25 : null','WELL. Synthetic 1 : well',
  '~Curve','DEPT.M : Measured depth','GR.GAPI : Gamma ray','RHOB.G/CC : Bulk density','NPHI.V/V : Neutron porosity','DT.US/F : Compressional slowness','RT.OHMM : Deep resistivity','~A',
  ...Array.from({length:1001},(_,i)=>{const {gr,rho,nphi,dt,rt}=mix(i,i<800?[20,2.65,55.5]:[20,3.1,40]);return [(1000+i/10).toFixed(1),gr.toFixed(3),i>=500&&i<510?'-999.25':rho.toFixed(4),nphi.toFixed(4),dt.toFixed(3),rt.toFixed(4)].join(' ');})].join('\n');
const gamma='~Version\nVERS. 2.0 : version\nWRAP. NO : one line\n~Well\nNULL. -999.25 : null\nWELL. Gamma only : well\n~Curve\nDEPT.M : Depth\nGR.GAPI : Gamma ray\n~A\n1000 20\n1001 30\n1002 40';
const name='Joint log interpretation 1';
const model=page=>sessionDock(page).getByTestId('dock-panel-model').filter({visible:true});
const chart=(page,name)=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
const share=(page,row,column)=>model(page).locator('.model-volumes tbody tr').filter({hasText:row}).first().locator('td').nth(column),median=(page,row)=>share(page,row,1);
async function add(page,file,text){
  await page.locator('#local-import input[type=file]').setInputFiles({name:file,mimeType:'application/octet-stream',buffer:Buffer.from(text)});
  await page.getByTestId('las-import').getByRole('button',{name:'Add and open the logs'}).click();
}
async function start(page){
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await add(page,'well.las',las);
  await expect(object(page,'Synthetic 1')).toBeVisible();
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Joint log interpretation',exact:true}).click();
  await expect(model(page).getByRole('heading',{name,exact:true})).toBeVisible();
}
async function fill(page){
  const field=name=>model(page).getByLabel(name,{exact:true});
  await field('Rock: usual values').selectOption('sandstone');
  await field('Fluid: usual values').selectOption('fresh');
  for(const [name,value] of [['Rock: Gamma ray','20'],['Rock: Neutron porosity','0'],['Shale: Gamma ray','140'],['Shale: Density','2.5'],['Shale: Neutron porosity','0.35'],['Shale: Slowness','100'],['Water resistivity Rw, Ω·m','0.1'],['Shale resistivity, Ω·m','4']])await field(name).fill(value);
  await field('The values fit this interval').check();
  await expect(model(page).locator('.model-volumes tbody tr')).toHaveCount(4,{timeout:60000});
}

test('volumes and saturation come from all logs, and the plots come back with the project',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await start(page);
  const own=model(page),field=name=>own.getByLabel(name,{exact:true});
  for(const [log,curve] of [['Gamma ray','GR, GAPI'],['Density','RHOB, G/CC'],['Neutron porosity','NPHI, V/V'],['Slowness','DT, US/F']])await expect(field('Curve: '+log).locator('option:checked')).toHaveText(curve);
  await expect(own).toContainText('Enter the properties of rock, shale and fluid.');
  await field('Interval to, m').fill('1079');
  await fill(page);
  await expect(median(page,'Water saturation')).toHaveText('50%');
  await expect(own.getByTestId('joint-misfit')).toContainText('Large misfit: 0 depths');
  await expect(own.getByTestId('model-excluded')).toContainText('no density reading — 10');
  await expect(own).toContainText('±6.5%');

  // Below 1080 m the rock is another one, and the logs say so.
  await field('Interval from, m').fill('1080');await field('Interval to, m').fill('1100');
  await expect(field('The values fit this interval')).not.toBeChecked();
  await field('The values fit this interval').check();
  await expect(own.getByTestId('joint-misfit')).toContainText('the interval holds another mineral',{timeout:30000});
  await field('Interval from, m').fill('');await field('Interval to, m').fill('1079');
  await field('The values fit this interval').check();
  await expect(own.getByTestId('joint-misfit')).toContainText('Large misfit: 0 depths',{timeout:30000});

  // Two logs leave nothing to check.
  await field('Curve: Slowness').selectOption('0');await field('Curve: Neutron porosity').selectOption('0');
  await expect(own).toContainText('nothing is left to check them');
  await field('The values fit this interval').check();
  await expect(own).toContainText('There is no spare log',{timeout:30000});
  await field('Curve: Slowness').selectOption({label:'DT, US/F'});await field('Curve: Neutron porosity').selectOption({label:'NPHI, V/V'});
  await field('The values fit this interval').check();
  await expect(own.getByTestId('joint-misfit')).toBeVisible({timeout:30000});

  // With too high a resistivity of water saturation passes 100%, and the limit moves porosity instead.
  const porosity=parseFloat(await median(page,'Effective porosity').textContent());
  await field('Water resistivity Rw, Ω·m').fill('0.6');
  await expect(own).toContainText('Above 100%:',{timeout:30000});
  expect(parseFloat(await median(page,'Effective porosity').textContent())).toBe(porosity);
  await field('Saturation is not above 100%, and porosity follows it').check();
  await expect(own.getByTestId('joint-limited')).toBeVisible({timeout:30000});
  await expect(own).not.toContainText('Above 100%:');
  // Clean rock holds most of the pores, so the limit moves the upper end.
  expect(parseFloat(await share(page,'Effective porosity',2).textContent())).toBeGreaterThan(parseFloat(await share(page,'without the limit',2).textContent())+1);
  expect(parseFloat(await median(page,'without the limit').textContent())).toBe(porosity);

  await own.getByRole('button',{name:'Theory',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('What is made the smallest');
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).last().click();
  for(const [button,texts] of [['Plot of volumes',['VSH','VROCK','PHIE','Sw','MISFIT']],['Measured and calculated',['RHOB_CALC','NPHI_CALC','GR_CALC','DT_CALC','MISFIT']],['Table of values',['Density, calculated','791 rows']]]){
    await object(page,name).click();
    await own.getByRole('button',{name:button,exact:true}).click();
    for(const text of texts)await expect(chart(page,button+' · '+name)).toContainText(text);
  }
  await saveSession(page);
  const saved=await chosenFile(page);

  // Results are read from the file, so the other computer needs no Python to show them.
  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,name).click({timeout:30000});
  await expect(model(next).getByTestId('joint-limited')).toBeVisible();
  await expect(model(next).getByText('Outdated',{exact:true})).toHaveCount(0);
  expect(parseFloat(await median(next,'without the limit').textContent())).toBe(porosity);
  await object(next,'Measured and calculated · '+name).click();
  await expect(chart(next,'Measured and calculated · '+name)).toContainText('RHOB_CALC');
  await other.close();
  expect(problems).toEqual([]);
});

test('a file with gamma ray only is not enough',async({page})=>{
  await start(page);
  await openImport(page);
  await add(page,'gamma.las',gamma);
  await object(page,name).click();
  const own=model(page);
  await own.getByRole('combobox',{name:'Well logs'}).selectOption({label:'Gamma only'});
  await expect(own).toContainText('The model needs at least two logs');
  await expect(own.getByLabel('Curve: Density',{exact:true})).toBeDisabled();
  await expect(own.getByRole('button',{name:'Plot of volumes',exact:true})).toBeDisabled();
});

/** Sandstone with potassium feldspar: 501 depths every 0.2 m. */
const volumes=i=>{const shale=.2-.2*Math.cos(i/40),pores=(1-shale)*.2,feldspar=(1-shale-pores)*(.2+.2*Math.sin(i/30));return {shale,pores,feldspar,quartz:1-shale-pores-feldspar};};
const arkose=las.slice(0,las.indexOf('~A')).replace('Synthetic 1','Arkose 1')+'~A\n'+Array.from({length:501},(_,i)=>{const {shale,pores,feldspar,quartz}=volumes(i);
  return [(1000+i/5).toFixed(1),quartz*20+feldspar*220+shale*140,quartz*2.65+feldspar*2.52+shale*2.5+pores,shale*.35+pores,quartz*55.5+feldspar*69+shale*100+pores*189,1/(pores**2*.25/.1+shale*.5/4)].map(value=>Number(value).toFixed(4)).join(' ');}).join('\n');
/** Core is one percentage point below the well. The last sample is below the log. */
const core='Well;Depth (m);Porosity (%)\n'+[100,200,300].map(i=>`S-1;${1000+i/5};${(volumes(i).pores*100-1).toFixed(2)}`).join('\n')+'\nS-1;1300;20';

test('the second mineral explains feldspar, every log is predicted, and the chain and core stand beside',async({page,browser})=>{
  const problems=[];page.on('pageerror',error=>problems.push(error.message));
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/import');
  await replaceDialog(page);
  await add(page,'arkose.las',arkose);
  await expect(object(page,'Arkose 1')).toBeVisible();
  await openImport(page);
  const importer=page.locator('#local-import');
  await importer.locator('input[type=file]').setInputFiles({name:'core.csv',mimeType:'text/csv',buffer:Buffer.from(core)});
  for(const [name,quantity,unit] of [['Depth (m)','depth_m','m'],['Porosity (%)','porosity_fraction','%']]){
    await importer.getByLabel(name+' quantity').selectOption(quantity);
    await importer.getByLabel(name+' source unit').selectOption(unit);
  }
  await importer.getByRole('button',{name:'Confirm and build chart'}).click();
  await expect(object(page,'core.csv')).toBeVisible();
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Joint log interpretation',exact:true}).click();
  const own=model(page),field=name=>own.getByLabel(name,{exact:true}),button=name=>own.getByRole('button',{name,exact:true});
  await fill(page);
  // One rock takes feldspar for shale.
  await expect(own.getByTestId('joint-misfit')).toContainText('the interval holds another mineral',{timeout:30000});
  const wrong=parseFloat(await median(page,'Shale volume').textContent());
  await field('Second mineral').selectOption({label:'Potassium feldspar'});
  await expect(field('Second mineral: Gamma ray')).toHaveValue('220');
  await expect(own).toContainText('Enter the properties of the second mineral.');
  await field('Second mineral: Neutron porosity').fill('0');
  await field('The values fit this interval').check();
  await expect(own.locator('.model-volumes tbody tr')).toHaveCount(5,{timeout:30000});
  await expect(own.getByTestId('joint-misfit')).toContainText('Large misfit: 0 depths');
  expect(parseFloat(await median(page,'Shale volume').textContent())).toBeLessThan(wrong-3);
  await expect(own.getByTestId('joint-mineral')).toContainText('±');

  await expect(button('Each log without itself')).toBeDisabled();
  await field('Predict each log from the others').check();
  await expect(own.getByTestId('joint-checks').locator('tbody tr')).toHaveCount(4,{timeout:30000});
  // Without one more log nothing is spare.
  await field('Curve: Slowness').selectOption('0');
  await expect(field('Predict each log from the others')).toBeDisabled();
  await expect(own).toContainText('Three logs are enough for two minerals');
  await field('Curve: Slowness').selectOption({label:'DT, US/F'});
  await field('The values fit this interval').check();
  await expect(own.getByText('Outdated',{exact:true})).toHaveCount(0,{timeout:30000});

  await expect(button('Porosity and core')).toBeDisabled();
  await button('Choose core').click();
  await own.getByLabel('Well in the core dataset').selectOption('S-1');
  await button('Confirm and show core').click();
  await expect(own.getByTestId('core-comparison')).toContainText('Compared core points: 3. Effective porosity minus core: median +1,');
  await expect(own).toContainText('Not compared: 1 outside the interval');
  for(const [name,texts] of [['Porosity and core',['3 rows']],['Plot of volumes',['VMIN2','PHIE','4 core points']],['Each log without itself',['RHOB_PRED','DT_PRED']],['Table of values',['Second mineral','Density, predicted']]]){
    await object(page,'Joint log interpretation 1').click();
    await button(name).click();
    for(const text of texts)await expect(chart(page,name+' · Joint log interpretation 1')).toContainText(text);
  }

  await object(page,'Joint log interpretation 1').click();
  await expect(own).toContainText('Create a calculation chain for the same file');
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Log interpretation',exact:true}).click();
  const panel=name=>sessionDock(page).locator(`.dock-panel[aria-label="${name}"]`).filter({visible:true});
  for(const [step,title,values] of [['Shale volume','Shale volume 1',{'Clean line, gAPI':'20','Shale line, gAPI':'140'}],['Porosity','Density porosity 1',{'Matrix density, g/cm³':'2.65','Fluid density, g/cm³':'1','Shale density, g/cm³':'2.5'}],['Water saturation','Water saturation 1',{'Water resistivity Rw, Ω·m':'0.1'}]]){
    const block=panel('Log interpretation 1').getByRole('group',{name:step,exact:true});
    await block.getByRole('button',{name:'Open the model: '+step}).click();
    for(const [label,value] of Object.entries(values))await panel(title).getByLabel(label,{exact:true}).fill(value);
    await object(page,'Log interpretation 1').click();
    await block.getByRole('checkbox',{name:/^The values fit/}).check();
  }
  await expect(panel('Log interpretation 1').locator('.chain-result tbody tr')).toHaveCount(3,{timeout:60000});
  await object(page,'Joint log interpretation 1').click();
  await button('Log interpretation 1').click();
  const beside=chart(page,'With the chain · Joint log interpretation 1');
  for(const text of ['VSH','PHIE','Sw Log interpretation 1','MISFIT'])await expect(beside).toContainText(text);
  await saveSession(page);
  const saved=await chosenFile(page);

  const other=await browser.newContext(),next=await other.newPage();
  await other.route('**/pyodide.mjs',route=>route.abort());
  await next.setViewportSize({width:1440,height:900});
  await next.goto('/import');
  await expect(next.getByRole('button',{name:'Open project',exact:true})).toBeEnabled({timeout:30000});
  await openFile(next,saved);
  await object(next,'Joint log interpretation 1').click({timeout:30000});
  await expect(model(next).getByTestId('joint-checks').locator('tbody tr')).toHaveCount(4);
  await expect(model(next).getByTestId('core-comparison')).toContainText('Compared core points: 3.');
  await expect(model(next).getByText('Outdated',{exact:true})).toHaveCount(0);
  await object(next,'With the chain · Joint log interpretation 1').click();
  await expect(chart(next,'With the chain · Joint log interpretation 1')).toContainText('Sw Log interpretation 1');
  await other.close();
  expect(problems).toEqual([]);
});
