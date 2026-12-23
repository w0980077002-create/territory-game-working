import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectPlatform} from '../src/platform/detect.ts';
import {PLATFORM_PLAN} from '../src/platform/plan.ts';
import {isPortalPreviewTarget,portalPreviewTarget} from '../src/platform/portalPreviewTarget.ts';
test('only explicit test build overrides Telegram and native shell',()=>{
 for(const id of ['crazygames','gamepix','playgama'] as const){
  assert.ok(isPortalPreviewTarget(id));assert.equal(detectPlatform({portalPreview:id,telegramInitData:'fixture',nativePlatform:'android'}),id);
  assert.equal(PLATFORM_PLAN[id].auth.live,null);assert.deepEqual(PLATFORM_PLAN[id].payments.live,[]);assert.equal(PLATFORM_PLAN[id].ads.live,null);
 }
 assert.equal(portalPreviewTarget,undefined);
 assert.equal(detectPlatform({portalPreview:'typo',telegramInitData:'fixture'}),'telegram');
 assert.equal(detectPlatform({buildTarget:'crazygames'}),'web');
 assert.equal(detectPlatform({buildTarget:'gamepix'}),'web');
 assert.equal(detectPlatform({buildTarget:'playgama',telegramInitData:'fixture'}),'telegram');
});
