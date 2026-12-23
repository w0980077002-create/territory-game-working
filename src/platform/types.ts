// One game, five storefronts (#81, owner decision 21.12.2026). Game code asks the platform layer, never a storefront SDK.
// Every platform shares the same game core, the same W066 server, the same player uuid, progress and economy;
// only these entry points differ. Nothing here is a second economy, save format or account system.

export type PlatformId='telegram'|'web'|'android'|'ios'|'playgama'|'crazygames'|'gamepix';

/** How a player proves who they are to W066. Telegram is live; the others are planned and refused by the server today. */
export type AuthProvider='telegram'|'web'|'google_play'|'apple'|'playgama'|'crazygames'|'gamepix';
/** Where a purchase is paid. The server order journal stays one; each provider is only a way to pay it. */
export type PaymentProvider='telegram_stars'|'ton'|'google_play_billing'|'app_store_iap'|'playgama';
/** Who shows rewarded ads. The server reward receipt stays one (rewarded_ad_receipts). */
export type AdProvider='monetag'|'playgama'|'admob';
/** Where the device keeps an off-device copy of the save, besides the W066 snapshot. */
export type CloudProvider='telegram_cloud';

/** What the game sends to W066 to open a session. Only `telegram` exists today; new providers add variants here. */
export type LoginCredential={provider:'telegram';initData:string};

export type CloudFailure='too-large'|'failed'|'superseded';
export type CloudDone=(ok:boolean,reason?:CloudFailure)=>void;
export type CloudRead={status:'empty'|'unavailable'|'damaged'}|{status:'found';raw:string};

export interface PlatformAuth{
 /** Live provider on this device, or null when the player is a local guest. */
 readonly provider:AuthProvider|null;
 /** The device carries a credential W066 can verify (today: signed Telegram launch data). */
 signed():boolean;
 credential():LoginCredential|null;
 /** The launch parameter (`src_…`, `ref_…`) from the storefront link, if any. */
 startParam():string|null;
}

export interface PlatformPayments{
 /** Providers that can take a payment on this device right now. Empty means: show no purchase button. */
 readonly providers:readonly PaymentProvider[];
 /** Opens a server-made invoice (Telegram Stars). Null where the platform has none. */
 readonly openInvoice:((link:string,done:(status:string)=>void)=>void)|null;
}

export interface PlatformAds{
 /** Live ad provider on this device, or null for no ads. */
 readonly provider:AdProvider|null;
}

export interface PlatformStorage{
 /** An off-device copy exists only where the platform provides one; W066 snapshots work everywhere a session does. */
 readonly provider:CloudProvider|null;
 save(raw:string,done?:CloudDone,lateCommit?:()=>void):Promise<void>;
 read():Promise<CloudRead>;
}

export interface PlatformLifecycle{
 ready():void;
 /** Calls back when the page may have come back to the foreground (visibility, focus, pageshow, Mini App
  * `activated`); the handler re-checks state itself. Returns an unsubscribe. */
 onResume(handler:()=>void):()=>void;
 haptic(success?:boolean):void;
 /** Asks permission to send the player messages (Telegram bot reminders). Null where there is no such channel. */
 readonly requestMessages:((done:(granted:boolean)=>void)=>void)|null;
}

export interface Platform{
 readonly id:PlatformId;
 readonly auth:PlatformAuth;
 readonly payments:PlatformPayments;
 readonly ads:PlatformAds;
 readonly storage:PlatformStorage;
 readonly lifecycle:PlatformLifecycle;
}
