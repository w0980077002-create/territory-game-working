import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {telegramFirstName} from '../src/core/telegram';

test('the HUD shows the Telegram first name as written, cleaned and bounded', () => {
 assert.equal(telegramFirstName('Сигрид'),'Сигрид');
 assert.equal(telegramFirstName('Alexander'),'Alexander');
 assert.equal(telegramFirstName('🐺 Волк ⚔️'),'🐺 Волк ⚔️');
 assert.equal(telegramFirstName('👨‍👩‍👧 Семья'),'👨‍👩‍👧 Семья','combined emoji keep their joiners');
 assert.equal(telegramFirstName('  S$s \n\t Viking  '),'S$s Viking');
 assert.equal(telegramFirstName('Bad\u0000‮Name​'),'BadName','control and invisible format characters are removed');
 const long='Рагнар Лодброк сын Сигурда Кольцо 🐉🐉🐉';
 assert.equal([...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(telegramFirstName(long.repeat(2))!)].length,32);
 assert.equal(telegramFirstName(''),undefined);
 assert.equal(telegramFirstName('​ ⁠'),undefined,'nothing visible: the HUD keeps «Викинг»');
});

test('without Telegram the HUD keeps «Викинг», and a player name is never translated', () => {
 assert.equal(telegramFirstName(),undefined);
 const app=readFileSync('src/ui/App.tsx','utf8');
 assert.match(app,/playerName\?<bdi className="player-name" translate="no" title=\{playerName\}>\{playerName\}<\/bdi>:'Викинг'/);
 const i18n=readFileSync('src/i18n/index.ts','utf8');
 assert.match(i18n,/closest\('\[translate="no"\]'\)/);assert.match(i18n,/FILTER_REJECT/);
});
