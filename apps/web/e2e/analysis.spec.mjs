import {expect,test} from '@playwright/test';

const nav=page=>page.getByRole('navigation',{name:'Modules'});
/** Adds a table with declared quantities. `columns` maps a header to its quantity and unit. */
async function addTable(page,name,text,columns){
  if(!page.url().endsWith('/import'))await (page.url()==='about:blank'?page.goto('/import'):nav(page).getByRole('link',{name:'Import',exact:true}).click());
  const importer=page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(text)});
  const preview=importer.getByTestId('active-import-preview');
  for(const [header,[quantity,unit]] of Object.entries(columns)){
    await preview.getByLabel(header+' quantity',{exact:true}).selectOption(quantity);
    await preview.getByLabel(header+' source unit',{exact:true}).selectOption(unit);
  }
  await importer.getByRole('button',{name:'Add table only',exact:true}).click();
}
async function openWorkspace(page,name){
  await nav(page).getByRole('link',{name:'Workspace',exact:true}).click();
  if(name)await page.getByLabel('Workspace dataset').selectOption({label:name+' (Local)'});
  return page.getByTestId('dock-workspace');
}
async function addTab(page,kind){
  await page.getByTestId('dock-workspace').getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:kind,exact:true}).click();
}
const percent='phi;depth;well\n20;2400;A\n25;2500;A\n30;2500;B',units={phi:['porosity_fraction','%'],depth:['depth_m','m']};

