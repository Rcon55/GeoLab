import {test, expect} from '@playwright/test';

test('loads public and local data into the shared workspace without signing in', async ({page}) => {
  const identity = {dataset_id:'fixture',version:'preview'};
  const dataset = {...identity,title:'Published core tests',publisher:'Fixture publisher',
    source_url:'https://example.org/source',license_id:'Test terms',
    license_url:'https://example.org/terms',attribution:'Fixture',published_at:'2026-12-12'};
  const sample = {...identity,sample_id:'s1',original_sample_label:'Published sample'};
  const experiment = {...identity,sample_id:'s1',experiment_id:'c1',analysis_type:'micp'};
  const measurements = Array.from({length:2},(_,i)=>[
    {series_id:'pc',step_id:String(i),step_index:i,property_code:'capillary_pressure',unit_code:'Pa',value:1000*(i+1)},
    {series_id:'sat',step_id:String(i),step_index:i,property_code:'saturation',unit_code:'1',saturation_basis:'unknown',value:1-i*.1},
  ]).flat().map(result=>({...experiment,...result,method_code:'micp',quality_flag:'unreviewed',replicate_index:0,
    origin:'measured',branch:'unknown'}));
  measurements.push({...measurements[0],step_id:'2',step_index:2,source_locator:'Sheet1!A3'});
  const data = {samples:[sample],experiments:[experiment],results:measurements,conditions:[],fluids:[]};
  let reads=0;
  await page.route('https://fixture.supabase.co/rest/v1/**', async route => {
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().headers().apikey).toBe('sb_publishable_fixture');
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('geolab_published_catalog')) return route.fulfill({json:[dataset]});
    expect(url.pathname).toBe('/rest/v1/geolab_public_dataset_pages');
    reads++;
    expect(url.searchParams.get('dataset_id')).toBe('eq.fixture');
    expect(url.searchParams.get('version')).toBe('eq.preview');
    const section = url.searchParams.get('section')?.slice(3);
    return route.fulfill({json:section?[{page:0,records:data[section]}]:
      Object.entries(data).map(([section,records])=>({section,page:0,row_count:records.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button',{name:'Load published catalog'}).click();
  await page.getByRole('button',{name:'Add public dataset'}).click();
  await expect(page.getByRole('button',{name:'Added to available data'})).toBeDisabled();
  const catalog=page.getByRole('article').filter({hasText:'Published core tests'});
  await catalog.getByText('Capillary quality check',{exact:true}).click();
  await catalog.getByRole('button',{name:'Run quality check'}).click();
  await expect(catalog.getByRole('status',{name:'Quality check results'})).toContainText('Usable pairs2');
  await catalog.getByText('Quality issues (1)',{exact:true}).click();
  await expect(catalog.getByRole('row',{name:/Pressure or saturation is missing.*Sheet1!A3/})).toBeVisible();
  const local=page.locator('#local-import');
  await local.getByLabel('Local data file').setInputFiles({
    name:'local.csv',mimeType:'text/csv',buffer:Buffer.from('x;y\n1;2\n3;4'),
  });
  await local.getByRole('button',{name:'Add to available data',exact:true}).click();
  await local.getByRole('button',{name:'Explore Published core tests · preview'}).click();
  const explorer=page.locator('#explorer');
  await expect(explorer.getByLabel('Available dataset').locator('option')).toHaveText([
    'local.csv (Local)','Published core tests · preview (Public)',
  ]);
  await explorer.getByRole('button',{name:'Open Curve Plot'}).click();
  await explorer.getByText('Data quality',{exact:true}).click();
  await expect(explorer.getByTestId('curve-audit')).toContainText('1 eligible curves');
  const initialReads=reads;
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Capillary Lab'}).click();
  await page.getByLabel('Capillary dataset').selectOption({label:'Published core tests · preview'});
  const lab=page.locator('[aria-labelledby="capillary-lab-heading"]');
  const review=lab.getByRole('button',{name:/Review curves/});
  await expect(review).toBeDisabled();
  await lab.getByRole('button',{name:'Run quality check'}).click();
  await expect(lab.getByRole('status',{name:'Quality check results'})).toContainText('Usable pairs2');
  await lab.getByText('Quality issues (1)',{exact:true}).click();
  await expect(lab.getByRole('row',{name:/Pressure or saturation is missing.*Sheet1!A3/})).toBeVisible();
  await review.click();
  const curve=lab.getByRole('img',{name:/Curve plot of/}).locator('canvas').first();
  await expect(curve).toBeVisible();
  await page.getByRole('button',{name:'Switch to dark theme'}).click();
  await expect(curve).toBeVisible();
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Import'}).click();
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Capillary Lab'}).click();
  await expect(review).toHaveAttribute('aria-pressed','true');
  await expect(curve).toBeVisible();
  await page.getByRole('button',{name:'Switch to light theme'}).click();
  expect(reads).toBe(initialReads);
  await page.getByRole('navigation',{name:'Modules'}).getByRole('link',{name:'Database Browser'}).click();
  await page.getByRole('combobox',{name:'Available dataset',exact:true}).selectOption({label:'Published core tests · preview (Public)'});
  await expect(page.getByText('Published sample',{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:'Available dataset',exact:true}).selectOption({label:'local.csv (Local)'});
  await expect(page.getByRole('cell',{name:'4',exact:true})).toBeVisible();
});
