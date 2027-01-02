import test from 'node:test';
import assert from 'node:assert/strict';
import {checkHorizons,checkRocks,differences,takeItems} from '../src/dictionary/lists.ts';
import {listCsv,reviewList} from '../src/dictionary/listCsv.ts';
import {compareSets,freshSet,listOf,readSet,readSetText,saveList,writeSet} from '../src/dictionary/set.ts';
import {arrangeUnits,dropUnit,initialUnits,levelsOf,moveTops,nestUnit,shownUnits,swapUnits} from '../src/picking/stratigraphy.ts';
import {initialRocks,moveRocks,rockLabel} from '../src/picking/layering.ts';
import ru from '../src/ru.ts';

const t=text=>ru[text]??text,bytes=text=>new TextEncoder().encode(text),ids=list=>list.map(({id})=>id);
const unit=(id,parent,patch)=>({id,index:'',name:id,color:'#aabbcc',note:'',...parent&&{parent},...patch});
const units=[unit('K2'),unit('K1'),unit('A','K1'),unit('A1','A'),unit('B','K1'),unit('J3')];
const rocks=[...initialRocks,{id:'rock-1',code:'т',name:'Туф',color:'#112233',pattern:'crosses'}];
const translated=(message)=>{assert.ok(ru[message],message);return true;};
/** Every message exists in Russian too. */
const refused=(action,pattern)=>assert.throws(action,error=>{assert.match(error.message,pattern);return translated(error.message);});

test('the outline keeps nested horizons inside their parent',()=>{
  assert.equal(checkHorizons(units),undefined);
  assert.deepEqual([...levelsOf(units).values()],[0,0,1,2,1,0]);
  assert.deepEqual(ids(swapUnits(units,'K1',1)),['K2','J3','K1','A','A1','B']);
  assert.deepEqual(ids(swapUnits(units,'B',-1)),['K2','K1','B','A','A1','J3']);
  assert.deepEqual(ids(nestUnit(units,'K1','K2')),['K2','K1','A','A1','B','J3']);
  const out=nestUnit(units,'A','');
  assert.deepEqual([ids(out),levelsOf(out).get('A1')],[['K2','K1','B','A','A1','J3'],1]);
  const without=dropUnit(units,'A');
  assert.equal(without.find(({id})=>id==='A1').parent,'K1');
  assert.ok(!('parent' in dropUnit(units,'K1').find(({id})=>id==='B')));
  assert.throws(()=>nestUnit(units,'K1','A'));
  assert.deepEqual(arrangeUnits(initialUnits),initialUnits);
  // The table names the parent of a marked formation.
  assert.deepEqual(ids(shownUnits(units,{tops:[{unit:'B',depth:1,sure:true}],base:null},'')),['K1','A','A1','B']);
});

test('wrong lists are refused with a translated reason',()=>{
  refused(()=>checkHorizons([unit('A','A')]),/circle/);
  refused(()=>checkHorizons([unit('A','X')]),/parent/);
  refused(()=>checkHorizons([unit('A','B'),unit('B')]),/inside its parent/);
  refused(()=>checkHorizons([unit('A'),unit('B',undefined,{name:'a'})]),/repeated/);
  refused(()=>checkHorizons([unit('A',undefined,{name:''})]),/not valid/);
  refused(()=>checkRocks([...rocks,{...rocks.at(-1),id:'rock-2',name:'Other',code:'Т'}]),/two rocks/);
  refused(()=>checkRocks([{...rocks[0],pattern:'toString'}]),/not valid/);
  refused(()=>checkRocks([{...rocks[0],color:'red'}]),/not valid/);
});

test('a set keeps whole lists, and the built-in list takes no place in it',()=>{
  const empty=freshSet('S'),set=saveList(saveList(empty,'rocks',rocks),'horizons',units);
  assert.deepEqual(readSetText(JSON.stringify(writeSet(set))),set);
  assert.equal(saveList(set,'rocks',initialRocks).rocks,null);
  assert.equal(listOf(empty,'horizons'),initialUnits);
  assert.deepEqual(compareSets(empty,saveList(empty,'rocks',rocks)),{added:1,changed:0,same:10,absent:0});
  assert.deepEqual(compareSets(saveList(empty,'rocks',rocks),empty),{added:0,changed:0,same:10,absent:1});
  assert.equal(compareSets(empty,empty).same,0);
  const {rocks:_,horizons:__,...second}=writeSet(empty);
  assert.deepEqual(readSet({...second,version:2}),empty);
  refused(()=>readSet({...writeSet(set),version:2}),/does not know/);
  refused(()=>readSet({...writeSet(set),rocks:[{...rocks[0],extra:1}]}),/does not know/);
  refused(()=>readSet({...writeSet(set),rocks:{}}),/damaged/);
});

