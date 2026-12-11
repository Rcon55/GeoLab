import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogEndpoint} from '../src/publishedCatalog.ts';
test('only configured public catalog endpoint and publishable key',()=>{
 const u=new URL(catalogEndpoint('https://example.supabase.co','sb_publishable_test'));
 assert.equal(u.pathname,'/rest/v1/geolab_published_catalog');
 assert.equal(u.searchParams.get('limit'),'100');
 assert.throws(()=>catalogEndpoint('https://example.supabase.co','sb_secret_test'));
 assert.throws(()=>catalogEndpoint('https://example.supabase.co.evil.invalid','sb_publishable_test'));
});
