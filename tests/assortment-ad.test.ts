import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adPostback} from '../supabase/functions/_shared/assortment';

const attempt='0f8e5a2c-1111-4222-8333-444455556666';
const url=(q:string)=>new URL('https://x.supabase.co/functions/v1/vvr-community/rewarded-ad-postback?'+q);

test('Monetag postback: only the secret, our zone, our attempt and a paid or unpaid impression are accepted', async () => {
  const ok=`key=s3cret&ymid=${attempt}&zone=123456&reward=valued`;
  assert.deepEqual(await adPostback(url(ok),'s3cret','123456'),{status:'accepted',attempt,receipt:'monetag:'+attempt,valued:true,price:null});
  // Unpaid impressions are accepted and recorded apart; the view still needs the SDK's finished show (vvr_rewarded_ad_done).
  assert.deepEqual(await adPostback(url(ok.replace('valued','non_valued')+'&price=0.0042'),'s3cret','123456'),
    {status:'accepted',attempt,receipt:'monetag:'+attempt,valued:false,price:0.0042});
  assert.equal((await adPostback(url(ok.replace('s3cret','guess')),'s3cret','123456')).status,'forbidden');
  assert.equal((await adPostback(url(ok),undefined,'123456')).status,'forbidden','not configured');
  assert.equal((await adPostback(url(ok.replace('valued','not_valued')),'s3cret','123456')).status,'ignored','unknown reward types');
  assert.equal((await adPostback(url(ok.replace('valued','')),'s3cret','123456')).status,'ignored');
  assert.equal((await adPostback(url(ok.replace('123456','999')),'s3cret','123456')).status,'ignored');
  assert.equal((await adPostback(url(ok.replace(attempt,'123456789')),'s3cret','123456')).status,'ignored','telegram ids are never ymid');
  const bad=await adPostback(url(ok+'&price=-1'),'s3cret','123456');
  assert.equal(bad.status==='accepted'&&bad.price,null,'a malformed price is dropped');
});
