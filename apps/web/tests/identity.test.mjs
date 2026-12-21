import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {localSourceRef,releaseSourceRef,rowRef,fieldRef,entityRef,localMeasurementRef,releaseMeasurementRef,inspectRelation,projectRelation} from '../../../src/geolab/identity.ts';
import {sourceIdentity} from '../src/explorerData.ts';
import {previewRelation,mapLocalCurves} from '../src/workspace/relations.ts';
import {buildCurves,curveAxes} from '../src/curveModel.ts';
import {measurementIdentity,validateReleaseIdentity} from '../src/scientificIdentity.ts';

const fixture=JSON.parse(readFileSync(new URL('../../../tests/fixtures/s02_identity.json',import.meta.url),'utf8'));
const source=(id,table)=>({id,name:id,table,decimal:',',identity:sourceIdentity(id,table)});
const mapping={experiment:2,branch:3,cycle:4,step:5,index:6,replicate:7,conditions:8,pressure:9,saturation:10,pressureUnit:'kPa',saturationUnit:'%',method:'porous_plate',phase:'water',basis:'total',pressurePhaseA:'gas',pressurePhaseB:'water',convention:'nonwetting_minus_wetting',origin:'synthetic'};

test('shared identity format preserves revision, field and arbitrary BigInt ordinal',()=>{
 const ref=localSourceRef(fixture.localSource);
 assert.equal(ref,fixture.encodedSource);
 const row=rowRef(ref,fixture.largeOrdinal);
 assert.equal(JSON.parse(row).at(-1),fixture.largeOrdinal);
 assert.notEqual(row,rowRef(localSourceRef('other'),fixture.largeOrdinal));
 assert.notEqual(localMeasurementRef(row,fieldRef(ref,0)),localMeasurementRef(row,fieldRef(ref,1)));
 assert.notEqual(entityRef('sample',ref,['a:b','c']),entityRef('sample',ref,['a','b:c']));
 assert.notEqual(releaseMeasurementRef(releaseSourceRef('lab','1'),'e','s','t',0),releaseMeasurementRef(releaseSourceRef('lab','2'),'e','s','t',0));
});
test('RCA–SCAL exact composite relation and local curve parity',()=>{
 const left=source('rca',fixture.rca),right=source('scal',fixture.scal);
 const relation=previewRelation(left,right,[0,1],[0,1],'1:N');
 assert.equal(relation.index.matched.length,fixture.expected.matchedKeys);
 assert.equal(relation.index.potentialPairs,fixture.expected.potentialPairs);
 const selected=projectRelation(relation.index,[left.identity.rows[0]]);
 assert.deepEqual([...selected],right.identity.rows.slice(0,6));
 assert.deepEqual([...projectRelation(relation.index,selected)],[left.identity.rows[0]]);
 const {data,invalid}=mapLocalCurves(right,[0,1],mapping);
 assert.equal(invalid,0);
 const matched=data.results.filter(row=>selected.has(row.row_ref));
 assert.equal(new Set(matched.map(row=>row.measurement_ref)).size,fixture.expected.measurementCount);
 assert.equal(matched[0].value,fixture.expected.firstPcPa);assert.equal(matched[1].value,fixture.expected.firstSwFraction);
 const axes=curveAxes(data);
 const result=buildCurves(data,axes.find(axis=>axis.property==='saturation').key,axes.find(axis=>axis.property==='capillary_pressure').key);
 assert.equal(result.curves.length,3);
 assert.deepEqual(result.curves.map(curve=>curve.points.length),[3,3,3]);
 assert.throws(()=>mapLocalCurves(right,[0,1],{...mapping,pressureUnit:'?'}),/roles, units/);
});
test('cardinality preview keeps unmatched, missing and repeated exact keys distinct',()=>{
 const left=source('l',{headers:['sample'],rows:[['001'],['001'],['1'],[' '],['0']]});
 const right=source('r',{headers:['sample'],rows:[['001'],['001'],['001'],['0']]});
 const rejected=previewRelation(left,right,[0],[0],'1:N');
 assert.equal(rejected.index.violations.length,1);
 assert.equal(projectRelation(rejected.index,[left.identity.rows[0]]).size,0);
 const accepted=previewRelation(left,right,[0],[0],'N:M');
 assert.equal(accepted.index.potentialPairs,7);
 assert.equal(accepted.index.leftOnly.length,1);
 assert.equal(accepted.index.missing.left.length,1);
 assert.deepEqual([...projectRelation(accepted.index,left.identity.rows.slice(0,2))],right.identity.rows.slice(0,3));
 const exactLeft=source('exact-l',{headers:['sample'],rows:[['A'],[' A'],['a'],[''],['0']]});
 const exactRight=source('exact-r',{headers:['sample'],rows:[['A'],['a '],['0'],['']]});
 const exact=previewRelation(exactLeft,exactRight,[0],[0],'1:1');
 assert.equal(exact.index.matched.length,2);
 assert.equal(exact.index.leftOnly.length,2);
 assert.equal(exact.index.rightOnly.length,1);
 assert.equal(exact.index.missing.right.length,1);
 assert.deepEqual([...projectRelation(exact.index,[exactRight.identity.rows[0]])],[exactLeft.identity.rows[0]]);
});
test('100k-row many-to-many relation retains groups without materializing potential pairs',()=>{
 const l=localSourceRef('large-l'),r=localSourceRef('large-r');
 const relation={id:'test',revision:1,left:l,right:r,leftFields:[fieldRef(l,0)],rightFields:[fieldRef(r,0)],cardinality:'N:M',level:'sample',direction:'both',missing:'unlinked',repeats:'preserve'};
 function* entries(source){for(let i=1;i<=100000;i++)yield{id:rowRef(source,String(i)),components:['A']};}
 const index=inspectRelation(relation,entries(l),entries(r));
 assert.equal(index.potentialPairs,10000000000);
 assert.equal(index.matched.length,1);
 assert.equal(projectRelation(index,[rowRef(l,'1'),rowRef(l,'2')]).size,100000);
});
test('public release validation rejects wrong ownership and duplicate full identities',()=>{
 const base={dataset_id:'lab',version:'1',sample_id:'a',experiment_id:'e',series_id:'s',step_id:'t',replicate_index:0};
 const input={samples:[base],experiments:[base],results:[base]};
 validateReleaseIdentity(input);
 assert.notEqual(measurementIdentity(base),measurementIdentity({...base,version:'2'}));
 assert.throws(()=>validateReleaseIdentity({...input,results:[base,base]}),/duplicate measurement/);
 assert.throws(()=>validateReleaseIdentity({...input,results:[{...base,sample_id:'other'}]}),/measurement identity/);
});
