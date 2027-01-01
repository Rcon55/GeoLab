import test from 'node:test';
import assert from 'node:assert/strict';
import {coreShift,emptyMatch,isReference,joinRun,keepsMatch,linkCurves,losesTies,matchWithin,matchedDepths,movesAnything,changeTies,changeRuns,runsOf,setOf,similarity,splitRun,startRuns,tiesOf,unlinkCurve} from '../src/picking/matching.ts';
import {addColumns,bedReading,noReadings,putManual,seriesOf} from '../src/picking/readings.ts';
import {readingTable} from '../src/picking/readingTable.ts';
import {initialRocks} from '../src/picking/layering.ts';
import {addTie,moveTie} from '../../../src/geolab/log_picking.ts';

const curve=position=>({logId:'log:1',position}),start=emptyMatch('match-1','log:1');
const tied=(match,target,depth,to,id)=>changeTies(match,target,ties=>moveTie(addTie(ties,depth,id),id,to),'set-'+id);

test('linked curves share ties and an unlinked one keeps a copy',()=>{
  const one=tied(start,curve(1),1000,1001,'a'),two=linkCurves(one,curve(1),[curve(2),curve(2)],'unused');
  assert.deepEqual(setOf(two,curve(2)).curves.map(item=>item.position),[1,2]);
  const both=changeTies(two,curve(2),ties=>moveTie(ties,'a',1002),'unused');
  assert.equal(tiesOf(both,curve(1))[0].depth,1002);
  const apart=changeTies(unlinkCurve(both,curve(2),'set-b'),curve(2),ties=>moveTie(ties,ties[0].id,1003),'unused');
  assert.deepEqual([tiesOf(apart,curve(1))[0].depth,tiesOf(apart,curve(2))[0].depth],[1002,1003]);
  assert.equal(apart.sets.length,2);
});
test('a linked curve takes the ties of the chosen one, and the reference stays',()=>{
  const two=tied(tied(start,curve(1),1000,1001,'a'),curve(2),1000,990,'b');
  assert.deepEqual(losesTies(two,curve(1),[curve(2),curve(3)]),[curve(2)]);
  assert.equal(tiesOf(linkCurves(two,curve(1),[curve(2)],'c'),curve(2))[0].depth,1001);
  const fixed={...two,reference:curve(3)};
  assert.equal(linkCurves(fixed,curve(1),[curve(3)],'c'),fixed);
  assert.ok(isReference(fixed,setOf(fixed,curve(3))));
});
test('a match that is switched off moves nothing and is kept',()=>{
  const off={...tied(start,curve(1),1000,1001,'a'),on:false},depths=Float64Array.of(999,1000);
  assert.equal(matchedDepths(depths,tiesOf(off,curve(1))),depths);
  assert.ok(keepsMatch(off)&&movesAnything(off));
  assert.ok(!keepsMatch(start));
  const on=tiesOf({...off,on:true},curve(1));
  assert.deepEqual([...matchedDepths(depths,on)],[1000,1001]);
  assert.equal(matchedDepths(depths,on),matchedDepths(depths,on));
});
test('core moves by intervals of recovery',()=>{
  const depths=[100,101,120,121,122],link={sourceId:'core',wellField:'Well',well:'A',field:'k'},runs=startRuns(depths);
  assert.deepEqual(runs.map(run=>run.from),[100,120]);
  const match=changeRuns(start,link,runs.map((run,index)=>({...run,shift:index?-2:1})));
  assert.deepEqual(depths.map(depth=>coreShift(match,link,depth)),[1,1,-2,-2,-2]);
  assert.equal(coreShift({...match,on:false},link,100),0);
  const split=splitRun(runsOf(match,link),depths,120.5,'new');
  assert.deepEqual(split.map(({from,shift})=>[from,shift]),[[100,1],[120,-2],[121,-2]]);
  assert.equal(splitRun(runs,depths,119,'new'),undefined);
  assert.equal(joinRun(split,'new').length,2);
  assert.equal(joinRun(split,split[0].id).length,3);
});
test('similarity grows when a shifted copy is brought back',()=>{
  const depths=Float64Array.from({length:200},(_,index)=>1000+index/10),values=depths.map(depth=>Math.sin(depth)),copy=depths.map(depth=>Math.sin(depth+1));
  const found=places=>similarity({depths,values,log:false},places,copy,{from:1002,to:1018},.05).r;
  assert.ok(found(depths)<.7);
  assert.ok(found(matchedDepths(depths,[{id:'a',source:1005,depth:1006}]))>.999);
});
test('readings follow the match, and a value chosen by hand says that the curve moved',()=>{
  const depthsM=Float64Array.from({length:31},(_,index)=>Number((1000+index/10).toFixed(1)));
  const log={id:'log:1',name:'W',fileName:'w.las',checksum:'c',quantities:{},spectra:[],images:[],logs:{depthsM,curves:[{position:1,name:'GR',unit:'gAPI',description:'',shape:[],origin:'measured',values:depthsM.map(depth=>depth<1001?90:40)}]}};
  const layering={id:'layering-1',number:1,name:'',logId:'log:1',boundaries:[1000,1001,1002].map((depth,index)=>({id:'b'+index,depth})),beds:['one','two'].map(id=>({id,name:'',rock:null,note:'',skip:false})),
    readings:putManual(addColumns(noReadings,[{...curve(1),name:'GR',unit:'gAPI',method:'mean'}]),{column:1,bed:'one',value:80,top:1000,base:1001})};
  const match=tied(start,curve(1),1000,1001,'a'),[column]=layering.readings.columns,read=(match,index)=>bedReading(layering,index,column,seriesOf(column,[log],[],match));
  assert.deepEqual([read(undefined,1).value,read(match,1).value,read({...match,on:false},1).value],[40,90,40]);
  assert.deepEqual([read(undefined,0).stale,read(match,0).stale,read(match,0).moved,read(match,0).value],[false,true,true,80]);
  assert.deepEqual(matchWithin([],1000,1001),[]);
  const cells=match=>{const {headers,rows}=readingTable(layering,'',initialRocks,[log],[],key=>key,match).table.table;return [headers.includes('Depth match'),rows[0][headers.indexOf('Depth match')]];};
  assert.deepEqual(cells(match),[true,'applied']);
  assert.deepEqual(cells({...match,on:false}),[true,'not applied']);
});