test('subsets filter one source and a comparison overlays mixed units across imports',async({page})=>{
  await page.setViewportSize({width:1500,height:1000});
  await addTable(page,'percent.csv',percent,units);
  await addTable(page,'fraction.csv','phi;depth;well\n0.25;2500;C',{phi:['porosity_fraction','fraction'],depth:['depth_m','m']});
  const dock=await openWorkspace(page,'percent.csv'),chart=dock.getByTestId('dock-panel-crossplot');
  const editor=dock.getByRole('form',{name:'New subset'});
  await chart.getByLabel('Data',{exact:true}).selectOption({label:'New subset…'});
  for(const [name,start,end] of [['Lower',2400,2500],['Upper',2500,2600]]){
    if(name==='Upper')await dock.getByRole('button',{name:'New subset',exact:true}).click();
    await editor.getByLabel('Subset name').fill(name);
    await editor.getByLabel('Filter field').selectOption({label:'depth [m]'});
    await editor.getByLabel('Operator').selectOption('range');
    await editor.getByLabel('Lower bound',{exact:true}).fill(String(end));
    await editor.getByLabel('Upper bound',{exact:true}).fill(String(start));
    await editor.getByRole('button',{name:'Create subset'}).click();
    await expect(editor.getByRole('alert')).toContainText('ascending order');
    await editor.getByLabel('Lower bound',{exact:true}).fill(String(start));
    await editor.getByLabel('Upper bound',{exact:true}).fill(String(end));
    await editor.getByRole('button',{name:'Add filter'}).click();
    await editor.getByLabel('Filter field').last().selectOption({label:'well'});
    await editor.getByLabel('Operator').last().selectOption('category');
    await editor.getByLabel('Values (select one or more)').selectOption('A');
    await expect(editor.getByRole('status')).toContainText('1 of 3 records');
    await editor.getByRole('button',{name:'Create subset'}).click();
    // A subset requested by a chart is applied to it, and the editor makes room for the chart.
    if(name==='Lower'){
      await expect(chart.getByText('1 valid pairs; 0 excluded; 1 plotted.')).toBeVisible();
      await expect(dock.getByRole('list',{name:'Subsets'})).toBeHidden();
      await dock.locator('details.workspace-subsets > summary').click();
    }
  }
  await expect(dock.getByRole('list',{name:'Subsets'}).getByRole('listitem')).toHaveCount(2);
  await expect(chart.getByText('1 valid pairs; 0 excluded; 1 plotted.')).toBeVisible();

  const add=chart.getByLabel('Add series');
  await add.selectOption({label:'Upper'});
  await expect(chart.getByText('2 series',{exact:true})).toBeVisible();
  await expect(chart.getByRole('img',{name:'Crossplot of phi [%] and depth [m]'})).toBeVisible();
  await add.selectOption({index:await add.locator('option').count()-1});
  await expect(chart.getByText('3 series',{exact:true})).toBeVisible();
  const series=chart.getByRole('list',{name:'Compared series'});
  await expect(series.getByRole('listitem')).toHaveText([/Lower.*points: 1/,/Upper.*points: 1/,/fraction\.csv.*X: phi.*Y: depth.*points: 1/]);
  await expect(chart.getByRole('img',{name:'Crossplot of Porosity [%] and Depth [m]'})).toBeVisible();
  await page.screenshot({path:'test-results/analysis-comparison.png'});

  await page.getByLabel('Unit system').selectOption('us');
  await expect(chart.getByRole('img',{name:'Crossplot of Porosity [%] and Depth [ft]'})).toBeVisible();
  await expect(dock.getByRole('list',{name:'Subsets'}).getByRole('listitem').first()).toContainText('1 of 3 records');
  // A unit chosen on the axis outlives the unit system and the language.
  const inspector=dock.getByRole('complementary',{name:'Chart settings'});
  await inspector.getByRole('button',{name:'Restore chart settings'}).click();
  await inspector.getByLabel('Y · Display unit').selectOption('m');
  for(const system of ['metric','us']){
    await page.getByLabel('Unit system').selectOption(system);
    await expect(chart.getByRole('img',{name:'Crossplot of Porosity [%] and Depth [m]'})).toBeVisible();
  }
  await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
  await nav(page).getByRole('link',{name:'Open Data'}).click();
  await page.goBack();
  await expect(chart.getByText('3 series',{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Language'}).selectOption('ru');
  await expect(chart.getByRole('list',{name:'Сравниваемые ряды'}).getByRole('listitem')).toHaveCount(3);
  await page.screenshot({path:'test-results/analysis-comparison-ru.png'});
  await page.getByRole('combobox',{name:'Язык'}).selectOption('en');

  page.once('dialog',dialog=>{expect(dialog.message()).toContain('Tabs that use “Lower”: 1');void dialog.accept();});
  await dock.getByRole('button',{name:'Delete subset Lower'}).click();
  await expect(series.getByRole('listitem')).toHaveCount(3);
  await expect(chart.getByLabel('Data',{exact:true})).toHaveValue('');
  await chart.getByRole('button',{name:'Remove series Upper'}).click();
  await chart.getByRole('button',{name:'Remove series fraction.csv'}).click();
  await expect(chart.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
});

test('series keep their source through ambiguous fields, swapped axes, a separate window and the limit',async({page})=>{
  await page.setViewportSize({width:1500,height:1000});
  await addTable(page,'base.csv','phi;p\n20;1\n30;2',{phi:['porosity_fraction','%'],p:['pressure_pa','bar']});
  await addTable(page,'two.csv','phi_core;phi_log;p\n0.21;0.29;14.5037738',{phi_core:['porosity_fraction','fraction'],phi_log:['porosity_fraction','fraction'],p:['pressure_pa','psi']});
  await addTable(page,'unknown.csv','phi;p\n10;1',{});
  const dock=await openWorkspace(page,'base.csv'),chart=dock.getByTestId('dock-panel-crossplot');
  const add=chart.getByLabel('Add series'),series=chart.getByRole('list',{name:'Compared series'});
  await add.selectOption(await add.locator('optgroup[label="two.csv"] option').first().getAttribute('value'));
  const two=series.getByRole('listitem').filter({hasText:'two.csv'});
  await expect(two).toContainText('points: 0');
  await two.getByRole('combobox').selectOption({label:'phi_log'});
  await expect(two).toContainText('points: 1');
  await expect(chart.getByText('3 valid pairs; 0 excluded; 3 plotted.')).toBeVisible();
  await add.selectOption(await add.locator('optgroup[label="unknown.csv"] option').first().getAttribute('value'));
  await expect(series.getByRole('listitem').filter({hasText:'unknown.csv'})).toContainText('Quantities and units');
  await chart.getByRole('button',{name:'Remove series unknown.csv'}).click();

  const inspector=dock.getByRole('complementary',{name:'Chart settings'});
  await inspector.getByRole('button',{name:'Restore chart settings'}).click();
  await inspector.getByRole('button',{name:'Swap X and Y'}).click();
  await expect(chart.getByRole('combobox',{name:'X axis'}).locator('option:checked')).toContainText('p');
  await expect(two).toContainText('points: 1');
  const pending=page.waitForEvent('popup');
  await dock.getByRole('button',{name:/Open in separate window/}).first().click();
  const popup=await pending;
  await expect(popup.getByRole('img',{name:/Crossplot of/}).locator('canvas').first()).toBeVisible();
  await popup.close();
  await expect(chart.getByRole('img',{name:/Crossplot of/}).locator('canvas').first()).toBeVisible();
  await expect(series.getByRole('listitem')).toHaveCount(2);

  await dock.locator('details.workspace-subsets > summary').click();
  await dock.getByRole('button',{name:'New subset',exact:true}).click();
  await dock.getByRole('button',{name:'Create subset'}).click();
  for(let index=0;index<22;index++){
    await dock.getByRole('button',{name:/^Duplicate subset/}).first().click();
    await dock.getByLabel('Subset name').fill('Copy '+index);
    await dock.getByRole('button',{name:'Create subset'}).click();
  }
  for(let count=3;count<=24;count++){
    await add.selectOption({index:1});
    await expect(series.getByRole('listitem')).toHaveCount(count);
  }
  await expect(add).toBeDisabled();
  await expect(chart.getByText('24 series',{exact:true})).toBeVisible();
});

test('a histogram follows the selection inside its subset and a table filter becomes a subset',async({page})=>{
  await page.setViewportSize({width:1500,height:1000});
  await addTable(page,'percent.csv',percent,units);
  const dock=await openWorkspace(page);
  await addTab(page,'Table');
  const table=dock.getByTestId('dock-panel-table');
  await table.getByRole('checkbox',{name:'Select source row 1',exact:true}).check();
  await table.getByRole('checkbox',{name:'Select source row 3',exact:true}).check();
  await addTab(page,'Histogram');
  const histogram=dock.getByTestId('dock-panel-histogram');
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('All rows of this panel: 3');
  await histogram.getByLabel('Follow selection').check();
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('Selected rows: 2');
  await histogram.getByLabel('Data',{exact:true}).selectOption({label:'New subset…'});
  const editor=dock.getByRole('form',{name:'New subset'});
  await editor.getByLabel('Subset name').fill('Well A');
  await editor.getByLabel('Filter field').selectOption({label:'well'});
  await editor.getByLabel('Operator').selectOption('category');
  await editor.getByLabel('Values (select one or more)').selectOption('A');
  await editor.getByRole('button',{name:'Create subset'}).click();
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('Selected rows: 1');
  await histogram.getByLabel('Follow selection').uncheck();
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('All rows of this panel: 2');

  const tab=name=>dock.locator('.dv-default-tab,.dv-tab').filter({hasText:name}).first();
  await tab('Table 2').click();
  await table.getByRole('button',{name:/^Filters/}).click();
  await table.getByRole('button',{name:'Add filter'}).click();
  await table.getByLabel('Filter field').selectOption({label:'depth'});
  await table.getByLabel('Operator').selectOption('gte');
  await table.getByLabel('Number',{exact:true}).fill('2500');
  await table.getByRole('button',{name:'Apply filters'}).click();
  await table.getByRole('button',{name:'Save filters as subset'}).click();
  await expect(editor.getByRole('status')).toContainText('2 of 3 records');
  await editor.getByLabel('Subset name').fill('Deep');
  await page.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);
  await tab('Histogram 3').click();
  await histogram.getByLabel('Data',{exact:true}).selectOption({label:'Deep'});
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('All rows of this panel: 2');

  // Two charts keep different subsets, and an empty selection returns every row of the panel.
  await tab('Crossplot 1').click();
  const chart=dock.getByTestId('dock-panel-crossplot');
  await chart.getByLabel('Data',{exact:true}).selectOption({label:'Well A'});
  await expect(chart.getByText('2 valid pairs; 0 excluded; 2 plotted.')).toBeVisible();
  await tab('Table 2').click();
  await table.getByRole('button',{name:'Clear filters'}).click();
  for(const row of [1,3])await table.getByRole('checkbox',{name:'Select source row '+row,exact:true}).uncheck();
  await tab('Histogram 3').click();
  await expect(histogram.getByLabel('Data',{exact:true}).locator('option:checked')).toHaveText('Deep');
  await histogram.getByLabel('Follow selection').check();
  await expect(histogram.getByTestId('histogram-scope')).toHaveText('All rows of this panel: 2');
});
