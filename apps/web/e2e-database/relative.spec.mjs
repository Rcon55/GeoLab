import {test,expect} from '@playwright/test';
import {object,openCatalog,sessionDock} from '../e2e/studio.mjs';

test.describe.configure({timeout:120000});
test('relative permeability of a published dataset is fitted for every branch',async({page})=>{
  const base={dataset_id:'kr-fixture',version:'1'};
  const release={...base,title:'Kr fixture',publisher:'Fixture',source_url:'https://example.org/source',license_id:'Test terms',license_url:'https://example.org/terms',attribution:'Synthetic fixture',published_at:'2027-01-02'};
  const samples=[{...base,sample_id:'a',well_id:'w',original_sample_label:'Plug A'}],experiments=[{...base,experiment_id:'e',sample_id:'a',analysis_type:'steady_state',original_experiment_label:'SS 1'}];
  const results=[['drainage',2],['imbibition',3]].flatMap(([branch,exponent])=>[0,.2,.4,.6,.8,1].flatMap((share,index)=>[['saturation','gas',share*.6],['relative_permeability','gas',.4*share**exponent],['relative_permeability','water',(1-share)**4]].map(([property_code,phase,value])=>
    ({...base,sample_id:'a',experiment_id:'e',series_id:[property_code,phase,branch].join('-'),step_id:branch+index,step_index:index,replicate_index:0,branch,property_code,unit_code:'1',method_code:'steady_state',phase,origin:'measured',quality_flag:'accepted',value,source_locator:'fixture!'+index}))));
  const data={samples,experiments,results,conditions:[],fluids:[]};
  await page.route('https://fixture.supabase.co/rest/v1/**',async route=>{
    const url=new URL(route.request().url()),section=url.searchParams.get('section')?.slice(3);
    if(url.pathname.endsWith('geolab_public_dataset_profiles'))return route.fulfill({json:[]});
    if(url.pathname.endsWith('geolab_published_catalog'))return route.fulfill({json:[release]});
    return route.fulfill({json:section?[{page:0,records:data[section]}]:Object.entries(data).map(([section,records])=>({section,page:0,row_count:records.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button',{name:'Load published catalog'}).click();
  await page.getByRole('button',{name:'Add public dataset'}).click();
  await expect(object(page,'Kr fixture · 1')).toBeVisible();
  await openCatalog(page);
  await page.getByRole('button',{name:'Create: Relative permeability by Corey',exact:true}).click();
  const own=sessionDock(page).getByTestId('dock-panel-model').filter({visible:true}),field=name=>own.getByLabel(name,{exact:true});
  await field('Pair of phases').selectOption('water-gas');
  await field('Saturation in the data').selectOption('2');
  await field('Values are divided by').selectOption('effective');
  await own.getByRole('button',{name:'Take all from the last points'}).click();
  await field('The phases and the end points fit my data').check();
  const curves=own.locator('.model-relative tbody tr');
  await expect(curves).toHaveCount(4,{timeout:60000});
  expect(await curves.evaluateAll(rows=>rows.map(row=>[row.children[0].textContent,row.children[1].textContent,row.children[2].textContent].join('|')).sort())).toEqual(
    ['Plug A · drainage|Gas|2','Plug A · drainage|Water|4','Plug A · imbibition|Gas|3','Plug A · imbibition|Water|4']);
  await own.getByRole('button',{name:'Relative permeability',exact:true}).click();
  await expect(sessionDock(page).locator('.dock-panel[aria-label="Relative permeability · Relative permeability by Corey 1"]').getByRole('img').locator('canvas').first()).toBeVisible();
});
