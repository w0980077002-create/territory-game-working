// VVR #81 GP1: conservative static preflight. Does NOT replace the portal toolkit
// or runtime/network inspection; only scans an exported, uncompressed build.
import { readdir, readFile, lstat } from 'node:fs/promises';
import { join, relative, resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEXT_EXTENSIONS = new Set(['.html','.htm','.js','.mjs','.cjs','.css','.json','.map','.svg','.txt','.webmanifest']);
const MAX_TEXT_BYTES = 64 * 1024 * 1024;
const BLOCKED = [
  ['telegram-sdk', /(?:telegram\.org\/js\/telegram-web-app|telegram-web-app\.js)/i],
  ['ton-connect', /(?:tonconnect|ton-connect|ton\.org\/tonconnect|tonkeeper\.com)/i],
  ['third-party-ads', /(?:monetag\.com|monetag\.js|libtl\.com|groleegni\.net|pagead2\.googlesyndication\.com|admob\.google\.com)/i],
  ['telegram-payment', /(?:stars_invoice|stars_offers|stars_transfer|telegram_stars|t\.me\/\$)/i],
  ['crypto-payment', /(?:usdt_(?:invoice|verify|deposit|withdraw|payment)|ton_(?:invoice|payment|proof)|red_diamonds_withdraw)/i],
  ['third-party-analytics', /(?:googletagmanager\.com|google-analytics\.com|cdn\.segment\.com|browser\.sentry-cdn\.com)/i],
];
const NON_EXECUTABLE = new Set(['application/json','application/ld+json','importmap','speculationrules']);

function decodeAttribute(value) {
  // Numeric references and scheme separators commonly seen in HTML attributes.
  return value.replace(/&#(?:x([0-9a-f]+)|(\d+));?|&(colon|sol|bsol|Tab|NewLine|amp);/gi,(whole,hex,dec,named)=>{
    if (named) return {colon:':',sol:'/',bsol:'\\',tab:'\t',newline:'\n',amp:'&'}[named.toLowerCase()]??whole;
    const code = hex ? Number.parseInt(hex,16) : Number(dec);
    return code>0&&code<=0x10ffff?String.fromCodePoint(code):whole;
  });
}

