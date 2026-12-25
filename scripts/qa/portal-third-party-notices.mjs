import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, readdirSync, realpathSync} from 'node:fs';
import path from 'node:path';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const posix = value => value.split(path.sep).join('/');
const legalName = /^(?:licen[cs]e|copying|notice)(?:$|[._-][A-Za-z0-9._-]+$)/i;
const primaryName = /^(?:licen[cs]e|copying)(?:$|[._-])/i;
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;

// Rollup includes CommonJS proxy IDs. Resolve the final node_modules segment,
// including nested and scoped packages; omit virtual helpers with no package.
function packageKey(root, id) {
  const clean = id.replace(/^\0/, '').split('?')[0];
  const match = clean.replaceAll('\\', '/').match(/(?:^|\/)node_modules\/(?!.*\/node_modules\/)(@[^/]+\/[^/]+|[^/]+)(?:\/|$)/);
  if (!match) {
    if (clean.includes('node_modules/')) throw Error('Unrecognized dependency module ID');
    return null;
  }
  if (!path.isAbsolute(clean)) throw Error('Nonabsolute dependency module ID');
  const rel = posix(path.relative(root, clean));
  if (!rel.startsWith('node_modules/') || rel.split('/').includes('..')) throw Error('Dependency outside locked project');
  const last = rel.lastIndexOf('node_modules/');
  return rel.slice(0,last)+'node_modules/'+match[1];
}

export function collectNotices({root,target,chunks}) {
  root = path.resolve(root);
  if (!['crazygames','gamepix','playgama','itchio'].includes(target)) throw Error('Unknown notice target');
  const lock = JSON.parse(readFileSync(path.join(root,'package-lock.json'),'utf8'));
  if (!lock.packages) throw Error('Expected package-lock packages');
  const packages = new Map(), assets = new Map(), chunkRecords = [];
  for (const chunk of [...chunks].sort((a,b)=>cmp(a.fileName,b.fileName))) {
    if (!/^assets\/[A-Za-z0-9._-]+\.js$/.test(chunk.fileName)) throw Error('Unexpected output chunk path: '+chunk.fileName);
    const keys = [...new Set(Object.keys(chunk.modules).map(id=>packageKey(root,id)).filter(Boolean))].sort(cmp);
    chunkRecords.push({file:chunk.fileName,sha256:hash(chunk.code),packages:keys});
    for (const key of keys) {
      if (packages.has(key)) continue;
      const dir = path.join(root,key), entry = lock.packages[key];
      if (!entry || entry.link) throw Error('Untracked or linked runtime dependency: '+key);
      if (realpathSync(dir)!==dir) throw Error('Symlinked runtime dependency: '+key);
      const pkgFile=path.join(dir,'package.json');
      if (!lstatSync(pkgFile).isFile()) throw Error('Invalid package.json: '+key);
      const pkg=JSON.parse(readFileSync(pkgFile,'utf8'));
      const expectedName=key.slice(key.lastIndexOf('node_modules/')+'node_modules/'.length);
      if(pkg.name!==expectedName || (entry.name && entry.name!==pkg.name) || pkg.version!==entry.version || typeof entry.license!=='string' || pkg.license!==entry.license) throw Error('Lock metadata mismatch: '+key);
      const names=readdirSync(dir).filter(name=>legalName.test(name)).sort(cmp);
      if(!names.some(name=>primaryName.test(name))) throw Error('Missing upstream license file: '+key);
      const files=[];
      for(const name of names){
        const source=path.join(dir,name);
        if(!lstatSync(source).isFile()) throw Error('Nonregular license/notice: '+key+'/'+name);
        const bytes=readFileSync(source);
        if(!bytes.length) throw Error('Empty license/notice: '+key+'/'+name);
        const file='third-party/licenses/'+hash(key+'@'+pkg.version).slice(0,24)+'/'+name;
        if(assets.has(file)) throw Error('Duplicate license output: '+file);
        assets.set(file,bytes);
        files.push({file,sha256:hash(bytes),bytes:bytes.length});
      }
      packages.set(key,{key,name:pkg.name,version:pkg.version,license:entry.license,files});
    }
  }
  if(!chunkRecords.length || !packages.size) throw Error('No runtime dependency evidence');
  const manifest={schema:1,target,chunks:chunkRecords,packages:[...packages.values()].sort((a,b)=>cmp(a.key,b.key))};
  assets.set('third-party/manifest.json',JSON.stringify(manifest,null,2)+'\n');
  return {manifest,assets};
}

export function portalThirdPartyNotices({root,target}) {
  return {name:'vvr-portal-third-party-notices',enforce:'post',generateBundle:{order:'post',handler(_options,bundle){
    const chunks=Object.values(bundle).filter(entry=>entry.type==='chunk');
    const {assets}=collectNotices({root,target,chunks});
    for(const [fileName,source] of assets) this.emitFile({type:'asset',fileName,source});
  }}};
}
