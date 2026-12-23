import type {AdProvider,AuthProvider,CloudProvider,PaymentProvider,PlatformId} from './types';

/**
 * The agreed target per storefront (#81). `live` is what runs today; `planned` is what the adapter will use once the
 * owner approves it after checking that storefront's rules. Planned providers are never active: enabling one is a
 * separate, reviewed change (server provider, real payments or ads need the owner's decision).
 * Stars, TON, USDT and red diamonds stay exactly as they are in Telegram; their place elsewhere is not decided.
 */
export type PlatformPlan={
 auth:{live:AuthProvider|null;planned:readonly AuthProvider[]};
 payments:{live:readonly PaymentProvider[];planned:readonly PaymentProvider[]};
 ads:{live:AdProvider|null;planned:readonly AdProvider[]};
 cloud:{live:CloudProvider|null};
};

export const PLATFORM_PLAN:Readonly<Record<PlatformId,PlatformPlan>>={
 telegram:{auth:{live:'telegram',planned:[]},payments:{live:['telegram_stars','ton'],planned:[]},ads:{live:'monetag',planned:[]},cloud:{live:'telegram_cloud'}},
 // Own website: guest play first, then a confirmed link to an existing account (step C).
 web:{auth:{live:null,planned:['web','telegram']},payments:{live:[],planned:[]},ads:{live:null,planned:['monetag']},cloud:{live:null}},
 android:{auth:{live:null,planned:['google_play','telegram']},payments:{live:[],planned:['google_play_billing']},ads:{live:null,planned:['admob']},cloud:{live:null}},
 ios:{auth:{live:null,planned:['apple','telegram']},payments:{live:[],planned:['app_store_iap']},ads:{live:null,planned:['admob']},cloud:{live:null}},
 crazygames:{auth:{live:null,planned:['crazygames']},payments:{live:[],planned:[]},ads:{live:null,planned:[]},cloud:{live:null}},
 gamepix:{auth:{live:null,planned:['gamepix']},payments:{live:[],planned:[]},ads:{live:null,planned:[]},cloud:{live:null}},
 playgama:{auth:{live:null,planned:['playgama','telegram']},payments:{live:[],planned:['playgama']},ads:{live:null,planned:['playgama']},cloud:{live:null}},
};
