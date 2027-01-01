import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultNmr,hasNmr,keepNmr,nmrChartSettings,nmrCharts,nmrLog,nmrMarks,nmrParameters,nmrTable,prepareNmr,suggestNmr} from '../src/models/nmrModel.ts';
import {readNmr,readNmrResult} from '../src/models/modelFile.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/nmr_permeability_cases.json',import.meta.url),'utf8')),[curves,total,effective]=cases;
const t=text=>text,MD=9.869233e-16,nan=(values,factor=1)=>Float64Array.from(values,value=>value===null?NaN:value*factor);
/** The same file holds the two curves in percent or the cumulative spectrum of the fixture. */
function log(columns,quantities={}){
  return {id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities,spectra:[],images:[],logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:columns[0].length},(_,i)=>100+i),
    curves:columns.map((values,i)=>({position:i+1,name:'C'+(i+1),unit:'%',description:'',values:nan(values,100),shape:[1],origin:'file'}))}};
}
const curveLog=()=>log([curves.input.porosity,curves.input.bound],{1:'porosity_fraction',2:'bound_fluid_fraction'});
const spectrumLog=({input:{spectrum:{columns,edges}}},patch)=>{const own=log(columns);return {...own,spectra:[{id:'s',name:'T2',unit:'%',positions:columns.map((_,i)=>i+1),kind:'separate',edgesMs:edges,porosity:null,...patch}]};};
const values=({input:{parameters:{coefficient,m,n},spectrum}})=>({coefficient:String(coefficient),m:String(m),n:String(n),cutoff:String(spectrum?.cutoff??''),clayCutoff:String(spectrum?.clayCutoff??'3')});
const byCurves=patch=>({...defaultNmr,input:'curves',porosity:1,bound:2,basis:'total',values:values(curves),confirmed:true,...patch});
const bySpectrum=(given,patch)=>({...defaultNmr,input:'spectrum:s',basis:given.input.basis,values:values(given),confirmed:true,...patch});
const close=(own,wanted)=>own.forEach((value,i)=>wanted[i]===null?assert.equal(value,null):assert.ok(Math.abs(value-wanted[i])<1e-12));
const stored=(given=effective)=>{const source=spectrumLog(given),settings=bySpectrum(given);return keepNmr(prepareNmr(source,settings),given.result,source,settings);};

