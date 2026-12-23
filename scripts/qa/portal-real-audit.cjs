const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const target=process.env.VVR_PORTAL_PREVIEW;
const urls={crazygames:'https://sdk.crazygames.com/crazygames-sdk-v3.js',gamepix:'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js',playgama:'https://bridge.playgama.com/v2/stable/playgama-bridge.js'};
assert.ok(urls[target]);const dir=path.join('.tmp','portal-real',target),html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
assert.ok(html.includes('REAL SDK LOCAL TEST ONLY'));assert.ok(html.includes('Content-Security-Policy'));assert.ok(html.includes(urls[target]));
for(const [id,url] of Object.entries(urls))if(id!==target)assert.ok(!html.includes(url));
assert.ok(!html.includes('telegram.org'));assert.ok(!html.includes('type="module"'));
const entry=/data-entry="([^"]+)"/.exec(html)?.[1];assert.ok(entry?.startsWith('./assets/'));assert.ok(fs.existsSync(path.join(dir,entry)));
assert.ok(html.includes('data-sdk="'+urls[target]+'"'),'SDK URL must be declared in bootstrap data, not parser-blocking');
assert.ok(!html.includes('src="'+urls[target]+'"'),'SDK must load asynchronously after loader markup');
assert.ok(html.indexOf('id="vvr-portal-loading"')<html.indexOf('vvr-sdk-bootstrap.js'));
assert.ok(html.includes('id="root" inert aria-busy="true"'));
assert.ok(fs.existsSync(path.join(dir,'vvr-portal-loading.css')));
if(target==='gamepix'){assert.ok(html.indexOf('vvr-gamepix-config.js')<html.indexOf('vvr-sdk-bootstrap.js'));assert.ok(html.includes('user-scalable=no'));}
if(target==='playgama')assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'playgama-bridge-config.json'),'utf8')),{});
const boot=fs.readFileSync(path.join(dir,'vvr-sdk-bootstrap.js'),'utf8');
assert.ok(boot.includes('SDK TEST ONLY: not a submission or production build'));
console.log(target,'isolated HTML, official CDN, gated entry, no Telegram, no other SDK script');
