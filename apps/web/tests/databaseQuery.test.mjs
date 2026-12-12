import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browserQuery,equal} from '../src/databaseQuery.ts';
const release={dataset_id:'mesaverde-2009',version:'pilot-0.1',title:'Mesaverde',status:'staging',rights_review:'pending',sample_count:59,result_count:512};
const params=(...args)=>new URL(browserQuery(...args),'https://example.supabase.co').searchParams;
test('scalar eq values contain no added literal quotes',()=>{
 const q=params('samples',release,0,'','','');
 assert.equal(q.get('dataset_id'),'eq.mesaverde-2009');
 assert.equal(q.get('version'),'eq.pilot-0.1');
 assert.equal(q.get('limit'),'101');
 assert.equal(q.get('offset'),'0');
 assert.equal(q.get('sample_id'),null);
});
test('exact filters and stable paging preserve literal characters',()=>{
 const s='A + & "quoted" \\ specimen';
 const q=params('results',release,2,s,'a1-10-phi','porosity');
 assert.equal(q.get('sample_id'),'eq.'+s);
 assert.equal(q.get('experiment_id'),'eq.a1-10-phi');
 assert.equal(q.get('property_code'),'eq.porosity');
 assert.equal(q.get('offset'),'200');
 assert.equal(q.get('order'),'sample_id.asc,experiment_id.asc,step_index.asc,series_id.asc,replicate_index.asc');
 assert.equal(equal('a.b'),'eq.a.b');
 assert.equal(params('sources',release,0,'a','e','p').get('sample_id'),null);
});
