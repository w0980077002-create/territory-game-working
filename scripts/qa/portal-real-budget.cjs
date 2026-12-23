// Conservative local unpacked payload accounting, not a portal/CDN transfer measurement.
// Count each requested bundled resource once (including in-flight requests at first gameplay).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
function inventory(dir){
 let files=0,bytes=0;
 function walk(folder){
  for(const item of fs.readdirSync(folder,{withFileTypes:true})){
   const file=path.join(folder,item.name);
   if(item.isDirectory())walk(file);
   else if(item.isFile()){files++;bytes+=fs.statSync(file).size}
   else throw Error('Unexpected bundle entry: '+file);
  }
 }
 walk(dir);return {files,bytes};
}
function budget(page,base,target,sdkUrl){
 const url=new URL(base),dir=path.resolve('.tmp','portal-real',target),prefix=url.pathname;
 const assets=new Set(),unexpected=new Set(),sdkRequests=[];
 let collecting=true;
 page.on('request',request=>{
  if(!collecting)return;
  const u=new URL(request.url());
  if(u.href===sdkUrl){sdkRequests.push(u.href);return}
  if(u.origin!==url.origin||u.pathname==='/__portal_host')return;
  if(!u.pathname.startsWith(prefix)){unexpected.add(u.pathname);return}
  const rel=decodeURIComponent(u.pathname.slice(prefix.length))||'index.html';
  const file=path.resolve(dir,rel);
  if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
   unexpected.add(u.pathname);return;
  }
  assets.add(file);
 });
 return label=>{
  collecting=false;
  const bytes=[...assets].reduce((n,file)=>n+fs.statSync(file).size,0),total=inventory(dir);
  const result={label,target,initialUniqueUnpackedBytes:bytes,initialUniqueFiles:assets.size,
   entireBundleUnpackedBytes:total.bytes,entireBundleFiles:total.files,
   sdkScriptRequests:sdkRequests.length,initialUnknownLocalPaths:[...unexpected]};
  console.log('PORTAL_BUDGET '+JSON.stringify(result));
  assert.ok(assets.size>1,'No bundled game resources were measured');
  if(target==='crazygames'){
   assert.ok(total.bytes<=250_000_000,'CrazyGames total unpacked budget exceeded');
   assert.ok(total.files<=1500,'CrazyGames file count limit exceeded');
   assert.ok(bytes<=50_000_000,'CrazyGames initial 50 MB local payload budget exceeded');
   console.log('CrazyGames local 20 MB mobile target: '+(bytes<=20_000_000?'PASS (estimate only)':'OVER (mobile homepage at risk)'));
  }
  if(target==='playgama')assert.ok(total.bytes<=300_000_000,'Playgama unpacked archive limit exceeded');
  // Unknown paths are evidence, not bytes silently counted as zero.
  assert.deepEqual([...unexpected],[],'Unexpected initial local resource paths (including absolute paths outside nested bundle)');
  return result;
 };
}
module.exports={inventory,budget};
