const {chromium}=require('playwright'),fs=require('fs');
const C={hook:[['ЭТОТ ГУСЬ',118,'gold'],['ВОЮЕТ С РИМОМ',96,'ice']],crowd:[['ЛОМАЙ ЩИТЫ',118,'ice']],loot:[['НАШЁЛ КРЫЛЬЯ —',88,'ice'],['НАДЕВАЙ!',122,'gold']],capy:[['СРЫВАЙ УДАРЫ',98,'ice'],['БОССОВ',122,'gold']],thor:[['БЕЙ МОЛНИЕЙ',112,'ice']],lord:[['СВЕРГНИ ВЛАДЫКУ',88,'ice'],['ОГНЕННОЙ БЕЗДНЫ',88,'fire']]};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://127.0.0.1:8765/overlays.html?lang=ru');await p.evaluate(()=>window.ready);
const save=(n,d)=>fs.writeFileSync(__dirname+'/ov/'+n+'.png',Buffer.from(d.split(',')[1],'base64'));
for(const k of ['end','bug'])save(k,await p.evaluate(k=>makeOverlay(k),k));
for(const [k,l] of Object.entries(C))save(k,await p.evaluate(l=>{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,W,H);ctx.globalAlpha=1;ctx.filter='none';let y=l.length>1?290:340;
 const G={gold:['#fff7c9','#ffd34d','#f08a00'],ice:['#ffffff','#dff3ff','#8fd0ff'],fire:['#fff1c4','#ff8a3a','#d02a00']};
 for(const [t,s,g] of l){textFX(ctx,t,540,y,s,{font:'RK',weight:900,grad:G[g],stroke:Math.round(s*.2),strokeCol:'#071327',depth:8,depthCol:'#040a16',rot:-.025});y+=s*1.12}
 return cv.toDataURL('image/png')},l));await b.close()})();
