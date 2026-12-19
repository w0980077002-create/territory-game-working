import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadDictionary,translate} from '../src/i18n';

const store=new Map<string,string>();
Object.assign(globalThis,{window:new EventTarget(),localStorage:{
 getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>void store.set(k,v),removeItem:(k:string)=>void store.delete(k),
}});
const {cachedFirst1000,cachedFounders,onFirst1000,rememberFounders,rememberFirst1000}=await import('../src/community/founders');

test('FOUNDERS 1000 rides on the login reply, apart from red diamonds; anything malformed is dropped',()=>{
 const seen:unknown[]=[];const stop=onFirst1000(v=>seen.push(v));
 rememberFounders({visible:false,first1000:{founder:true,count:12,limit:1000}});
 assert.deepEqual(cachedFirst1000(),{founder:true,count:12,limit:1000});
 assert.equal(cachedFounders(),null,'no red diamonds shown for the title');
 rememberFounders({visible:true,red:'5',founder:true,open:false,first1000:{founder:false,count:1000,limit:1000}});
 assert.deepEqual(cachedFounders(),{red:'5',founder:true,open:false});
 assert.deepEqual(cachedFirst1000(),{founder:false,count:1000,limit:1000});
 for(const bad of [{founder:'yes',count:1,limit:1000},{founder:true,count:-1,limit:1000},{founder:true,count:1.5,limit:1000},
  {founder:true,count:1001,limit:1000},{founder:true,count:0,limit:0},null,'x']){
  rememberFounders({visible:false,first1000:bad});
  assert.equal(cachedFirst1000(),null,JSON.stringify(bad));
 }
 // An older server (or a closed campaign) sends no key: the title and the counter disappear.
 rememberFounders({visible:false,first1000:{founder:true,count:3,limit:1000}});
 rememberFounders({visible:false});
 assert.equal(cachedFirst1000(),null);
 // Not a FOUNDERS reply at all: nothing changes.
 rememberFounders({visible:false,first1000:{founder:true,count:3,limit:1000}});
 rememberFounders(undefined);
 assert.deepEqual(cachedFirst1000(),{founder:true,count:3,limit:1000});
 stop();
 assert.deepEqual(seen.at(-1),{founder:true,count:3,limit:1000});
});

test('confirmed campaign refresh updates the title only, ignores missing/malformed replies and clears on closed campaign',()=>{
 rememberFounders({visible:true,red:'5',founder:true,open:false,first1000:{founder:false,count:10,limit:1000}});
 const seen:unknown[]=[];const stop=onFirst1000(v=>seen.push(v));
 const awarded={founder:true,count:11,limit:1000};
 assert.deepEqual(rememberFirst1000(awarded),awarded);
 assert.deepEqual(cachedFirst1000(),awarded);
 assert.equal(rememberFirst1000(undefined),undefined);
 assert.equal(rememberFirst1000({founder:'true',count:11,limit:1000}),undefined);
 assert.deepEqual(cachedFirst1000(),awarded);
 assert.deepEqual(cachedFounders(),{red:'5',founder:true,open:false});
 assert.equal(rememberFirst1000(null),null);
 assert.equal(cachedFirst1000(),null);
 stop();assert.deepEqual(seen,[awarded,null]);
});

