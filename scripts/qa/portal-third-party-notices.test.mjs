import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {collectNotices} from './portal-third-party-notices.mjs';

function fixture(t){
 const root=mkdtempSync(path.join(tmpdir(),'vvr-notices-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const packages={};
 const add=(key,name,files={'LICENSE':'Copyright upstream; MIT\n'},version='1.2.3')=>{
  const dir=path.join(root,key);mkdirSync(dir,{recursive:true});
  packages[key]={version,license:'MIT'};
  writeFileSync(path.join(dir,'package.json'),JSON.stringify({name,version,license:'MIT'}));
  for(const [file,content] of Object.entries(files))writeFileSync(path.join(dir,file),content);
  writeFileSync(path.join(root,'package-lock.json'),JSON.stringify({packages}));
  return path.join(dir,'index.js');
 };
 const chunk=(ids,fileName='assets/index-a.js')=>({fileName,code:'/* built code */',modules:Object.fromEntries(ids.map(id=>[id,{}]))});
 const collect=(chunks,target='gamepix')=>collectNotices({root,target,chunks});
 return {root,add,chunk,collect};
}

test('actual module graph, scoped/nested keys, proxy IDs, original bytes and deterministic ordering',t=>{
 const {add,chunk,collect}=fixture(t);
 const react=add('node_modules/react','react',{'LICENSE':'MIT\nCopyright\n','NOTICE.txt':'Additional attribution\n'});
 const nested=add('node_modules/react/node_modules/@scope/actual','@scope/actual');
 add('node_modules/not-shipped','not-shipped');
 const a=chunk(['\0'+react+'?commonjs-proxy',nested,'\0commonjsHelpers.js']);
 const b=chunk([react],'assets/lazy-b.js');
 const result=collect([a,b]);
 assert.deepEqual(result.manifest.packages.map(p=>p.name),['react','@scope/actual']);
 assert.deepEqual(result.manifest.chunks[0].packages,['node_modules/react','node_modules/react/node_modules/@scope/actual']);
 assert.deepEqual(result.manifest.chunks[1].packages,['node_modules/react']);
 const notice=result.manifest.packages[0].files.find(n=>n.file.endsWith('NOTICE.txt'));
 assert.equal(result.assets.get(notice.file).toString(),'Additional attribution\n');
 assert.equal(result.assets.get('third-party/manifest.json'),collect([b,a]).assets.get('third-party/manifest.json'));
});

test('fails closed without a primary license',t=>{
 const {add,chunk,collect}=fixture(t);
 assert.throws(()=>collect([chunk([add('node_modules/a','a',{'NOTICE':'notice only'})])]),/Missing upstream license/);
});
test('fails closed on a changed installed version',t=>{
 const {root,add,chunk,collect}=fixture(t);const id=add('node_modules/a','a');
 writeFileSync(path.join(root,'node_modules/a/package.json'),JSON.stringify({name:'a',version:'2.0.0',license:'MIT'}));
 assert.throws(()=>collect([chunk([id])]),/Lock metadata mismatch/);
});
test('fails closed on an outside module and an untracked one',t=>{
 const {root,add,chunk,collect}=fixture(t);add('node_modules/a','a');
 assert.throws(()=>collect([chunk(['/another/node_modules/a/index.js'])]),/outside locked project/);
 assert.throws(()=>collect([chunk([path.join(root,'node_modules/b/index.js')])]),/Untracked/);
});
test('rejects symlinked notice',t=>{
 const {root,add,chunk,collect}=fixture(t);const id=add('node_modules/a','a',{});
 writeFileSync(path.join(root,'private.txt'),'secret');symlinkSync(path.join(root,'private.txt'),path.join(root,'node_modules/a/LICENSE'));
 assert.throws(()=>collect([chunk([id])]),/Nonregular/);
});
test('rejects unexpected chunk layout and empty module inventory',t=>{
 const {add,chunk,collect}=fixture(t);const id=add('node_modules/a','a');
 assert.throws(()=>collect([chunk([id],'../escape.js')]),/Unexpected output/);
 assert.throws(()=>collect([chunk(['\0commonjsHelpers.js'])]),/No runtime/);
});
