import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditGamePixDist } from './gamepix-dist-audit.mjs';

// Intentionally fictional SDK endpoint for offline fixtures, not an integration URL.
const sdkUrl='https://sdk.example.test/gamepix.js';
const sdkTag='<script src="'+sdkUrl+'"></script>';
const appTag='<script type="module" src="./assets/app.js"></script>';
const good=sdkTag+appTag;

async function fixture(t, files) {
  const root=await mkdtemp(join(tmpdir(),'vvr-gamepix-audit-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  for(const [name,body] of Object.entries(files)) {
    const path=join(root,name);
    await mkdir(join(path,'..'),{recursive:true});
    await writeFile(path,body);
  }
  return root;
}
const codes = r=>r.errors.map(e=>e.code);

test('clean unpacked bundle passes static preflight', async t=>{
  const dir=await fixture(t,{'index.html':good,'assets/app.js':'console.log("ready")','assets/style.css':'body{}'});
  const result=await auditGamePixDist(dir,{sdkUrl});
  assert.deepEqual(result,{ok:true,textFiles:3,observedOrigins:['https://sdk.example.test'],errors:[]});
});
test('root entry and explicit SDK required',async t=>{
  const dir=await fixture(t,{'nested/index.html':good});
  assert.ok(codes(await auditGamePixDist(dir,{sdkUrl})).includes('missing-index'));
  await assert.rejects(auditGamePixDist(dir),/explicitly verified/);
  await assert.rejects(auditGamePixDist(dir,{sdkUrl:'http://example.test/sdk.js'}),/HTTPS/);
});
test('existing Telegram entry would fail for SDK order and foreign script',async t=>{
  const dir=await fixture(t,{'index.html':'<script src="https://telegram.org/js/telegram-web-app.js"></script>'+sdkTag+appTag});
  const found=codes(await auditGamePixDist(dir,{sdkUrl}));
  for(const expected of ['telegram-sdk','sdk-order','external-script']) assert.ok(found.includes(expected),expected);
});
test('wrong SDK, duplicate and async/defer/module SDK fail',async t=>{
  for(const index of [appTag, sdkTag+sdkTag, sdkTag.replace('<script','<script async'),sdkTag.replace('<script','<script defer'),sdkTag.replace('<script','<script type="module"')]){
    const dir=await fixture(t,{'index.html':index});
    assert.equal((await auditGamePixDist(dir,{sdkUrl})).ok,false,index);
  }
});
test('JSON and comments are not executable scripts; attribute lookalikes cannot fake SDK',async t=>{
  const dir=await fixture(t,{'index.html':'<!--<script src="ignored.js"></script>--><script type="application/json">{}</script>'+good,'assets/app.js':'void 0;'});
  assert.equal((await auditGamePixDist(dir,{sdkUrl})).ok,true);
  const bad=await fixture(t,{'index.html':'<script data-src="'+sdkUrl+'"></script>'+appTag});
  assert.equal((await auditGamePixDist(bad,{sdkUrl})).ok,false);
});
test('minified bundles and source maps catch incompatible SDK and payment markers',async t=>{
  const dir=await fixture(t,{'index.html':good,'assets/app.js':'const a="@tonconnect/ui";const b="stars_invoice";const c="https:\\/\\/monetag.com";','assets/app.js.map':'{"sources":["https://googletagmanager.com/a.js","usdt_withdraw"]}'});
  const result=await auditGamePixDist(dir,{sdkUrl});
  for(const expected of ['ton-connect','telegram-payment','third-party-ads','third-party-analytics','crypto-payment']) assert.ok(codes(result).includes(expected),expected);
});
test('protocol-relative, data and other third-party script tags rejected',async t=>{
  const dir=await fixture(t,{'index.html':good+'<script src="//cdn.example.test/other.js"></script><script src="data:text/javascript,alert(1)"></script>'});
  assert.equal(codes(await auditGamePixDist(dir,{sdkUrl})).filter(x=>x==='external-script').length,2);
});
test('reject symbolic links instead of trusting external files',async t=>{
  const dir=await fixture(t,{'index.html':good});
  await symlink(join(dir,'index.html'),join(dir,'alias.html'));
  assert.ok(codes(await auditGamePixDist(dir,{sdkUrl})).includes('symlink'));
});
test('SDK-only, absent local entry and root-relative scripts are not valid packs',async t=>{
  const only=await fixture(t,{'index.html':sdkTag});
  assert.ok(codes(await auditGamePixDist(only,{sdkUrl})).includes('missing-app'));
  const absent=await fixture(t,{'index.html':good});
  assert.ok(codes(await auditGamePixDist(absent,{sdkUrl})).includes('missing-script'));
  const absolute=await fixture(t,{'index.html':sdkTag+appTag.replace('./assets','/assets'),'assets/app.js':'void 0;'});
  assert.ok(codes(await auditGamePixDist(absolute,{sdkUrl})).includes('absolute-script'));
});
test('entity-encoded external scripts and deceptive local origin are rejected',async t=>{
  const dir=await fixture(t,{'index.html':good+'<script src="https&#58;//cdn.example.test/other.js"></script><script src="https://bundle.invalid/assets/app.js"></script>','assets/app.js':'void 0;'});
  assert.equal(codes(await auditGamePixDist(dir,{sdkUrl})).filter(x=>x==='external-script').length,2);
});
test('static origin inventory includes HTTPS/WSS only and never prints query or credentials',async t=>{
  const dir=await fixture(t,{'index.html':good,'assets/app.js':'const a="https://api.example.test/foo?secret=private";const b="wss://arena.example.test:9443/ws";const c="https://private:password@hidden.example.test/";'});
  const result=await auditGamePixDist(dir,{sdkUrl});
  assert.deepEqual(result.observedOrigins,['https://api.example.test','https://sdk.example.test','wss://arena.example.test:9443']);
});
test('official manual lifecycle configuration may precede SDK but arbitrary inline code may not',async t=>{
  const config='<script>window.GamePixConfig = { lifecycle: \'manual\' };</script>';
  const dir=await fixture(t,{'index.html':config+good,'assets/app.js':'void 0;'});
  assert.equal((await auditGamePixDist(dir,{sdkUrl})).ok,true);
  const invalid=await fixture(t,{'index.html':config.replace('</script>','localStorage.clear();</script>')+good,'assets/app.js':'void 0;'});
  assert.ok(codes(await auditGamePixDist(invalid,{sdkUrl})).includes('sdk-order'));
});
