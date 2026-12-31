import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseLas} from '../../../src/geolab/well_logs.ts';
import {binDecades,buildSpectrum,comparePorosity,firstDecrease,spectrumReader,suggestSpectra} from '../../../src/geolab/log_spectra.ts';

const fixture=JSON.parse(readFileSync(new URL('../../../tests/fixtures/log_spectra.json',import.meta.url),'utf8'));
const logs=parseLas(fixture.las);

test('a spectrum is suggested only for consecutive columns with one unit',()=>{
  assert.deepEqual(suggestSpectra(logs).map(({name,positions})=>[name,positions]),fixture.suggestions);
});

test('columns are compared with porosity before anything is built',()=>{
  for(const {positions,depthM} of fixture.decreases)assert.equal(firstDecrease(logs,positions),depthM);
  for(const {positions,porosity,depths,last,sum} of fixture.comparisons){
    const found=comparePorosity(logs,positions,porosity);
    assert.equal(found.depths,depths);
    assert.deepEqual([found.last.median,found.last.max,found.sum.median,found.sum.max],[...last,...sum]);
  }
  assert.throws(()=>comparePorosity(logs,[5,6,7],14),{code:'units'});
});

for(const {name,positions,kind,edgesMs,rows,decades} of fixture.spectra)test('spectrum: '+name,()=>{
  const spectrum=buildSpectrum(logs,{name:'S',positions,kind,edgesMs,porosity:4}),read=spectrumReader(logs,spectrum),target=new Float64Array(3);
  assert.equal(spectrum.unit,'PU');
  assert.deepEqual(rows.map((_,row)=>read(row,target)?[...target]:null),rows);
  binDecades(spectrum).forEach((value,index)=>decades[index]===null?assert.ok(Number.isNaN(value)):assert.ok(Math.abs(value-decades[index])<1e-12));
});

for(const {name,positions,kind,edgesMs,code,depthM} of fixture.problems)test('spectrum is refused: '+name,()=>{
  assert.throws(()=>buildSpectrum(logs,{name:'S',positions,kind,edgesMs,porosity:null}),error=>error.code===code&&(error.depthM??null)===depthM);
});
