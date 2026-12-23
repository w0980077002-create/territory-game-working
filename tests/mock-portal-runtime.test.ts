import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMockPortalRuntime} from '../src/platform/mockPortalRuntime.ts';
for(const [target,expected] of [
 ['crazygames',['init','loadingStart','loadingStop','gameplayStart','gameplayStop','gameplayStart','gameplayStop']],
 ['gamepix',['loading:0','loading:100','loaded','gameStart']],
 ['playgama',['initialize','game_ready']],
] as const)test(target+' first playable frame and real start',async()=>{
 const mock=createMockPortalRuntime(target);
 assert.equal(await mock.firstPlayableFrame(),false);
 assert.equal(await mock.initialize(),true);
 mock.gameplay(true); // not playable yet
 assert.ok(!mock.events.some(e=>e==='gameplayStart'||e==='gameStart'||e==='game_ready'));
 assert.equal(await mock.firstPlayableFrame(),true);assert.equal(await mock.firstPlayableFrame(),true);
 mock.gameplay(true);mock.gameplay(true);
 mock.gameplay(false,true); // focus change is not a CrazyGames game break
 mock.gameplay(false);mock.gameplay(false);mock.gameplay(true);mock.dispose();mock.dispose();
 assert.deepEqual(mock.events,expected);
});
