import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultNmr,hasNmr,keepNmr,nmrChartSettings,nmrCharts,nmrComparison,nmrLog,nmrMarks,nmrParameters,nmrTable,prepareNmr,suggestNmr} from '../src/models/nmrModel.ts';
import {readNmr,readNmrResult} from '../src/models/modelFile.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/nmr_permeability_cases.json',import.meta.url),'utf8')),[curves,total,effective,ready,mean]=cases;
const t=text=>text,MD=9.869233e-16,nan=(values,factor=1)=>Float64Array.from(values,value=>value===null?NaN:value*factor);
/** The same file holds the two curves in percent or the cumulative spectrum of the fixture. */
function log(columns,quantities={}){
  return {id:'log-1',name:'Well',fileName:'well.las',checksum:'abc',quantities,spectra:[],images:[],logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthsM:Float64Array.from({length:columns[0].length},(_,i)=>100+i),
    curves:columns.map((values,i)=>({position:i+1,name:'C'+(i+1),unit:'%',description:'',values:nan(values,100),shape:[1],origin:'file'}))}};
}
const curveLog=()=>log([curves.input.porosity,curves.input.bound],{1:'porosity_fraction',2:'bound_fluid_fraction'});
const spectrumLog=({input:{spectrum:{columns,edges}}},patch)=>{const own=log(columns);return {...own,spectra:[{id:'s',name:'T2',unit:'%',positions:columns.map((_,i)=>i+1),kind:'separate',edgesMs:edges,porosity:null,...patch}]};};
const values=({input:{parameters:{coefficient,m,n},spectrum}})=>({coefficient:String(coefficient),m:String(m),n:String(n),cutoff:String(spectrum?.cutoff??''),clayCutoff:String(spectrum?.clayCutoff??'3'),firstEdge:String(spectrum?.firstEdge??'')});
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

const timeLog=()=>{const own=log([ready.input.porosity,ready.input.relaxation],{1:'porosity_fraction',2:'relaxation_time_s'});own.logs.curves[1]={...own.logs.curves[1],unit:'s',values:nan(ready.input.relaxation,.001)};return own;};
const sdr=(given,patch)=>({...defaultNmr,equation:'sdr',basis:given.input.basis,values:values(given),confirmed:true,...given===ready?{input:'curves',porosity:1,relaxation:2}:{input:'spectrum:s'},...patch});
const sdrStored=()=>{const source=spectrumLog(mean),settings=sdr(mean);return keepNmr(prepareNmr(source,settings),mean.result,source,settings);};
test('SDR takes a ready mean first and asks for the start of an open bin',()=>{
  const both={...timeLog(),spectra:spectrumLog(mean).spectra};
  assert.deepEqual([suggestNmr(both,'sdr').input,suggestNmr(both,'sdr').basis],['curves','']);
  assert.deepEqual([suggestNmr(spectrumLog(mean),'sdr').input,suggestNmr(spectrumLog(mean),'sdr').basis],['spectrum:s','total']);
  assert.equal(hasNmr(timeLog()),false);assert.ok(hasNmr(timeLog(),'sdr'));
  const own=prepareNmr(timeLog(),sdr(ready)).input;close(own.relaxation,ready.input.relaxation);assert.equal(own.bound,undefined);
  const problem=patch=>prepareNmr(spectrumLog(mean),sdr(mean,patch)).problem;
  assert.match(problem({values:{...values(mean),firstEdge:''}}),/lower boundary/);assert.match(problem({values:{...values(mean),coefficient:''}}),/coefficient a/);
  assert.match(prepareNmr(timeLog(),sdr(ready,{relaxation:0})).problem,/curve of mean T2/);
  const {spectrum}=prepareNmr(spectrumLog(mean),sdr(mean)).input;
  assert.deepEqual([spectrum.firstEdge,spectrum.cutoff],[mean.input.spectrum.firstEdge,undefined]);
  // A known boundary asks for nothing.
  assert.equal(prepareNmr(spectrumLog(mean,{edgesMs:[.2,...mean.input.spectrum.edges.slice(1)]}),sdr(mean,{values:{...values(mean),firstEdge:''}})).problem,undefined);
});
test('SDR draws mean T2 over the spectrum and returns from a project',()=>{
  const own=sdrStored(),source=spectrumLog(mean),copy=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(nmrMarks(own),[]);assert.deepEqual(nmrLog('m','K',source,own,t).logs.curves.map(({name})=>name),['PERM_SDR','T2LM','PHI_NMR']);
  const [spectrum,pores]=nmrChartSettings('m',nmrCharts[0],source,own).get('tracks');
  assert.deepEqual([spectrum.curves[0].position,spectrum.curves[0].scale.log,pores.curves[0].position],[2,true,3]);
  assert.deepEqual(readNmrResult(copy(own),source),copy(own));
  for(const change of [item=>{delete item.result.relaxation;},item=>{item.input.cutoff=33;},item=>{item.result.basis='effective';},item=>{item.result.means={};}]){
    const broken=copy(own);change(broken);assert.throws(()=>readNmrResult(broken,source),/damaged/);
  }
  // A file saved before SDR has neither of the new fields.
  const old=copy(bySpectrum(total));delete old.relaxation;delete old.values.firstEdge;assert.deepEqual(readNmr(old),bySpectrum(total));
});
test('two models are compared only on the depths of both',()=>{
  const first=stored(total),second=sdrStored(),{table,lines}=nmrComparison('m','o','K',['A','B'],spectrumLog(total),first,second,t),shared=total.result.permeability.filter((value,i)=>value!==null&&mean.result.permeability[i]!==null).length;
  assert.equal(table.table.rows.length,shared);assert.deepEqual(table.table.headers.slice(1,3),['A [mD]','B [mD]']);
  const [depth,a,b,ratio]=table.table.rows[0].map(Number);assert.ok(Math.abs(b/a/ratio-1)<1e-5);assert.ok(depth>=100&&lines[0].points[0][0]>0);
  const moved={...second,input:{...second.input,start:10},result:{...second.result,permeability:second.result.permeability.slice(10)}};
  assert.ok(nmrComparison('m','o','K',['A','B'],spectrumLog(total),first,moved,t).table.table.rows.every(([at])=>Number(at)>=110));
  const kept=nmrChartSettings('m',{title:'x',kind:'crossplot',part:'with-o'},spectrumLog(total),first,undefined,['A','B']);
  assert.deepEqual([kept.get('axes').logX,kept.get('axisNames').map(({name})=>name)],[true,['A','B']]);
});
