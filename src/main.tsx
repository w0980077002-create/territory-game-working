import './core/compat'; // first: later modules may already need it
import {createRoot} from 'react-dom/client';
import App from './ui/App';
import './ui/style.css';
import './ui/saga.css';
import './ui/filter.css';
import './ui/windows.css';
import './ui/visualDNA.css';
import './ui/comparison.css';
import './ui/styleUnity.css';
import './ui/viewport.css';
import './ui/artPolish.css';
import './ui/gearRarity.css';
import './ui/polish.css';
import './ui/pveSideSize.css';
import {useGame,isolatedProfile} from './core/store';
import {setAnalyticsSink} from './core/analyticsBus';
import {startRealmWatch} from './core/realmWatch';
import {battle} from './game/Battle';
import {startCollectionTracking} from './ui/collectionTracking';
import {startAudioCues} from './game/audioCues';
import {audio} from './game/AudioDirector';
import {startNavStack} from './ui/navStack';
import {DICTIONARY_WAIT_MS,lang,startTranslation} from './i18n';
import {communityEnabled,readReferrals} from './community/client';
import {telegramProfile} from './core/profile';
import {tg} from './core/telegram';
import {login,signedArena,tokenFromSession} from './arena/client';
import {rivalText,useRival} from './community/bossChallenge';
import {startWaveProof} from './community/waveProof';
import {startCampaignProof} from './community/campaignProof';
// Test hook for isolated ?hero= profiles only: lets automated checks jump to late chapters.
if(isolatedProfile){
 // Analytics facts of a test profile stay in this page (nothing is sent) so checks can read them.
 const events:object[]=[];
 setAnalyticsSink((kind,data)=>events.push({kind,...data}));
 Object.assign(window,{__lootborn:{useGame,audio,events,get battle(){return battle}}});
 startRealmWatch();
}
// English players get an English first screen: it waits for the dictionary, but never longer than a few seconds.
const translated=startTranslation().catch(()=>{ /* Every retry failed: the game stays playable in Russian. */ });
const show=()=>createRoot(document.getElementById('root')!).render(<App/>);
if(lang==='en')void Promise.race([translated,new Promise(done=>setTimeout(done,DICTIONARY_WAIT_MS))]).then(show);
else show();
// Open the Arena session while Telegram's signed launch data is still fresh.
if(telegramProfile&&signedArena()&&!tokenFromSession()){
 void login().catch(()=>{ /* An unavailable Arena must not block game startup. */ });
}
// Register Telegram arrivals before opening any online panel, including a referral launch.
if(communityEnabled&&telegramProfile){
 const account=telegramProfile;
 const startParam=new URLSearchParams(tg()?.initData).get('start_param');
 void import('./community/analytics').then(module=>module.startAnalytics(startParam));
 void import('./community/reminders').then(module=>module.startReminderSchedule());
 startCampaignProof(telegramProfile,newFounder=>useGame.getState().notice(newFounder?'Звание «Основатель» получено!':'Победа над боссом кампании подтверждена'));
 let loadingReferral=false;
 const loadReferral=()=>{
  if(loadingReferral)return;
  loadingReferral=true;
  void readReferrals(null).then(({brotherhood})=>{
   window.removeEventListener('online',loadReferral);
   const incoming=brotherhood?.incoming;
   if(!incoming)return;
   startWaveProof(account);
   const challenged=()=>useGame.getState().p.stage===1;
   if(challenged())useRival.setState({name:incoming.name});
   if(!/^ref_[a-f0-9-]{36}$/.test(startParam??''))return;
   const previewKey='vvr-brotherhood-preview:'+account+':'+startParam;
   try{if(sessionStorage.getItem(previewKey))return;}catch{/* storage unavailable */}
   if(startParam!=='ref_'+incoming.inviterId||useGame.getState().panel)return;
   const showInvite=()=>{
    useGame.getState().open('invite');
    try{sessionStorage.setItem(previewKey,'1');}catch{/* storage unavailable */}
   };
   if(!challenged())return showInvite();
   // A challenged friend fights first: the gift window comes after the first boss, when its chest can be opened.
   useGame.getState().notice(rivalText('welcome',incoming.name,lang));
   const stop=useGame.subscribe(g=>{
    if(g.p.stage<2||g.panel||g.selected||g.p.rewardOffer&&!g.p.rewardOffer.resolved)return;
    stop();showInvite();
   });
  }).catch(()=>{ /* Offline play still works. */ }).finally(()=>{loadingReferral=false;});
 };
 window.addEventListener('online',loadReferral);
 loadReferral();
}
startCollectionTracking();
startAudioCues();
startNavStack();
