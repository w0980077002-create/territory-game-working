import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';

// A browser-like global for the adapters: window/document event targets and a switchable Telegram bridge.
const win=new EventTarget() as EventTarget&{Telegram?:unknown};
const doc=new EventTarget() as EventTarget&{hidden:boolean};
doc.hidden=false;
Object.assign(globalThis,{window:win,document:doc});
const {PLATFORM_PLAN,detectPlatform,platform,platformFor}=await import('../src/platform');

const signed='user='+encodeURIComponent(JSON.stringify({id:42}))+'&start_param=src_threads';

test('detection: signed Telegram always wins; then a native store shell; then a storefront build; else the website',()=>{
 assert.equal(detectPlatform({telegramInitData:signed}),'telegram');
 assert.equal(detectPlatform({telegramInitData:signed,nativePlatform:'android',buildTarget:'playgama'}),'telegram');
 assert.equal(detectPlatform({nativePlatform:'android'}),'android');
 assert.equal(detectPlatform({nativePlatform:'ios'}),'ios');
 assert.equal(detectPlatform({nativePlatform:'web',buildTarget:'playgama'}),'playgama');
 assert.equal(detectPlatform({telegramInitData:''}),'web','an unsigned Telegram bridge is not a session');
 assert.equal(detectPlatform({}),'web');
 assert.equal(detectPlatform({buildTarget:'something-else'}),'web');
});

test('plan: Telegram keeps Stars, TON, Monetag and cloud saves; nothing is live elsewhere until approved',()=>{
 assert.deepEqual(PLATFORM_PLAN.telegram,{auth:{live:'telegram',planned:[]},payments:{live:['telegram_stars','ton'],planned:[]},
  ads:{live:'monetag',planned:[]},cloud:{live:'telegram_cloud'}});
 for(const id of ['web','android','ios','playgama'] as const){
  const plan=PLATFORM_PLAN[id];
  assert.equal(plan.auth.live,null,id);assert.deepEqual(plan.payments.live,[],id);assert.equal(plan.ads.live,null,id);assert.equal(plan.cloud.live,null,id);
  // Every storefront can be linked to the one existing account, and none plans Stars or TON outside Telegram.
  assert.ok(plan.auth.planned.includes('telegram'),id);
  assert.ok(!plan.payments.planned.some(p=>p==='telegram_stars'||p==='ton'),id);
 }
 assert.deepEqual(PLATFORM_PLAN.android.payments.planned,['google_play_billing']);
 assert.deepEqual(PLATFORM_PLAN.ios.payments.planned,['app_store_iap']);
 assert.deepEqual(PLATFORM_PLAN.playgama.payments.planned,['playgama']);
 assert.deepEqual(PLATFORM_PLAN.playgama.ads.planned,['playgama']);
});

test('guest storefronts play the whole game locally: no sign-in, purchase, ad or off-device copy',async()=>{
 for(const id of ['web','android','ios','playgama'] as const){
  const p=platformFor(id);
  assert.equal(p.id,id);
  assert.equal(p.auth.signed(),false);assert.equal(p.auth.credential(),null);assert.equal(p.auth.startParam(),null);
  assert.deepEqual(p.payments.providers,[]);assert.equal(p.payments.openInvoice,null);
  assert.equal(p.ads.provider,null);assert.equal(p.storage.provider,null);assert.equal(p.lifecycle.requestMessages,null);
  assert.deepEqual(await p.storage.read(),{status:'unavailable'});
  const outcome=await new Promise(resolve=>void p.storage.save('{}',(ok,reason)=>resolve({ok,reason})));
  assert.deepEqual(outcome,{ok:false,reason:'failed'});
 }
});

test('Telegram adapter reads the live bridge: session, launch link, invoice, reminders permission',()=>{
 win.Telegram=undefined;
 assert.equal(platform().id,'web','no bridge yet');
 const calls:string[]=[];
 win.Telegram={WebApp:{initData:signed,ready(){},expand(){},
  openInvoice(link:string,done:(s:string)=>void){calls.push('invoice:'+link);done('cancelled')},
  requestWriteAccess(done:(g:boolean)=>void){calls.push('write');done(true)}}};
 const p=platform();
 assert.equal(p.id,'telegram','a bridge that appears later is still seen');
 assert.equal(p.auth.signed(),true);
 assert.deepEqual(p.auth.credential(),{provider:'telegram',initData:signed});
 assert.equal(p.auth.startParam(),'src_threads');
 assert.deepEqual(p.payments.providers,['telegram_stars','ton']);
 let status='';p.payments.openInvoice!('https://t.me/$abc',s=>{status=s});
 assert.equal(status,'cancelled');
 let granted=false;p.lifecycle.requestMessages!(g=>{granted=g});
 assert.ok(granted);
 assert.deepEqual(calls,['invoice:https://t.me/$abc','write']);
 assert.equal(p.ads.provider,'monetag');assert.equal(p.storage.provider,'telegram_cloud');
 // Without openInvoice (an old client) no purchase is offered, as before.
 win.Telegram={WebApp:{initData:signed,ready(){},expand(){}}};
 assert.equal(platform().payments.openInvoice,null);assert.deepEqual(platform().payments.providers,[]);
 win.Telegram=undefined;
});

test('resume: browser events and Telegram `activated` reach the handler until unsubscribed',()=>{
 const bridge=new EventTarget();
 win.Telegram={WebApp:{initData:signed,ready(){},expand(){},
  onEvent:(n:string,f:()=>void)=>bridge.addEventListener(n,f),offEvent:(n:string,f:()=>void)=>bridge.removeEventListener(n,f)}};
 let n=0;const stop=platform().lifecycle.onResume(()=>{n++});
 for(const [target,event] of [[doc,'visibilitychange'],[win,'focus'],[win,'pageshow'],[bridge,'activated']] as const)target.dispatchEvent(new Event(event));
 assert.equal(n,4);
 stop();
 for(const [target,event] of [[doc,'visibilitychange'],[win,'focus'],[win,'pageshow'],[bridge,'activated']] as const)target.dispatchEvent(new Event(event));
 assert.equal(n,4);
 win.Telegram=undefined;
});

test('game code reaches Telegram only through the platform layer (no new direct imports)',()=>{
 // Telegram internals (cloud chunks, viewport, the account key in save names) and files that move to the layer once
 // the open release #207 has landed. Adding a file here needs a reason.
 const allowed=new Set(['src/platform/adapters.ts','src/platform/detect.ts','src/core/telegramViewport.ts','src/core/lootStorage.ts',
  'src/core/profile.ts','src/arena/client.ts',
  'src/community/client.ts','src/ui/App.tsx','src/ui/CommunityPanel.tsx','src/ui/ReferralPanel.tsx','src/main.tsx']);
 const files:string[]=[];
 const walk=(dir:string)=>{for(const name of readdirSync(dir)){const path=join(dir,name);
  if(statSync(path).isDirectory())walk(path);else if(/\.tsx?$/.test(name))files.push(path)}};
 walk('src');
 const direct=files.filter(f=>f!=='src/core/telegram.ts'&&/from '(\.\.?\/)+(core\/)?telegram'|window\.Telegram/.test(readFileSync(f,'utf8')));
 assert.deepEqual(direct.filter(f=>!allowed.has(f)),[],'use platform() instead');
 // Account names stay as they were: a Telegram player keeps the same save key.
 assert.match(readFileSync('src/core/profile.ts','utf8'),/SAVE_KEY=LEGACY_SAVE_KEY\+\(isolatedProfile\?':test:'\+requested:telegramProfile\?':telegram:'\+telegramProfile:''\)/);
});
