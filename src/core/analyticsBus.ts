/**
 * Product analytics hook. Game code reports facts here without knowing about the network;
 * the W066 sender (src/community/analytics.ts) attaches itself only for signed Telegram players.
 * Values are numbers, booleans or short lowercase tokens — never names, ids or free text.
 */
export type AnalyticsKind='enter'|'session'|'stage'|'battle'|'battles'|'purchase'|'error'
 // Measurements (#81): the Shop funnel, Царство тьмы and chapter rewards. They only observe; nothing is granted by them.
 |'shop_open'|'offer_view'|'checkout'|'realm_open'|'realm_run'|'chapter_reward';
export type AnalyticsData=Record<string,string|number|boolean>;
type Sink=(kind:AnalyticsKind,data:AnalyticsData)=>void;
let sink:Sink|undefined;
export function setAnalyticsSink(next?:Sink){sink=next}
export function track(kind:AnalyticsKind,data:AnalyticsData){try{sink?.(kind,data)}catch{/* analytics never breaks play */}}
const once=new Set<string>();
/** Reports an event at most once per app session for its key (an offer seen, the realm opened). */
export function trackOnce(key:string,kind:AnalyticsKind,data:AnalyticsData){
 if(once.has(key))return false;
 once.add(key);track(kind,data);return true;
}
/** Test hook: a new app session. */
export function resetTrackOnce(){once.clear()}

/**
 * Where a new player came from, by the Mini App start parameter: `src_<channel>` links for posts and
 * partners, `ref_<id>` Brotherhood invites (counted as "referral" without the inviter), else "direct".
 */
export function acquisitionSource(startParam?:string|null){
 if(startParam==='listed_on_tg_app')return 'tgapp';
 const channel=/^src_([a-z0-9_]{1,20})$/.exec(startParam??'');
 if(channel)return channel[1];
 return /^ref_/.test(startParam??'')?'referral':'direct';
}

/** First-party promotional links; identifiers fit the existing acquisitionSource contract. */
export const acquisitionChannels=[
 {id:'threads',label:'Threads'},
 {id:'tiktok',label:'TikTok'},
 {id:'youtube',label:'YouTube'},
 {id:'instagram',label:'Instagram'},
 {id:'facebook',label:'Facebook'},
 {id:'pinterest',label:'Pinterest'},
 {id:'telegram',label:'Telegram'},
 {id:'reddit',label:'Reddit'},
 {id:'discord',label:'Discord'},
 {id:'x',label:'X'},
 {id:'bluesky',label:'Bluesky'},
 {id:'linkedin',label:'LinkedIn'},
] as const;
export function acquisitionLink(channel:string):string{
 if(!/^[a-z0-9_]{1,20}$/.test(channel))throw new Error('invalid acquisition channel');
 return 'https://t.me/VikingRomeGame?startapp=src_'+channel;
}