test('only a clear source is taken, and the coefficient and the kind of porosity are left to the person',()=>{
  const own=suggestNmr(curveLog());
  assert.deepEqual([own.input,own.porosity,own.bound,own.basis,own.values.coefficient,own.values.cutoff],['curves',1,2,'','','']);
  assert.equal(suggestNmr(spectrumLog(total)).input,'spectrum:s');
  assert.equal(suggestNmr(spectrumLog(total,{edgesMs:null})).input,'');
  assert.ok(hasNmr(spectrumLog(total)));assert.equal(hasNmr(spectrumLog(total,{unit:'mV'})),false);assert.equal(hasNmr(log([curves.input.porosity])),false);
});
test('the page names the first thing that is missing',()=>{
  const problem=patch=>prepareNmr(curveLog(),byCurves(patch)).problem,own=(patch,spectrum)=>prepareNmr(spectrumLog(effective,spectrum),bySpectrum(effective,patch)).problem;
  assert.match(problem({input:''}),/where bound fluid/);assert.match(prepareNmr(log([[.1]]),byCurves({input:''})).problem,/no NMR spectrum/);
  assert.match(problem({porosity:0}),/NMR porosity/);assert.match(problem({bound:0}),/curve of bound fluid/);
  assert.match(problem({basis:''}),/total or effective/);
  assert.match(problem({values:{...values(curves),coefficient:''}}),/coefficient C/);assert.match(problem({values:{...values(curves),n:'0'}}),/positive/);
  assert.match(problem({confirmed:false}),/Confirm/);assert.equal(problem({}),undefined);
  assert.match(own({},{edgesMs:null}),/not known/);assert.match(own({input:'spectrum:gone'}),/removed/);
  assert.match(own({values:{...values(effective),cutoff:''}}),/cutoff of bound fluid/);assert.match(own({values:{...values(effective),clayCutoff:''}}),/clay water/);
  assert.equal(own({}),undefined);
  // Curves have no cutoff, and only effective porosity has one for clay.
  assert.deepEqual(nmrParameters({input:'curves',basis:'effective'}),['coefficient','m','n']);
  assert.deepEqual(nmrParameters({input:'spectrum:s',basis:'total'}),['cutoff','coefficient','m','n']);
});
test('Core gets fractions, and a cumulative spectrum becomes separate amplitudes',()=>{
  const own=prepareNmr(curveLog(),byCurves()).input;
  close(own.porosity,curves.input.porosity);close(own.bound,curves.input.bound);
  const plain=prepareNmr(spectrumLog(total),bySpectrum(total)).input;
  plain.spectrum.columns.forEach((column,bin)=>close(column,total.input.spectrum.columns[bin]));
  assert.deepEqual([plain.spectrum.edges,plain.spectrum.cutoff,plain.spectrum.clayCutoff],[total.input.spectrum.edges,total.input.spectrum.cutoff,undefined]);
  const source=spectrumLog(total,{kind:'cumulative'}),{columns}=total.input.spectrum;
  columns.reduce((sum,column,bin)=>{const next=column.map((value,row)=>value===null?null:value+(sum[row]??0));source.logs.curves[bin].values=nan(next,100);return next;},[]);
  prepareNmr(source,bySpectrum(total)).input.spectrum.columns.forEach((column,bin)=>close(column,columns[bin]));
});
test('the fingerprint follows what the calculation reads and nothing else',()=>{
  const print=patch=>prepareNmr(curveLog(),byCurves(patch)).fingerprint,base=print({});
  for(const patch of [{basis:'effective'},{from:'101'},{values:{...values(curves),m:'3'}}])assert.notEqual(print(patch),base);
  for(const patch of [{values:{...values(curves),cutoff:'50'}},{well:{sourceId:'core',wellField:'',well:''}}])assert.equal(print(patch),base);
});
test('the result is a table and curves with the cutoffs on the spectrum',()=>{
  const own=stored(),source=spectrumLog(effective),table=nmrTable('m','K',source,own,t),calculated=nmrLog('m','K',source,own,t).logs.curves,row=effective.result.permeability.findIndex(value=>value!==null);
  assert.ok(Math.abs(Number(table.table.rows[row][4])*MD/effective.result.permeability[row]-1)<1e-5);
  assert.deepEqual(calculated.map(({name,origin})=>[name,origin]),[['PERM_TC','derived'],['BVI','derived'],['FFI','derived'],['PHI_NMR','derived']]);
  assert.deepEqual(nmrMarks(own).map(({value,spectrum})=>[value,spectrum]),[[effective.input.spectrum.cutoff,'s'],[effective.input.spectrum.clayCutoff,'s']]);
  assert.equal(nmrMarks(stored(total)).length,1);
  const [spectrum,pores,flow]=nmrChartSettings('m',nmrCharts[0],source,own).get('tracks');
  assert.equal(spectrum.spectrum.spectrumId,'s');assert.equal(pores.curves.length,2);assert.ok(flow.curves[0].scale.log&&flow.curves[0].scale.left>0);
  const settings=byCurves(),simple=keepNmr(prepareNmr(curveLog(),settings),curves.result,curveLog(),settings);
  assert.deepEqual(nmrMarks(simple),[]);assert.equal(nmrChartSettings('m',nmrCharts[0],curveLog(),simple).get('tracks').length,2);
});
test('a project returns the calculation and refuses a damaged one',()=>{
  const copy=value=>JSON.parse(JSON.stringify(value)),own=bySpectrum(effective,{well:{sourceId:'core',wellField:'',well:''}}),value=stored(),source=spectrumLog(effective);
  assert.deepEqual(readNmr(copy(own)),own);assert.deepEqual(readNmr(copy(defaultNmr)),defaultNmr);
  assert.deepEqual(readNmrResult(copy(value),source),copy(value));assert.equal(readNmrResult(copy(value),{...source,id:'other'}),undefined);
  for(const change of [item=>item.result.permeability.pop(),item=>{item.result.summary.p10=0;},item=>{delete item.input.cutoff;},item=>{delete item.input.clayCutoff;},item=>{item.input.positions=[99,1];},item=>{item.result.equation='sdr2';},item=>{item.input.start=9999;}]){
    const broken=copy(value);change(broken);assert.throws(()=>readNmrResult(broken,source),/damaged/);
  }
  for(const patch of [{input:'model:x'},{basis:'dry'},{equation:'x'},{porosity:-1}])assert.throws(()=>readNmr({...copy(own),...patch}),/damaged/);
});
