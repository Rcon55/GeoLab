import {readFileSync} from 'node:fs';
import {openSettings} from '../e2e/studio.mjs';
import {test,expect} from '@playwright/test';

const fixture=JSON.parse(readFileSync(new URL('../../../tests/fixtures/s04_crossplot.json',import.meta.url)));

test('S04 compares wide and strict observation windows with the shared reference',async({page})=>{
  await page.goto('/workspace');
  await expect(page.getByRole('button',{name:'Open project'})).toBeEnabled({timeout:30000});
  const actual=await page.evaluate(async ({wide,structured})=>{
    const {StudioProject}=await import('/src/project/database.ts');
    const {canonicalMapping,defaultPanelSettings}=await import('/src/project/contract.ts');
    const {projectInput,readDiskWindow}=await import('/src/project/pairWindow.ts');
    const {createQuery}=await import('/src/workspace/tableAdapter.ts');
    const field=(name,mapping=null)=>({name,reportedUnit:null,mapping});
    const columns=[field('sample'),field('phi',canonicalMapping('porosity_fraction','%')),
      field('k',canonicalMapping('absolute_permeability_m2','mD')),field('color',canonicalMapping('unitless',''))];
    const settings={...defaultPanelSettings,x:1,y:2};
    const options={bins:4,scale:'axis',size:20,density:false};
    async function read(project,settings,structured,filtered=false){
      const {schema,pairing}=projectInput(project,project.source,settings);
      const query={version:1,pairing,table:createQuery(schema),displayLimit:2,
        x:{field:schema.fields[1].ref,domain:'normalized',scale:'linear'},
        y:{field:schema.fields[2].ref,domain:'normalized',scale:'log',unit:'mD'}};
      if(filtered)query.x.bounds={min:.15,max:.35};
      if(filtered)query.table.filters=[{field:schema.fields[2].ref,domain:'normalized',operator:'gte',value:'1e-15',
        categories:[],upper:'',lowerClosed:true,upperClosed:true}];
      return readDiskWindow({source:project.source,project,settings},
        {query,mx:options,my:options,histX:true,histY:true,group:-1,color:structured?-1:3,page:0},new AbortController().signal);
    }
    const source={kind:'local',id:'s04',name:'Synthetic wide',decimal:',',columns,observations:false};
    const project=await StudioProject.createFromRows(source,wide.rows,undefined,undefined,wide.ordinals);
    const result={};
    try{
      const data=await read(project,settings,false);
      const filtered=await read(project,settings,false,true);
      result.filtered=filtered.records.map(row=>row.xId);
      result.wide={ids:data.records.map(item=>item.xId),values:data.points.map(({x,y})=>[x,y]),
        counts:data.counts,refs:data.records.map(r=>r.xMeasurementRef),color:data.colorSummary};
    }finally{await project.storage.dispose();}
    const sorted=structured.observations.slice().sort((a,b)=>Number(BigInt(a[0])-BigInt(b[0])));
    const rows=sorted.map(([id,b,s,c,r,field,value])=>
      ['W',field==='phi'?String(value*100):'',field==='k'?String(value):'','']);
    const observations=sorted.map(([id,b,s,c,r,field])=>[id,'E',field,'M',b,s,c,r]);
    const structuredProject=await StudioProject.createFromRows({...source,observations:true,decimal:'.'},rows,
      observations,undefined,observations.map(row=>row[0]));
    try{
      const config={...settings,xSeries:'phi',ySeries:'k',xMethod:'M',yMethod:'M'};
      const pairs=await read(structuredProject,{...config,replicates:'same-label'},true);
      const strict=await read(structuredProject,config,true);
      const issue=strict.diagnostics.find(issue=>issue.status==='ambiguous');
      const candidates=await issue.members(0);
      result.candidates=candidates.targets.map(target=>target.ordinal);
      result.structured={pairs:pairs.records.map(r=>[r.xId,r.yId]),missing:pairs.counts.missing,
        ambiguous:strict.counts.ambiguous,eligible:strict.counts.eligible};
    }finally{await structuredProject.storage.dispose();}
    return result;
  },fixture);
  expect(actual.filtered).toEqual(['29']);
  expect(actual.wide.ids).toEqual(fixture.wide.logOrdinals);
  for(const [index,[x,y]] of fixture.wide.logValues.entries()){
    expect(actual.wide.values[index][0]).toBeCloseTo(x,12);
    expect(actual.wide.values[index][1]).toBeCloseTo(y,12);
  }
  expect(new Set(actual.wide.refs).size).toBe(2);
  expect(actual.wide.counts).toMatchObject({eligible:2,missing:1,nonpositive:2});
  expect(actual.wide.color).toMatchObject({valid:1,missing:1});
  expect(actual.candidates).toEqual(['11','29','31','32']);
  expect(actual.structured).toEqual({pairs:fixture.structured.pairsByReplicate,missing:1,ambiguous:1,eligible:0});
});

