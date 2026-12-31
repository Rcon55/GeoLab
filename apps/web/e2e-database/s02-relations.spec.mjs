import {expect,test} from '@playwright/test';
import {openObject, sessionDock, submenuItem} from '../e2e/studio.mjs';

test('published scalar and curve views use exact sample and release identities',async({page})=>{
  const releases=['v1','v2'].map(version=>({dataset_id:'identity-fixture',version,title:'Synthetic identity '+version,publisher:'Fixture',source_url:'https://example.org/source',license_id:'Test terms',license_url:'https://example.org/terms',attribution:'Synthetic fixture',published_at:'2026-12-20'}));
  function data(version){
    const scope={dataset_id:'identity-fixture',version};
    const samples=['s1','s2'].map((sample_id,index)=>({...scope,sample_id,well_id:'W'+(index+1),original_sample_label:'K-017'}));
    const experiments=[],results=[];
    for(const sample of samples){
      for(const quantity of ['porosity','absolute_permeability']){
        const exp={...scope,sample_id:sample.sample_id,experiment_id:sample.sample_id+quantity,analysis_type:'RCA'};
        experiments.push(exp);
        results.push({...exp,series_id:'value',step_id:'0',step_index:0,replicate_index:0,property_code:quantity,unit_code:quantity==='porosity'?'1':'m2',method_code:quantity==='porosity'?'helium_expansion':'klinkenberg_extrapolation',origin:'synthetic',quality_flag:'unreviewed',value:quantity==='porosity'?.18:8e-14});
      }
      const exp={...scope,sample_id:sample.sample_id,experiment_id:sample.sample_id+'scal',analysis_type:'SCAL'};
      experiments.push(exp);
      for(let index=0;index<3;index++)for(const quantity of ['capillary_pressure','saturation'])results.push({...exp,series_id:quantity,step_id:'t'+index,step_index:index,replicate_index:0,property_code:quantity,unit_code:quantity==='saturation'?'1':'Pa',phase:quantity==='saturation'?'water':null,method_code:'porous_plate',origin:'synthetic',quality_flag:'unreviewed',value:quantity==='saturation'?1-index*.2:1000*(index+1),branch:'drainage',cycle_index:1});
    }
    return {samples,experiments,results,conditions:[],fluids:[]};
  }
  await page.route('https://fixture.supabase.co/rest/v1/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith('geolab_public_dataset_profiles'))return route.fulfill({json:[]});
    if(url.pathname.endsWith('geolab_published_catalog'))return route.fulfill({json:releases});
    expect(url.pathname).toBe('/rest/v1/geolab_public_dataset_pages');
    const version=url.searchParams.get('version')?.slice(3);
    expect(['v1','v2']).toContain(version);
    const input=data(version),section=url.searchParams.get('section')?.slice(3);
    return route.fulfill({json:section?[{page:0,records:input[section]}]:Object.entries(input).map(([section,records])=>({section,page:0,row_count:records.length}))});
  });
  await page.goto('/import');
  await page.getByRole('button',{name:'Load published catalog'}).click();
  for(const version of ['v1','v2'])await page.getByRole('article').filter({hasText:'Synthetic identity '+version}).getByRole('button',{name:'Add public dataset'}).click();
  await openObject(page,'Synthetic identity v1 · v1');
  const dock=sessionDock(page);
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Table',exact:true}).click();
  await dock.getByRole('checkbox',{name:'Select source row 1',exact:true}).check();
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Curve plot',exact:true}).click();
  const curve=dock.getByTestId('dock-panel-curve');
  await expect(curve.getByTestId('linked-curve-count')).toContainText('3 visible linked steps');
  await expect(curve.getByTestId('linked-curve-count')).toContainText('1/1 linked curve');
  await openObject(page,'Synthetic identity v2 · v2');
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Curve plot',exact:true}).click();
  await expect(curve.getByTestId('linked-curve-count')).toContainText('0/0 linked curves');
  // The first release keeps its tabs and selection.
  await openObject(page,'Synthetic identity v1 · v1');
  await expect(curve.getByTestId('linked-curve-count')).toContainText('1/1 linked curve');
});
