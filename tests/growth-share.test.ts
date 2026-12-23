import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arenaInviteUrl,openInviteStory,personalInviteUrl,storyInvite,type StoryBridge,type StoryParams} from '../src/community/growthShare.ts';

const page='https://example.com/vvr/?test=1#fragment';
const ref='ref_123456';
const link=personalInviteUrl(ref)!;
const initData=(is_premium:boolean)=>new URLSearchParams({user:JSON.stringify({id:123456,is_premium})}).toString();
function bridge(isPremium:boolean,version=true){
 const calls:unknown[][]=[];
 const api:StoryBridge={initData:initData(isPremium),isVersionAtLeast:v=>v==='7.8'&&version,shareToStory:(...args)=>{calls.push(args)}};
 return {api,calls};
}
test('preserve the existing referral parameter, reject generic, invalid and injected ones',()=>{
 assert.equal(link,'https://t.me/VikingRomeGame?startapp=ref_123456');
 for(const invalid of [null,'','src_tiktok','ref_','ref_hijack&foo=evil','ref_../../x', 'ref_'+'x'.repeat(509)])assert.equal(personalInviteUrl(invalid),null);
 assert.equal(personalInviteUrl('ref_123-abc_X'), 'https://t.me/VikingRomeGame?startapp=ref_123-abc_X');
});
test('Arena invitation is an ordinary Telegram chat share; it opens the game, not a fabricated match',()=>{
 for(const lang of ['ru','en'] as const){
  const share=new URL(arenaInviteUrl(link,lang));
  assert.equal(share.origin,'https://t.me');assert.equal(share.pathname,'/share/url');
  assert.equal(share.searchParams.get('url'),link);
  assert.match(share.searchParams.get('text')!,lang==='en'?/Arena/:/Арену/);
 }
});
test('premium story gets the exact referral widget, artwork and caption in both languages',()=>{
 for(const lang of ['ru','en'] as const){
  const {api,calls}=bridge(true);
  assert.equal(openInviteStory(api,page,link,lang),true);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'https://example.com/vvr/art/vvr-invite-story.png');
  assert.deepEqual((calls[0][1] as StoryParams).widget_link,{url:link,name:lang==='en'?'Play':'Играть'});
 }
});
test('standard account keeps the whole personal address in caption without a prohibited widget',()=>{
 const {api,calls}=bridge(false);
 const story=storyInvite(api,page,link,'ru')!;
 assert.ok(story.params.text.endsWith(link));assert.ok(story.params.text.length<=200);
 assert.equal(story.params.widget_link,undefined);
 assert.equal(openInviteStory(api,page,link,'ru'),true);
 assert.equal(calls.length,1);
});
test('disabled, unsupported, oversize, unsafe or failing native launch never claims success',()=>{
 const {api,calls}=bridge(true,false);
 assert.equal(openInviteStory(api,page,link,'en'),false);
 assert.equal(calls.length,0);
 const supported=bridge(true).api;
 for(const wrong of [null,'https://evil.example/?startapp=ref_123','https://t.me/VikingRomeGame?startapp=ref_123&x=1',personalInviteUrl('ref_'+'x'.repeat(300))]){
  assert.equal(storyInvite(supported,page,wrong,'en'),null);
 }
 assert.equal(storyInvite(supported,'http://localhost:5173/',link,'en'),null);
 assert.equal(storyInvite(undefined,page,link,'en'),null);
 assert.equal(openInviteStory({...supported,shareToStory:()=>{throw Error('unsupported')}},page,link,'en'),false);
 assert.equal(storyInvite({...supported,initData:''},page,link,'en'),null);
 assert.equal(storyInvite({...supported,initData:'user=broken'},page,link,'en')?.params.widget_link,undefined);
});
