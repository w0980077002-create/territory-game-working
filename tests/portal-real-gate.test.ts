import {test} from 'node:test';
import assert from 'node:assert/strict';
import {portalHeld,portalMuted,setPortalHold,setPortalMute} from '../src/platform/realPortalGate.ts';
test('pause and mute are independent reasons; releasing one never unmutes the other',()=>{
 assert.equal(portalHeld(),false);assert.equal(portalMuted(),false);
 setPortalMute(true);assert.equal(portalMuted(),true);assert.equal(portalHeld(),false);
 setPortalHold(true);setPortalMute(false);assert.equal(portalHeld(),true);assert.equal(portalMuted(),true);
 setPortalMute(true);setPortalHold(false);assert.equal(portalMuted(),true);assert.equal(portalHeld(),false);
 setPortalMute(false);assert.equal(portalMuted(),false);
});