test('FOUNDERS 1000 texts have English translations',()=>{
 loadDictionary(JSON.parse(readFileSync(new URL('../src/i18n/en.json',import.meta.url),'utf8')) as Record<string,string>);
 assert.equal(translate('Основатель'),'Founder');
 assert.equal(translate('Основателей · 12 / 1000'),'Founders · 12 / 1000');
 assert.equal(translate('Покровитель студии'),'Studio patron');
 assert.equal(translate('Начать первый бой'),'Start your first battle');
 assert.equal(translate('Первый босс — шанс стать Основателем'),'First boss — a chance to become a Founder');
 assert.equal(translate('Звание «Основатель» получено!'),'Founder title earned!');
 const ui=readFileSync(new URL('../src/ui/Founders.tsx',import.meta.url),'utf8');
 const texts=['Звание: Основатель','Основателей','Все 1000 мест Основателей заняты.',
  'Вы среди первых 1000 подтверждённых игроков. Звание навсегда закреплено за вашим аккаунтом.',
  'Победите первого босса кампании или участвуйте в завершённом бою с мировым боссом. Первые 1000 игроков, подтвердивших условие на сервере, получают звание. После первого босса кампании оно обновится без нового входа, если сервер доступен.',
  'Только звание: без ресурсов, усилений и влияния на силу героя.',
  'Основателей 7 / 1000. Друзья, которые придут сейчас, тоже могут успеть войти в первую тысячу.'];
 for(const ru of texts){
  assert.doesNotMatch(translate(ru),/[А-Яа-яЁё]/,ru);
  assert.ok(ui.includes(ru.replace('7 / 1000','${view.count} / ${view.limit}')),'text is in the UI: '+ru);
 }
 // The red-diamond donor badge no longer uses the Founder title.
 assert.doesNotMatch(ui,/founders-badge">Основатель</);
});

test('FOUNDERS 1000 is computed from kept server records and kept once granted: no economy, closed by default',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261216000000_vvr_founders_1000.sql',import.meta.url),'utf8');
 const code=sql.replace(/--.*$/gm,'').replace(/\/\*\*[\s\S]*?\*\//g,'');
 assert.match(code,/insert into vvr\.network_features\(name,enabled\) values \('founders_1000',false\) on conflict do nothing;/);
 // Writes: the switch row and the append-only title table (no update or delete anywhere).
 assert.equal(code.match(/\binsert\b/gi)?.length,2);
 assert.doesNotMatch(code,/\b(update|delete|truncate)\b/i);
 assert.match(code,/insert into vvr\.founders_1000_titles\(player_id,place,qualified_at\)/);
 assert.match(code,/pg_advisory_xact_lock\(hashtext\('vvr\.founders_1000'\)\)/);
 assert.match(code,/place int not null unique check \(place between 1 and 1000\)/);
 assert.doesNotMatch(code,/vvr\.(wallets|resource_receipts)\b|issue_resource|\b(gems|gold|chaosite|cp)\b|paid_|stars_|power/i,'no currency, rewards or power');
 assert.doesNotMatch(code,/analytics_/,'independent of analytics');
 // Sources: the server-replayed first campaign boss and finished world boss events with a server-computed hit.
 assert.match(code,/campaign_boss_attempts a where a\.verified_at is not null/);
 assert.match(code,/e\.finished_at is not null/);
 assert.match(code,/not vvr\.is_test_player\(f\.player_id\)/);
 assert.match(code,/row_number\(\) over \(order by f\.at,f\.player_id\)/);
 assert.match(code,/'count',\(select count\(\*\) from vvr\.founders_1000_titles\)/);
 assert.match(code,/revoke all on function vvr\.founders_1000_order\(\),vvr\.founders_1000_grant\(\),vvr\.founders_1000_state\(uuid\) from public,anon,authenticated,service_role;/);
 // The honor ranks give stats; the Founder title stays out of them.
 assert.doesNotMatch(readFileSync(new URL('../src/saga/honor.ts',import.meta.url),'utf8'),/Основатель|founder/i);
});

test('Mini App links: src_ marks a channel only, ref_ alone names an inviter; one game link for the Brotherhood',()=>{
 const edge=readFileSync(new URL('../supabase/functions/vvr-community/index.ts',import.meta.url),'utf8');
 assert.match(edge,/const inviter=identity\.startParam\?\.startsWith\('ref_'\)\?identity\.startParam\.slice\(4\):undefined;/);
 assert.match(edge,/const canRefer=isUuid\(inviter\)&&/);
 const panel=readFileSync(new URL('../src/ui/ReferralPanel.tsx',import.meta.url),'utf8');
 assert.match(panel,/const gameUrl='https:\/\/t\.me\/VikingRomeGame';/);
 // Telegram passes startapp values of up to 64 characters from [A-Za-z0-9_-]: both link kinds fit.
 for(const value of ['src_launch','src_'+'a'.repeat(20),'ref_0f8e5a2c-1111-4222-8333-444455556666'])
  assert.match(value,/^[A-Za-z0-9_-]{1,64}$/);
});