test('only the chosen differences come, in both directions',()=>{
  const changed=rocks.map(rock=>rock.id==='sandstone'?{...rock,color:'#ffff00'}:rock);
  assert.deepEqual(differences('rocks',initialRocks,changed),[{id:'sandstone',way:'changed'},{id:'rock-1',way:'new'}]);
  assert.deepEqual(differences('rocks',changed,initialRocks).at(-1),{id:'rock-1',way:'gone'});
  const taken=takeItems('rocks',initialRocks,changed,new Set(['rock-1']));
  assert.equal(taken.at(-1).name,'Туф');assert.equal(taken[0],initialRocks[0]);
  const few=[unit('K2'),unit('J3')];
  // A formation brings its parent and stands where its own list puts it.
  assert.deepEqual(ids(takeItems('horizons',few,units,new Set(['A']))),['K2','K1','A','J3']);
  assert.deepEqual(ids(takeItems('horizons',[unit('J3'),unit('K2'),unit('own')],units,new Set(['']))),['K2','J3','own']);
  assert.deepEqual(differences('horizons',[unit('J3'),unit('K2')],few),[{id:'',way:'order'}]);
  assert.deepEqual(differences('horizons',units,units),[]);
});

test('beds and tops follow a replacement',()=>{
  const beds={beds:[{rock:'a'},{rock:null},{rock:'b'}]},moves=new Map([['a','b'],['b',null]]);
  assert.deepEqual(moveRocks(beds,moves).beds.map(({rock})=>rock),['b',null,null]);
  assert.equal(moveRocks(beds,new Map()),beds);
  const strata={id:'s',logId:'l',base:500,tops:[{unit:'A',depth:100,sure:false},{unit:'B',depth:200,sure:true}]};
  assert.deepEqual(moveTops(strata,new Map([['A','K1']])).tops[0],{unit:'K1',depth:100,sure:false});
  assert.throws(()=>moveTops(strata,new Map([['A','B']])));
  assert.equal(moveTops(strata,new Map([['A',null],['B',null]])).base,null);
  assert.equal(rockLabel(rocks.at(-1),t),'т Туф');assert.equal(rockLabel(rocks[0],t),'Песчаник');
});

const review=(kind,present,text)=>{let last=0;const found=reviewList(kind,present,bytes(text),[t],()=>'new-'+ ++last);for(const row of found.rows)if(row.status==='error')translated(row.message);return found;};
test('rocks are read from a table in either language',()=>{
  const {rows,ignored,next}=review('rocks',initialRocks,'код;название;цвет;штриховка;кто\nп;Песчаник;;;я\nт;Туф;#112233;'+t('Crosses')+';я\nг;clay;;;\n');
  assert.deepEqual(rows.map(({status})=>status),['changed','new','changed']);
  assert.deepEqual(rows[0].columns,['code']);assert.deepEqual(ignored,['кто']);
  assert.deepEqual(next[0],{...initialRocks[0],code:'п'});
  assert.deepEqual(next.at(-1),{id:'new-1',code:'т',name:'Туф',color:'#112233',pattern:'crosses'});
  const broken=review('rocks',rocks,'code;name;color;pattern\nТ;Sandstone;;\nq;Чужая;red;\nw;Другая;;zigzag\ne;;;\nr;Siltstone;;\nr;Marl;;\ny;Siltstone;;\n');
  assert.deepEqual(broken.rows.map(({status})=>status),['error','error','error','error','changed','error','error']);
  assert.deepEqual(broken.rows[0].values,{code:'Т',name:'Туф',other:'Песчаник'});
  // Codes can change places inside one file.
  const pair=[{...initialRocks[0],code:'a'},{...initialRocks[1],code:'b'}];
  assert.deepEqual(review('rocks',pair,'code;name\nb;Sandstone\na;Siltstone\n').next.map(({code})=>code),['b','a']);
  refused(()=>review('rocks',rocks,'code;color\na;#112233\n'),/needs the column name/);
});
test('horizons are read with their parents, and a missing parent is an error',()=>{
  const {rows,next}=review('horizons',initialUnits,'index;name;parent\nK₁;Lower Cretaceous;\nА;Свита А;Нижний мел\nА1;Пачка А1;Свита А\nЮ;Свита Ю;J₃\n?;Свита Б;Нет такой\n;Пачка Б1;Свита Б\n');
  assert.deepEqual(rows.map(({status})=>status),['same','new','new','new','error','error']);
  assert.equal(rows[4].values.name,'Нет такой');
  const at=next.findIndex(({id})=>id==='lower-cretaceous');
  assert.deepEqual(next.slice(at,at+5).map(({name,id})=>name||id),['lower-cretaceous','Свита А','Пачка А1','upper-jurassic','Свита Ю']);
  assert.equal(next.length,initialUnits.length+3);
  const circle=review('horizons',units,'name;parent\nK1;A\n');
  assert.match(circle.rows[0].message,/circle/);assert.deepEqual(circle.next,units);
  // A table without the column leaves the nesting as it is.
  assert.deepEqual(review('horizons',units,'name;note\nA;x\n').next.map(({parent})=>parent),units.map(({parent})=>parent));
});
test('a saved table gives back the same list in both languages',()=>{
  for(const tongue of [text=>text,t])for(const [kind,list] of [['rocks',rocks],['horizons',units],['horizons',initialUnits]]){
    const back=review(kind,list,listCsv(kind,list,tongue));
    assert.ok(back.rows.every(({status})=>status==='same'),kind);assert.deepEqual(back.next,list);
  }
});
