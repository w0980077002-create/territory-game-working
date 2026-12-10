import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadDictionary,translate} from '../src/i18n';

test('S$s FOUNDERS player texts have English translations',()=>{
 loadDictionary(JSON.parse(readFileSync(new URL('../src/i18n/en.json',import.meta.url),'utf8')) as Record<string,string>);
 assert.equal(translate('Красные алмазы · 12.5'),'Red diamonds · 12.5');
 assert.equal(translate('S$s FOUNDERS · красных алмазов: 40'),'S$s FOUNDERS · red diamonds: 40');
 assert.equal(translate('Поддержать на 10 USDT · 770 Stars'),'Support with 10 USDT · 770 Stars');
 for(const ru of ['Основатель','Поддержите студию S$s Interactive. 1 красный алмаз = 1 USDT поддержки.',
  'Красные алмазы не дают игровых преимуществ, не передаются, не обмениваются и не выводятся.','Предложение сейчас недоступно',
  'Спасибо за поддержку! Красные алмазы будут начислены после подтверждения Telegram.'])assert.doesNotMatch(translate(ru),/[А-Яа-яЁё]/,ru);
});

test('the founders ledger stays apart from game currencies and is closed by default',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261211000000_vvr_founders.sql',import.meta.url),'utf8');
 assert.match(sql,/enabled boolean not null default false/);
 assert.doesNotMatch(sql,/vvr\.(game_red_accounts|red_wallets|wallets)\b(?!_)/,'no writes to Shipyard rubies, backed red or game wallets');
 assert.match(sql,/founders_payment_once on vvr\.founders_ledger\(currency,payment_ref\)/);
});
