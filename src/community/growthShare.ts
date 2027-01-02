/** Voluntary sharing only. References use the existing Brotherhood referral link;
 * this module never grants rewards, records a victory or modifies saved progress. */
export type ShareLang='ru'|'en';
export type StoryParams={text:string;widget_link?:{url:string;name:string}};
export type StoryBridge={
 initData?:string;
 isVersionAtLeast?:(version:string)=>boolean;
 shareToStory?:(mediaUrl:string,params:StoryParams)=>void;
};

const gameUrl='https://t.me/VikingRomeGame';
export function personalInviteUrl(startParam:unknown):string|null{
 if(typeof startParam!=='string'||!/^ref_[a-zA-Z0-9_-]{1,508}$/.test(startParam))return null;
 return gameUrl+'?startapp='+encodeURIComponent(startParam);
}

export function arenaInviteUrl(link:string,lang:ShareLang){
 const text=lang==='en'
  ?'Join me in Viking vs Rome! Open the game and visit the Arena when you are ready.'
  :'Присоединяйся ко мне в Viking vs Rome! Открой игру и загляни на Арену, когда будешь готов.';
 return 'https://t.me/share/url?'+new URLSearchParams({url:link,text});
}

/** An ordinary chat message with the public address of the game: no personal data, no referral, no reward. */
export const greetingUrl=(text:string)=>'https://t.me/share/url?'+new URLSearchParams({url:gameUrl,text});

function premium(initData:string){
 try{return JSON.parse(new URLSearchParams(initData).get('user')??'null')?.is_premium===true}
 catch{return false}
}

export function storyInvite(bridge:StoryBridge|undefined,pageUrl:string,link:string|null,lang:ShareLang){
 if(!bridge?.initData||typeof bridge.shareToStory!=='function'||!link)return null;
 try{
  if(!bridge.isVersionAtLeast?.('7.8'))return null;
  const invite=new URL(link);
  if(invite.origin!=='https://t.me'||invite.pathname!=='/VikingRomeGame'||invite.hash||
     personalInviteUrl(invite.searchParams.get('startapp'))!==link)return null;
  const media=new URL('./art/vvr-invite-story.png',pageUrl);
  if(media.protocol!=='https:')return null;
  const caption=(lang==='en'?'Join my Battle Brotherhood in VIKING VS ROME!':'Вступай в моё Боевое братство в VIKING VS ROME!')+'\n'+link;
  // Standard accounts have a 200-character caption limit and cannot add a link widget.
  // Never silently truncate the personal link; the ordinary chat share remains available.
  if(caption.length>200)return null;
  const params:StoryParams={text:caption};
  if(premium(bridge.initData))params.widget_link={url:link,name:lang==='en'?'Play':'Играть'};
  return {mediaUrl:media.href,params};
 }catch{return null}
}

/** True means the native composer was requested, not that a story was published. */
export function openInviteStory(bridge:StoryBridge|undefined,pageUrl:string,link:string|null,lang:ShareLang){
 const invite=storyInvite(bridge,pageUrl,link,lang);
 if(!invite)return false;
 try{bridge!.shareToStory!(invite.mediaUrl,invite.params);return true}catch{return false}
}
