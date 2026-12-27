const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync('scripts/portal-sdk-bootstrap.js','utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function run({target='crazygames',host='preview.crazygames.com',protocol='https:',search='',mode='cabinet',embedded=true,cgEnv='crazygames',pgId='qa_tool',locale,browserLang='ru-RU',around=[]}={}){
 const scripts=[],root={setAttribute(){},inert:true},overlay={dataset:{}},message={setAttribute(){}};
 const window={CrazyGames:{SDK:{environment:cgEnv,init:async()=>{},user:{systemInfo:{locale}},game:{loadingStart(){}}}},
 GamePixConfig:{lifecycle:'manual'},GamePix:{lifecycle:{loading:n=>n},events:{},lang:()=>'en'},
 bridge:{initialize:async()=>{},setGameLoadingProgress(){},platform:{id:pgId,language:'en'},storage:{get:async()=>[null],set:async()=>true}}};
 window.top=embedded?{}:window;
 const context={window,location:{hostname:host,protocol,search,ancestorOrigins:around},navigator:{language:browserLang},URLSearchParams,URL,
 document:{currentScript:{dataset:{mode,target,entry:'./assets/game.js',sdk:'https://sdk.example.invalid/sdk.js'}},
 getElementById:id=>id==='root'?root:id==='vvr-portal-loading'?overlay:message,
 createElement:()=>({remove(){}}),head:{appendChild(s){scripts.push(s);if(s.type!=='module')queueMicrotask(()=>s.onload())}}},
 console:{error(){}},setTimeout:()=>1,clearTimeout(){}};
 vm.runInNewContext(code,context);await flush();await flush();
 return {scripts,root,status:window.__VVR_SDK_BOOT__};
}
test('cabinet refuses wrong host, HTTP, top-level, mock and local overrides before network',async()=>{
 for(const settings of [
 {host:'localhost'},{host:'crazygames.com.evil.invalid'},{host:'fakecrazygames.com'},{protocol:'http:'},{embedded:false},
 {target:'unknown'},{search:'?useLocalSdk=true'},{search:'?hero=admin'},{search:'?platform_id=mock'},
 {target:'playgama',host:'demo.playgama.com',search:'?platform_id=mock'},{mode:'invalid'}
 ]){const r=await run(settings);assert.equal(r.scripts.length,0,JSON.stringify(settings));assert.ok(r.status.error);assert.equal(r.root.inert,true)}
});
test('local build still refuses vendor host; accepts loopback',async()=>{
 assert.equal((await run({mode:'local'})).scripts.length,0);
 assert.equal((await run({mode:'local',host:'127.0.0.1',protocol:'http:',embedded:false,cgEnv:'local'})).status.initialized,true);
});
test('cabinet checks provider environment before game module',async()=>{
 for(const settings of [{cgEnv:'local'},{target:'playgama',host:'qa.playgama.com',pgId:'mock'}]){
 const r=await run(settings);assert.equal(r.scripts.length,1);assert.ok(r.status.error);assert.equal(r.status.initialized,false);
 }
});
test('guard control paths accept expected fake QA contexts (unit only, not real cabinet acceptance)',async()=>{
 for(const settings of [{},{target:'gamepix',host:'preview.gamepix.com'},{target:'playgama',host:'qa.playgama.com'},
 {target:'playgama',host:'playgama.com',pgId:'playgama_sandbox',search:'?platform_id=playgama_sandbox'}]){
 const r=await run(settings);assert.equal(r.status.error,null);assert.equal(r.scripts.length,2);assert.equal(r.scripts[1].type,'module');
 }
});

test('CrazyGames SDK locale selects Russian only when supported; absent or unsupported falls back to English',async()=>{
 for(const [locale,browserLang,expected] of [['ru-RU','en-US','ru'],['en-US','ru-RU','en'],['de-DE','ru-RU','en'],[undefined,'ru-RU','en'],[null,'ru-RU','en'],[42,'ru-RU','en']]){
  const r=await run({locale,browserLang});assert.equal(r.status.error,null);assert.equal(r.status.language,expected);
 }
});
test('GamePix host preview: needs a GamePix page or a GamePix page around it, refuses everything else',async()=>{
 const base={target:'gamepix',mode:'host-preview'};
 for(const settings of [{host:'localhost',protocol:'http:'},{host:'127.0.0.1'},{host:'games.gamepix.com',embedded:false},{host:'games.gamepix.com',protocol:'http:'},{host:'fakegamepix.com'},
  {host:'cdn.example.net',around:['https://gamepix.com.example.org']},{host:'cdn.example.net',around:['http://www.gamepix.com']},{host:'games.gamepix.com',search:'?hero=admin'},{host:'games.gamepix.com',target:'playgama'}]){
  const r=await run({...base,...settings});assert.equal(r.scripts.length,0,JSON.stringify(settings));assert.ok(r.status.error);assert.equal(r.root.inert,true)}
 for(const settings of [{host:'games.gamepix.com'},{host:'cdn.example.net',around:['https://my.gamepix.com']}]){
  const r=await run({...base,...settings});assert.equal(r.status.error,null);assert.deepEqual(r.scripts.map(s=>s.type),['module'],'Only the game: the SDK is already in the page')}
});
