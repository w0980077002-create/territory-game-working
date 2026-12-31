import sun_boots from './hero-gear/sun-boots.webp';
import sun_helmet from './hero-gear/sun-helmet.webp';
import sun_armor from './hero-gear/sun-armor.webp';
import sun_shield from './hero-gear/sun-shield.webp';
import sun_cloak from './hero-gear/sun-cloak.webp';
import sun_weapon from './hero-gear/sun-weapon.webp';
import crag_boots from './hero-gear/crag-boots.webp';
import crag_helmet from './hero-gear/crag-helmet.webp';
import crag_armor from './hero-gear/crag-armor.webp';
import crag_shield from './hero-gear/crag-shield.webp';
import crag_cloak from './hero-gear/crag-cloak.webp';
import crag_weapon from './hero-gear/crag-weapon.webp';
import jade_boots from './hero-gear/jade-boots.webp';
import jade_helmet from './hero-gear/jade-helmet.webp';
import jade_armor from './hero-gear/jade-armor.webp';
import jade_shield from './hero-gear/jade-shield.webp';
import jade_cloak from './hero-gear/jade-cloak.webp';
import jade_weapon from './hero-gear/jade-weapon.webp';

// Original illustrated assets from the approved VVR hero art direction.
// Preserve the existing art key, icon sizing, SVG wrapper and accessibility.
const artImages:Record<string,string>={
 'sun-boots':sun_boots,
 'sun-helmet':sun_helmet,
 'sun-armor':sun_armor,
 'sun-shield':sun_shield,
 'sun-cloak':sun_cloak,
 'sun-weapon':sun_weapon,
 'crag-boots':crag_boots,
 'crag-helmet':crag_helmet,
 'crag-armor':crag_armor,
 'crag-shield':crag_shield,
 'crag-cloak':crag_cloak,
 'crag-weapon':crag_weapon,
 'jade-boots':jade_boots,
 'jade-helmet':jade_helmet,
 'jade-armor':jade_armor,
 'jade-shield':jade_shield,
 'jade-cloak':jade_cloak,
 'jade-weapon':jade_weapon,
};
export function HeroIcon({art,className=''}:{art:string;className?:string}){
 if(!Object.hasOwn(artImages,art))return null;
 return <svg viewBox="0 0 64 64" aria-hidden="true" data-art={art} className={'icon '+className}>
  <image href={artImages[art]} width="64" height="64" preserveAspectRatio="xMidYMid meet"/>
 </svg>;
}