test('S04 published groups retain release scope, repeats and color diagnostics',async({page})=>{
  await page.goto('/workspace');
  const output=await page.evaluate(async releases=>{
    const {measurementGroups,pairGroups}=await import('/src/scientificQuery.ts');
    const {publishedInput}=await import('/src/visualization/crossplotSource.ts');
    const {scalarColor}=await import('/src/visualization/pairColor.ts');
    return releases.map(({release,samples,observations})=>{
      const scope={dataset_id:'fixture',version:release};
      const results=observations.map(([sample_id,property_code,value],index)=>({...scope,sample_id,
        experiment_id:String(index),series_id:'value',step_id:'s',replicate_index:0,property_code,
        method_code:'M',quality_flag:'accepted',unit_code:'1',value}));
      const data={samples:samples.map(sample_id=>({...scope,sample_id})),results,experiments:results,conditions:[],fluids:[]};
      const group=field=>measurementGroups(data).groups.find(g=>g.property===field);
      const {table,references}=pairGroups(data.samples,group('phi'),group('k'));
      const input=publishedInput(data,table,references,()=>{});
      const colors=group('color')&&scalarColor(input.scalar.map(({sample},index)=>({index,sample})),group('color'),false);
      return {paired:input.records.length,ambiguous:input.excluded.filter(r=>r.status==='ambiguous').length,
        missing:input.excluded.filter(r=>r.status==='missing').length,refs:input.scalar[0].measurements,
        repeated:colors?.ambiguous};
    });
  },fixture.published);
  for(const [i,{paired,ambiguous,missing}] of fixture.published.entries()){
    expect(output[i]).toMatchObject({paired,ambiguous,missing});
    expect(new Set(output[i].refs).size).toBe(2);
  }
  expect(output[0].repeated).toBe(1);
  expect(output[0].refs).not.toEqual(output[1].refs);
});

test('S04 keeps a confirmed file plot through delayed, stale and rejected requests',async({page})=>{
  await page.goto('/workspace');
  await expect(page.getByRole('button',{name:'Open project'})).toBeEnabled({timeout:30000});
  await page.evaluate(async()=>{
    const {StudioProject}=await import('/src/project/database.ts');
    const {canonicalMapping}=await import('/src/project/contract.ts');
    const mapping=canonicalMapping('unitless','');
    const project=await StudioProject.createFromRows({kind:'local',id:'delayed-s04',name:'Delayed window',
      // A unit without a quantity keeps the project in the previous window.
      columns:[...['a','b'].map(name=>({name,reportedUnit:null,mapping})),{name:'note',reportedUnit:'text',mapping:null}],decimal:'.',observations:false},
      [['1','1',''],['0','0',''],['2','3','']]);
    const folder=await navigator.storage.getDirectory();
    const handle=await folder.getFileHandle('delayed.geolab.duckdb',{create:true});
    try{await project.storage.export((await import('/src/adapters/browserFiles.ts')).fileTarget(handle));}finally{await project.storage.dispose();}
    const input=document.querySelector('[data-testid=project-file-input]');
    const transfer=new DataTransfer();
    transfer.items.add(await handle.getFile());
    input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const chart=page.getByTestId('project-panel-crossplot');
  const count=chart.getByTestId('crossplot-pair-count');
  await expect(count).toContainText('3 / 3',{timeout:30000});
  const inspector=page.getByRole('complementary',{name:'Chart settings'});
  await openSettings(page);
  await page.evaluate(async()=>{
    const {StudioProject}=await import('/src/project/database.ts');
    const query=StudioProject.prototype.query;
    StudioProject.prototype.query=async function(sql,...args){
      if(sql.includes('min_x')&&window.__s04Delay){
        window.__s04Delay=false;
        await new Promise(resolve=>{window.__s04Resume=resolve;});
        window.__s04Returned=true;
      }
      if(sql.includes('min_x')&&window.__s04Fail){
        window.__s04Fail=false;
        throw new Error('Synthetic query resource limit');
      }
      return query.call(this,sql,...args);
    };
    window.__s04Delay=true;
  });
  const log=chart.getByLabel('Log X',{exact:true});
  await log.check();
  await expect.poll(()=>page.evaluate(()=>typeof window.__s04Resume)).toBe('function');
  await log.uncheck();
  await expect(chart.getByRole('button',{name:'Export crossplot pairs'})).toBeEnabled();
  await page.evaluate(()=>window.__s04Resume());
  await expect.poll(()=>page.evaluate(()=>window.__s04Returned)).toBeTruthy();
  await expect(count).toContainText('3 / 3');
  await page.evaluate(()=>{window.__s04Fail=true;});
  await log.check();
  await expect(chart.getByRole('alert')).toContainText('Synthetic query resource limit');
  await expect(chart.getByRole('img',{name:'Crossplot'})).toBeVisible();
  await expect(count).toContainText('3 / 3');
  await expect(chart.getByRole('button',{name:'Export crossplot pairs'})).toBeDisabled();
  await chart.getByRole('button',{name:'Retry'}).click();
  await expect(count).toContainText('2 / 2');
});
