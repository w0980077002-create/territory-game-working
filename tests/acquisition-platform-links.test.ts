import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acquisitionChannels,acquisitionLink,acquisitionSource} from '../src/core/analyticsBus';

test('promotional links point to VIKING VS ROME and round-trip every channel',()=>{
 assert.equal(new Set(acquisitionChannels.map(item=>item.id)).size,acquisitionChannels.length);
 for(const {id} of acquisitionChannels){
  const url=new URL(acquisitionLink(id));
  assert.equal(url.origin,'https://t.me');
  assert.equal(url.pathname,'/VikingRomeGame');
  assert.equal(acquisitionSource(url.searchParams.get('startapp')),id);
 }
});
test('malformed channels cannot generate ambiguous or injected parameters',()=>{
 for(const invalid of ['', 'UPPER', 'a&startapp=src_x', 'a'.repeat(21), 'a b', 'a/b']){
  assert.throws(()=>acquisitionLink(invalid));
 }
 assert.equal(acquisitionSource(null),'direct');
 assert.equal(acquisitionSource('ref_123'),'referral');
});
test('custom campaign identifiers remain compatible',()=>{
 const url=new URL(acquisitionLink('battle_youtube'));
 assert.equal(acquisitionSource(url.searchParams.get('startapp')),'battle_youtube');
});
