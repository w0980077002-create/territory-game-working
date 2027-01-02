import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readableText} from '../scripts/portal-readable-text';

test('CrazyGames text is never below 11 px, everything else in the style stays',()=>{
 assert.equal(readableText('a{font-size:9.5px;width:9px}b{font-size:10px!important}'),'a{font-size:11px;width:9px}b{font-size:11px!important}');
 assert.equal(readableText('a{font:700 9px/14px Georgia}b{font:10px/12px Arial}'),'a{font:700 11px/14px Georgia}b{font:11px/12px Arial}');
 assert.equal(readableText('a{font-size:clamp(9px,3.1vw,14px)}'),'a{font-size:clamp(11px,3.1vw,14px)}');
 const same='a{font-size:11px}b{font-size:22px}c{font-size:max(24px,calc(11px / var(--game-scale)))}d{font-size:0}e{--x:9px;font-family:"9px"}f{font-size:.9em}';
 assert.equal(readableText(same),same);
});
