#!/usr/bin/env node
/** Render title-only draft covers from existing repo art, never modify inputs. */
const {execFileSync,spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const repo=process.env.VVR_MEDIA_ROOT||process.cwd();
const out=process.env.VVR_MEDIA_OUT||path.resolve(repo,'.tmp/portal-media');
const magick=spawnSync('magick',['-version'],{stdio:'ignore'}).status===0?'magick':'convert';
const font=process.env.VVR_COVER_FONT||'/usr/share/fonts/truetype/dejavu/DejaVuSerifCondensed-Bold.ttf';
assert.ok(fs.existsSync(font),'Install DejaVu fonts or provide VVR_COVER_FONT');
const bg=path.join(repo,'public/art/ice-world.webp'),dragon=path.join(repo,'assets/characters/v2-source/TERRITORY_ART_PACK_2026-11-11_v2/01_png_masters/bosses/fire_abyss_lord.png');
assert.ok(fs.existsSync(bg)&&fs.existsSync(dragon));
fs.mkdirSync(out,{recursive:true});
const temp=fs.mkdtempSync(path.join(out,'.work-'));
function run(args){execFileSync(magick,args,{stdio:'inherit'});}
function at(name){return path.join(temp,name+'.png')}
function composite(base,layer,x,y,destination){run([base,layer,'-gravity','NorthWest','-geometry','+'+x+'+'+y,'-compose','Over','-composite',destination])}
const variants=[
 {name:'VVR-cover-landscape-1920x1080.jpg',w:1920,h:1080,wide:true,d:1000,dx:910,dy:62,tx:68,tw:840,lines:[['VIKING',154,220,208],['VS',76,96,430],['ROME',183,220,528]]},
 {name:'VVR-cover-portrait-800x1200.jpg',w:800,h:1200,wide:false,d:790,dx:5,dy:385,tx:31,tw:738,lines:[['VIKING',122,150,58],['VS',61,77,205],['ROME',150,169,273]]},
 {name:'VVR-cover-square-800x800.jpg',w:800,h:800,wide:false,d:570,dx:115,dy:230,tx:24,tw:752,lines:[['VIKING',91,110,15],['VS',42,55,112],['ROME',107,122,162]]},
 {name:'VVR-icon-master-512x512.jpg',w:512,h:512,wide:false,d:506,dx:3,dy:4,tx:0,tw:512,lines:[]},
];
try {
 for(const v of variants){
  const size=v.w+'x'+v.h;let current=at('base');
  run([bg,'-resize',size+'^','-gravity','Center','-extent',size,'-modulate','82,93,100',current]);
  const shade=at('shade');
  if(v.wide)run(['-size',v.h+'x'+v.w,'gradient:#071429f5-#07142900','-rotate','-90',shade]);
  else run(['-size',size,'gradient:#071429f5-#07142900',shade]);
  composite(current,shade,0,0,at('shaded'));current=at('shaded');
  // Warm illumination behind the original fire dragon; transparent gradient, no new character artwork.
  const glow=at('glow');run(['-size',v.d+'x'+v.d,'radial-gradient:#d84f1d85-#d84f1d00',glow]);
  composite(current,glow,v.dx,v.dy,at('lit'));current=at('lit');
  const boss=at('boss');run([dragon,'-filter','Lanczos','-resize',v.d+'x'+v.d,boss]);
  composite(current,boss,v.dx,v.dy,at('boss-composed'));current=at('boss-composed');
  for(let i=0;i<v.lines.length;i++){
   const [word,point,height,y]=v.lines[i],line=at('line-'+i),next=at('title-'+i);
   const fill=i===1?'#ffd078':i===2?'#ffdfa2':'#fff5d4';
   run(['-size',v.tw+'x'+height,'xc:none','-font',font,'-gravity','Center','-pointsize',String(point),'-stroke','#100d18','-strokewidth',v.wide?'11':'7','-fill','#241721','-annotate','+0+7',word,'-stroke','#5b2f18','-strokewidth',v.wide?'5':'3','-fill',fill,'-annotate','+0+0',word,line]);
   composite(current,line,v.tx,y,next);current=next;
  }
  const target=path.join(out,v.name);
  run([current,'-background','#152238','-alpha','remove','-alpha','off','-colorspace','sRGB','-sampling-factor','4:4:4','-quality','95',target]);
  const dims=execFileSync('identify',['-format','%wx%h',target],{encoding:'utf8'});
  assert.equal(dims,size);console.log(v.name,dims,fs.statSync(target).size+' bytes');
 }
}finally{fs.rmSync(temp,{recursive:true,force:true})}
