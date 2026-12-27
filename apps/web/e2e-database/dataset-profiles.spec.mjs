import {expect,test} from '@playwright/test';

const release={dataset_id:'described',version:'1'};
const entry=(version,title)=>({...release,version,title,publisher:'Fixture publisher',source_url:'https://example.org/source',
  license_id:'Test terms',license_url:'https://example.org/terms',attribution:'Synthetic fixture',published_at:'2026-12-27'});
const empty={phase:null,basis:null,direction:null,constituent:null,pressureConvention:null,pressurePhaseA:null,pressurePhaseB:null,origin:'measured'};
const group=(type,property,unit,method,shape,counts,spread,extra={})=>({type,property,unit,method,...empty,shape,
  counts:{samples:0,wells:3,experiments:4,values:0,excluded:0,...counts},spread,conditions:[],...extra});
const stress={kind:'confining_pressure',unit:'Pa',pressureReference:'gauge',min:5.5e6,max:27.6e6,missing:4};
const profile={
  format:'geolab-dataset-profile',version:1,release:{datasetId:'described',version:'1'},
  sections:{samples:1,experiments:1,results:1,conditions:0,fluids:0},
  counts:{samples:420,wells:18,experiments:900,values:4310,curves:96,excluded:12},
  context:{lithology:[{value:'sandstone',samples:385}],depth:[{reference:null,min:1200,max:3400,samples:420}],missing:{well:0,depth:0,lithology:35}},
  groups:[
    group('core_properties','porosity','1','helium_expansion','scalar',{samples:412,values:430},
      {min:.012,p10:.031,p25:.05,p50:.084,p75:.12,p90:.156,max:.231},{basis:'connected'}),
    group('core_properties','absolute_permeability','m2','klinkenberg_extrapolation','scalar',{samples:388,values:401,excluded:12},
      {min:4e-19,p10:2e-18,p25:8e-18,p50:3e-17,p75:4e-16,p90:4.4e-15,max:3.1e-13,nonPositive:0},{conditions:[stress]}),
    group('capillary_pressure','capillary_pressure','Pa','micp','curve',{samples:88,values:3400,curves:96},
      {min:1e4,max:6.9e7,nonPositive:0,pointsPerCurve:36}),
    group('capillary_pressure','saturation','1','micp','curve',{samples:88,values:3400,curves:96},{min:0,max:1,pointsPerCurve:36}),
  ],
  coverage:[{properties:['absolute_permeability','porosity'],samples:380}],
};
const card={format:'geolab-dataset-card',version:1,release:profile.release,
  summary:{en:'Routine core analysis and mercury injection.',ru:'Стандартный анализ керна и ртутная порометрия.'},
  limitations:{en:'Generated numbers for interface checks.'}};
const records={samples:[{...release,sample_id:'s1'}],experiments:[{...release,sample_id:'s1',experiment_id:'e1',analysis_type:'core'}],
  results:[{...release,sample_id:'s1',experiment_id:'e1',series_id:'phi',step_id:'0',step_index:0,replicate_index:0,property_code:'porosity',
    unit_code:'1',method_code:'helium_expansion',value:.1,origin:'measured',quality_flag:'accepted',branch:'unknown'}],conditions:[],fluids:[]};

async function serve(page,{profiles,catalog=[entry('1','Described release')]}) {
  const calls=[];
  await page.route('https://fixture.supabase.co/rest/v1/**',async route=>{
    const url=new URL(route.request().url());
    calls.push(url.pathname.split('/').pop());
    expect(route.request().headers().authorization).toBeUndefined();
    if(url.pathname.endsWith('geolab_published_catalog'))return route.fulfill({json:catalog});
    if(url.pathname.endsWith('geolab_public_dataset_profiles'))return route.fulfill(profiles);
    const section=url.searchParams.get('section')?.slice(3),version=url.searchParams.get('version').slice(3);
    return route.fulfill({json:section?[{page:0,records:records[section].map(row=>({...row,version}))}]:
      Object.entries(records).map(([name,rows])=>({section:name,page:0,row_count:rows.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button',{name:'Load published catalog'}).click();
  return calls;
}

test('the catalog shows types, quantities and spread before loading measurements',async({page},info)=>{
  await page.setViewportSize({width:1280,height:720});
  const calls=await serve(page,{profiles:{json:[{...release,profile,card}]}});
  const article=page.getByRole('article').filter({hasText:'Described release'});
  await expect(article.getByText('Routine core analysis and mercury injection.')).toBeVisible();
  const porosity=article.getByRole('listitem').filter({hasText:'Porosity'});
  await expect(porosity).toContainText('Samples: 412 · Measurements: 430');
  await expect(porosity).toContainText('Range: 1.2–23.1 %');
  await expect(porosity).toContainText('P10–P90: 3.1–15.6 %');
  const permeability=article.getByRole('listitem').filter({hasText:'Absolute permeability'});
  await expect(permeability).toContainText('Excluded by quality: 12');
  await expect(permeability).toContainText('Confining pressure (gauge): 55–276 bar (not specified for 4)');

  const curves=article.locator('summary').filter({hasText:'Capillary curves'});
  await curves.focus();
  await page.keyboard.press('Enter');
  const pressure=article.getByRole('listitem').filter({hasText:'Capillary pressure'});
  await expect(pressure).toContainText('Range: 0.1–690 bar');
  await expect(article.getByRole('listitem').filter({hasText:'Saturation'})).toContainText('phase not specified');

  await page.getByLabel('Unit system').selectOption('us');
  await expect(pressure).toContainText('psi');
  await page.getByLabel('Unit system').selectOption('metric');
  await page.getByRole('combobox',{name:/language/i}).selectOption('ru');
  await expect(article.getByText('Стандартный анализ керна и ртутная порометрия.')).toBeVisible();
  await expect(article.getByText('Generated numbers for interface checks.')).toBeVisible();
  await expect(article.getByRole('listitem').filter({hasText:'Капиллярное давление'})).toContainText('Диапазон: 0,1–690 bar');
  await expect(article.getByRole('listitem').filter({hasText:'Пористость'})).toContainText('открытая');
  expect(calls).toEqual(expect.arrayContaining(['geolab_published_catalog','geolab_public_dataset_profiles']));
  expect(calls).toHaveLength(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await article.screenshot({path:info.outputPath('profile-light.png')});
  await page.getByRole('button',{name:/тёмн/i}).click();
  await article.screenshot({path:info.outputPath('profile-dark.png')});
});

test('missing, failing and outdated descriptions do not block loading',async({page})=>{
  const stale={...profile,sections:{...profile.sections,results:11}};
  await serve(page,{catalog:[entry('1','Outdated'),entry('2','Undescribed')],profiles:{json:[{...release,profile:stale,card:null}]}});
  const outdated=page.getByRole('article').filter({hasText:'Outdated'}),undescribed=page.getByRole('article').filter({hasText:'Undescribed'});
  await expect(undescribed).toContainText('not described yet');
  await undescribed.getByRole('button',{name:'Add public dataset'}).click();
  await expect(undescribed.getByRole('button',{name:'Added to available data'})).toBeDisabled();
  await outdated.getByRole('button',{name:'Add public dataset'}).click();
  await expect(outdated.getByRole('status')).toContainText('out of date');
  await page.unrouteAll();
  await serve(page,{profiles:{status:404,json:{}}});
  await expect(page.getByRole('article')).toContainText('not described yet');
  await expect(page.getByRole('button',{name:'Add public dataset'})).toBeEnabled();
});
