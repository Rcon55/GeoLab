import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sortTableRows} from '../src/workspace/tableSort.ts';

const collator = new Intl.Collator('en', {numeric:true,sensitivity:'base'});

test('numeric table sorting uses the source decimal and leaves empty cells last',()=>{
 const rows = [['ten','10,5'],['empty',' '],['two','2,5'],['negative','-3'],['tie','2,5']];
 const sorted = direction => sortTableRows(rows.map(row=>({row})),{column:1,direction},',',collator).map(({row})=>row[0]);
 assert.deepEqual(sorted('ascending'),['negative','two','tie','ten','empty']);
 assert.deepEqual(sorted('descending'),['ten','two','tie','negative','empty']);
 assert.equal(rows[0][0],'ten');
});

test('table text sorting handles natural label order and stable ties',()=>{
 const rows = [['B10'],[''],['a'],['b2'],['A']];
 assert.deepEqual(sortTableRows(rows.map(row=>({row})),{column:0,direction:'ascending'},'.',collator).flatMap(({row})=>row),['a','A','b2','B10','']);
});
