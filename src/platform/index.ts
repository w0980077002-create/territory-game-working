import {guestPlatforms,telegramPlatform} from './adapters';
import {detectPlatform,readSignals} from './detect';
import type {Platform,PlatformId} from './types';

export type * from './types';
export {PLATFORM_PLAN} from './plan';
export {detectPlatform} from './detect';

export function platformFor(id:PlatformId):Platform{return id==='telegram'?telegramPlatform:guestPlatforms[id]}

/**
 * The platform this page runs on. Read on every call (it is cheap), so a Telegram bridge that becomes ready after
 * the first render is still seen, as before this layer existed.
 */
export function platform():Platform{return platformFor(detectPlatform(readSignals()))}
