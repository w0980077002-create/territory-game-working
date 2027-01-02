import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bossTitle,challengeMoment,challengeText,challengeUrl,shortName} from '../src/community/bossChallenge';
import {personalInviteUrl} from '../src/community/growthShare';

const ref='ref_00000000-0000-4000-8000-000000000001',link=personalInviteUrl(ref)!;
const first=bossTitle(1);

test('the message names the beaten boss and its real time, never promises a reward',()=>{
 assert.equal(challengeText({title:first,first,stage:1,seconds:14.4},'ru'),`Босс «${first}» повержен за 14 с. Победи моего босса!`);
 assert.equal(challengeText({title:'Ice-Silk Matriarch',first:'x',stage:1,seconds:14.4},'en'),'Boss down: Ice-Silk Matriarch in 14 s. Beat my boss!');
 // No time is known later in the Hall of Fame, and none is invented.
 for(const seconds of [undefined,0,NaN])assert.doesNotMatch(challengeText({title:first,first,stage:1,seconds},'ru'),/\d| за /);
 for(const lang of ['ru','en'] as const)for(const stage of [1,20])for(const reply of [true,false])
  assert.doesNotMatch(challengeText({title:first,first,stage,seconds:9,reply},lang),/наград|сундук|самоцвет|reward|chest|gem|https?:/i);
});
test('a friend cannot meet a later boss at once, so the message names the one that waits for him',()=>{
 const text=challengeText({title:bossTitle(20),first,stage:20,seconds:31},'ru');
 assert.ok(text.includes(bossTitle(20))&&text.includes('Твой первый босс: '+first));
});
test('an accepted challenge is answered',()=>{
 assert.match(challengeText({title:first,first,stage:1,seconds:12,reply:true},'ru'),/^Вызов принят! .* Твой ход!$/);
});
test('the personal link of the Brotherhood stays exactly the same',()=>{
 const url=new URL(challengeUrl(ref,'text')!);
 assert.equal(url.origin+url.pathname,'https://t.me/share/url');
 assert.equal(url.searchParams.get('url'),link);assert.equal(url.searchParams.get('text'),'text');
 for(const bad of [null,'','src_x','ref_a&b=c'])assert.equal(challengeUrl(bad,'text'),null);
});
test('it is offered after the first boss and the last boss of each land only',()=>{
 assert.deepEqual(Array.from({length:30},(_,i)=>i+1).filter(challengeMoment),[1,10,20,30]);
 assert.equal(bossTitle(61),first,'the Legend meets the same bosses');
});
test('a long name is shortened without breaking letters',()=>{
 assert.equal(shortName(' Сигрид '),'Сигрид');assert.equal(shortName('Пригласивший игрок'),'Пригласивший…');assert.equal([...shortName('🛡'.repeat(30))].length,14);
});
