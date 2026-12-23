import {arenaStaging} from '../arena/staging';
import {telegramAccountId} from './telegram';
import {platform} from '../platform';
import {portalPreviewTarget} from '../platform/portalPreviewTarget';

const params=new URLSearchParams(typeof window==='undefined'?'':window.location?.search??'');
const launch=platform().auth.startParam();
const acceptanceLaunch=/^carnival_acceptance_([1-8])$/.exec(launch??'');
const requested=params.get('hero')??params.get('testProfile')
  ??(launch==='mail_acceptance'?'mail-acceptance':acceptanceLaunch?'carnival-acceptance':null);
const acceptanceDay=requested==='carnival-acceptance'?(params.get('carnivalDay')??acceptanceLaunch?.[1]):undefined;
const acceptanceStart=acceptanceDay&&/^[1-8]$/.test(acceptanceDay)?Date.UTC(2026,11,Number(acceptanceDay)):undefined;
const dayMs=86_400_000;
/** Only the explicitly selected local acceptance hero uses a simulated carnival date. */
export const carnivalNow=(now=Date.now())=>acceptanceStart===undefined?now:acceptanceStart+now%dayMs;
export const isolatedProfile=!!requested&&/^[a-z0-9_-]{1,32}$/.test(requested);
export const mailAcceptanceProfile=requested==='mail-acceptance';
export const LEGACY_SAVE_KEY=portalPreviewTarget?'lootborn-portal-preview-v1:'+portalPreviewTarget:arenaStaging?'lootborn-arena-staging-v1':'lootborn-codex-v1';
export const telegramProfile=isolatedProfile||arenaStaging?undefined:telegramAccountId();
export const SAVE_KEY=LEGACY_SAVE_KEY+(isolatedProfile?':test:'+requested:telegramProfile?':telegram:'+telegramProfile:'');
const localLockProfile=isolatedProfile?requested:telegramProfile?'telegram:'+telegramProfile:'owner';
export const saveLockProfile=portalPreviewTarget?'portal-preview:'+portalPreviewTarget+':'+localLockProfile:arenaStaging?'arena-staging:'+localLockProfile:localLockProfile;