function scriptTags(html) {
  const clean = html.replace(/<!--[^]*?-->/g, '');
  return Array.from(clean.matchAll(/<script\b([^>]*)>([^]*?)<\/script\s*>/gi), match => {
    const attrs = Object.create(null);
    // Match whole attributes, not data-src or words inside a quoted value.
    for (const [, name, double, single, bare] of match[1].matchAll(/([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      const key = name.toLowerCase();
      if (!(key in attrs)) attrs[key] = decodeAttribute(double ?? single ?? bare ?? '');
    }
    return {...attrs, inline:match[2]};
  });
}

function canonicalSdk(raw) {
  if (typeof raw !== 'string' || !raw) throw new Error('An explicitly verified SDK URL is required (--sdk-url).');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw new Error('SDK URL must be HTTPS without credentials or fragment.');
  return url.href;
}

function scriptUrl(src, file) {
  return new URL(src.trim(),new URL(file,'https://bundle.invalid/'));
}

function isLocalScript(src,url) {
  return url.origin==='https://bundle.invalid'&&!/^[a-z][a-z\d+.-]*:|^[\/\\]{2}/i.test(src.trim());
}

function isManualConfig(script) {
  // SDK v3 permits this exact, non-persistence configuration before the SDK.
  return !script.src && !script.type && /^\s*window\.GamePixConfig\s*=\s*\{\s*(?:lifecycle|["']lifecycle["'])\s*:\s*(['"])manual\1\s*,?\s*\}\s*;?\s*$/.test(script.inline);
}

export async function auditGamePixDist(directory, { sdkUrl } = {}) {
  const expectedSdk = canonicalSdk(sdkUrl);
  const root = resolve(directory);
  const errors = [];
  const origins = new Set();
  let textFiles = 0;
  const issue = (file, code, message) => errors.push({file, code, message});
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error('Build path must be a real directory.');
  try {
    const index = await lstat(join(root, 'index.html'));
    if (!index.isFile() || index.isSymbolicLink()) issue('index.html','missing-index','Root entry must be a regular file.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    issue('index.html','missing-index','No index.html in build root.');
  }

  async function walk(dir) {
    for (const entry of (await readdir(dir, {withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      const file = relative(root, path).replaceAll('\\','/');
      if (entry.isSymbolicLink()) { issue(file,'symlink','Symbolic links cannot be verified as self-contained build files.'); continue; }
      if (entry.isDirectory()) { await walk(path); continue; }
      if (!entry.isFile()) { issue(file,'unsupported-file','Unexpected non-regular file.'); continue; }
      const extension = extname(file).toLowerCase();
      if (!TEXT_EXTENSIONS.has(extension)) continue;
      if ((await lstat(path)).size > MAX_TEXT_BYTES) { issue(file,'unscanned-file','Text asset exceeds scan limit; inspect manually.'); continue; }
      const content = await readFile(path, 'utf8');
      textFiles++;
      // Normalize common JavaScript escaped slashes before checking URL markers.
      const normalized = content.replace(/\\\//g,'/').replace(/\\u002f/gi,'/').replace(/\\x2f/gi,'/');
      // Static inventory for declaring backend domains; never output URL paths, query strings or credentials.
      for (const match of normalized.matchAll(/\b(?:https?|wss?):\/\/[^\s"'<>`\\]+/gi)) {
        try { const url=new URL(match[0]);if(!url.username&&!url.password) origins.add(url.origin); } catch { /* not a URL */ }
      }
      for (const [code, pattern] of BLOCKED) {
        if (pattern.test(normalized)) issue(file,code,'Suspicious incompatible provider marker; remove it from the portal bundle or resolve explicitly before review.');
      }
      if (extension !== '.html' && extension !== '.htm') continue;
      const scripts = scriptTags(content).filter(s=>!NON_EXECUTABLE.has((s.type??'').trim().toLowerCase()));
      const matchesSdk = s => {
        try { return !!s.src && scriptUrl(s.src,file).href === expectedSdk; } catch { return false; }
      };
      if (file === 'index.html') {
        const sdkPosition=scripts[0]&&isManualConfig(scripts[0])?1:0;
        const sdkScript=scripts[sdkPosition];
        if (!sdkScript || !matchesSdk(sdkScript)) issue(file,'sdk-order','SDK must precede app scripts; only the exact manual lifecycle config may precede it.');
        if (scripts.filter(matchesSdk).length !== 1) issue(file,'sdk-count','Exactly one approved SDK script is required in root index.html.');
        if (sdkScript && (sdkScript.async !== undefined || sdkScript.defer !== undefined || sdkScript.nomodule!==undefined || !['','text/javascript','application/javascript'].includes((sdkScript.type??'').trim().toLowerCase()))) issue(file,'sdk-async','SDK must load synchronously as a classic script.');
        if (!scripts.some(s=>s.src && !matchesSdk(s) && (()=>{try{return isLocalScript(s.src,scriptUrl(s.src,file))}catch{return false}})())) issue(file,'missing-app','No local application script in root entry.');
      }
      for (const s of scripts) {
        if (!s.src || matchesSdk(s)) continue;
        let url;
        try { url=scriptUrl(s.src,file); } catch { issue(file,'invalid-script','Invalid script URL.'); continue; }
        if (!isLocalScript(s.src,url)) { issue(file,'external-script','Unapproved external script. Keep the portal build self-contained apart from the verified SDK.');continue; }
        if (/^[\/\\]/.test(s.src.trim())) { issue(file,'absolute-script','Use relative local script paths for portal subdirectory hosting.');continue; }
        try {
          const target=resolve(root,'.'+decodeURIComponent(url.pathname));
          if(!target.startsWith(root+sep) || !(await lstat(target)).isFile()) throw new Error('not a local file');
        } catch { issue(file,'missing-script','Local script does not resolve to a regular file inside the build.'); }
      }
    }
  }
  await walk(root);
  return { ok:errors.length===0, textFiles, observedOrigins:[...origins].sort(), errors };
}

async function cli() {
  const [directory, flag, sdkUrl, ...extra] = process.argv.slice(2);
  if (!directory || flag !== '--sdk-url' || !sdkUrl || extra.length) {
    console.error('Usage: node scripts/qa/gamepix-dist-audit.mjs <unpacked-build-dir> --sdk-url <verified-https-sdk-url>');
    process.exitCode = 2;
    return;
  }
  try {
    const result = await auditGamePixDist(directory,{sdkUrl});
    console.log(JSON.stringify(result,null,2));
    if (!result.ok) process.exitCode=1;
  } catch (error) {
    console.error(error.message);
    process.exitCode=2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await cli();
