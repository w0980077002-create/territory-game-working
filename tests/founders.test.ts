import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadDictionary,translate} from '../src/i18n';

test('S$s FOUNDERS player texts have English translations',()=>{
 loadDictionary(JSON.parse(readFileSync(new URL('../src/i18n/en.json',import.meta.url),'utf8')) as Record<string,string>);
 assert.equal(translate('Красные алмазы · 12.5'),'Red diamonds · 12.5');
 assert.equal(translate('S$s FOUNDERS · красных алмазов: 40'),'S$s FOUNDERS · red diamonds: 40');
 for(const ru of ['Основатель',
  '1 красный алмаз = 1 USDT подтверждённой поддержки студии S$s Interactive. Это непередаваемый знак поддержки без игровых преимуществ, без гарантии выкупа и финансовой доходности; не обменивается и не выводится.',
  'Владелец открыл для вас добровольную поддержку студии.'])
  assert.doesNotMatch(translate(ru),/[А-Яа-яЁё]/,ru);
});

test('S$s FOUNDERS is a ledger, not a shop: closed by default, no payments, apart from game currencies',()=>{
 const sql=['20261211000000_vvr_founders.sql','20261212000000_vvr_founders_simple.sql']
  .map(f=>readFileSync(new URL('../supabase/migrations/'+f,import.meta.url),'utf8')).join('\n');
 assert.match(sql,/enabled boolean not null default false/);
 assert.doesNotMatch(sql,/vvr\.(game_red_accounts|red_wallets|wallets)\b(?!_)/,'no writes to Shipyard rubies, backed red or game wallets');
 assert.doesNotMatch(sql.replace(/--.*$/gm,''),/stars_offers|stars_orders|precheck|invoice/i,'no Stars sales, orders or payment hooks');
 // A transfer's TXID is counted once (any letter case).
 assert.match(sql,/founders_payment_once on vvr\.founders_ledger\(lower\(payment_ref\)\) where kind='manual';/);
 const edge=readFileSync(new URL('../supabase/functions/vvr-community/index.ts',import.meta.url),'utf8');
 assert.doesNotMatch(edge,/founders_invoice/);
 // The player's state rides on the login reply and is optional there, so a database without the migration still logs in.
 assert.match(edge,/rpc\('vvr_login_profile',\{p_player:data,p_username:identity\.username\?\?null,p_photo:identity\.photoUrl\?\?null\}\)\s*\.then\(result=>result\.ok&&isRecord\(result\.data\)\?result\.data:undefined,\(\)=>undefined\)/);
 assert.doesNotMatch(edge,/actions\.add\('founders'\)|case 'founders':/,'no separate player request');
 assert.doesNotMatch(readFileSync(new URL('../src/ui/StarsStore.tsx',import.meta.url),'utf8'),/Founders/);
 // USDT only: the owner's form offers no Stars, TON or currency choice, and the server refuses another currency.
 assert.doesNotMatch(readFileSync(new URL('../src/ui/admin/FoundersAdmin.tsx',import.meta.url),'utf8'),/XTR|Stars|TON|<select/);
 assert.match(sql,/currency='USDT' and amount=usdt/);
 // A confirmed transfer always carries its TXID: the Edge requires it and the ledger refuses a manual row without one.
 assert.match(edge,/case 'credit':return keys==='kind,operation,paymentRef,player,reason,usdt'&&/);
 assert.match(sql,/payment_ref is not null and payment_ref ~ /);
});
