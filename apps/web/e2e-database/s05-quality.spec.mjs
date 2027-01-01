import {test,expect} from '@playwright/test';

test('names a suspected double reading and a step order that contradicts the branch',async({page})=>{
  const id={dataset_id:'curves',version:'1'};
  const experiment=(sample_id,experiment_id)=>({...id,sample_id,experiment_id,analysis_type:'micp'});
  const curve=(sample,run,branch,points)=>points.flatMap(([pressure,saturation],i)=>[
    ['capillary_pressure',pressure,'Pa'],['saturation',saturation,'1'],
  ].map(([name,value,unit_code])=>({...experiment(sample,run),branch,cycle_index:null,replicate_index:0,
    series_id:name,step_id:String(i),step_index:i,property_code:name,value,unit_code,method_code:'micp',
    quality_flag:'unreviewed',origin:'measured',source_locator:run+'!'+(name==='saturation'?'D':'A')+(i+1)})));
  const ladder=[[100,.9],[200,.8],[300,.7],[400,.6],[500,.5]];
  const data={samples:['A','B'].map(sample_id=>({...id,sample_id,original_sample_label:sample_id})),
    experiments:[experiment('A','summary'),experiment('A','detail'),experiment('B','imbibition')],
    results:[...curve('A','summary','unknown',ladder),...curve('A','detail','unknown',ladder),
      ...curve('B','imbibition','imbibition',ladder.slice(0,3))],conditions:[],fluids:[]};
  await page.route('https://fixture.supabase.co/rest/v1/**',route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith('geolab_public_dataset_profiles'))return route.fulfill({json:[]});
    if(url.pathname.endsWith('geolab_published_catalog'))return route.fulfill({json:[{...id,title:'Curves',
      publisher:'Fixture',source_url:'https://example.org/s',license_id:'Test',license_url:'https://example.org/l',
      attribution:'Fixture',published_at:'2026-12-12'}]});
    const section=url.searchParams.get('section')?.slice(3);
    return route.fulfill({json:section?[{page:0,records:data[section]}]:
      Object.entries(data).map(([name,records])=>({section:name,page:0,row_count:records.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button',{name:'Load published catalog'}).click();
  await page.getByRole('button',{name:'Add public dataset'}).click();
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Capillary Lab'}).click();
  await page.getByLabel('Capillary dataset').selectOption({label:'Curves · 1'});
  await page.getByRole('button',{name:'Run quality check'}).click();
  await page.getByText('Quality issues (2)',{exact:true}).click();
  await expect(page.getByRole('status',{name:'Quality check results'})).toContainText('Usable pairs13');
  const double=page.getByRole('row',{name:/may be the same measurement read twice/});
  await expect(double).toContainText('Second curve: detail · Shared steps: 5');
  await expect(double).toContainText('summary!A1, detail!A1');
  await expect(page.getByRole('row',{name:/Step order contradicts the branch/})).toContainText('imbibition!A1, imbibition!A2');
  await page.getByLabel('Language').selectOption('ru');
  await expect(page.getByRole('row',{name:/одно измерение, прочитанное дважды/})).toContainText('Вторая кривая: detail · Общих ступеней: 5');
  await expect(page.getByRole('row',{name:/Порядок ступеней противоречит ветви/})).toBeVisible();
});
