import {useId} from 'react';

// Original 64-unit transparent inventory silhouettes. Outer shape, trim,
// inset, polished edge. Keep contours legible at the 32px inventory scale.
const artPaths:Record<string,string[]> = {
 'sun-weapon':['M5 53L24 34 16 26 23 23 29 27 48 6 60 4 57 18 37 36 42 42 38 49 29 41 12 60Z','M21 26L37 44M10 54L25 39','M30 28L50 8 57 7 55 16 36 34Z','M34 30L56 9'],
 'sun-shield':['M32 4A28 28 0 1 0 32 60A28 28 0 1 0 32 4Z','M32 10A22 22 0 1 0 32 54A22 22 0 1 0 32 10Z','M32 13L36 23 46 18 41 28 52 32 41 36 46 46 36 41 32 52 28 41 18 46 23 36 12 32 23 28 18 18 28 23Z','M13 20Q19 9 31 8'],
 'sun-helmet':['M8 53L10 27Q14 5 32 7Q56 6 56 33L58 54 43 60 40 43 32 52 25 43 21 60Z','M10 32L32 38 55 32M32 10V46','M13 31L27 36 25 42 13 39ZM51 31L37 36 39 42 51 39Z','M16 23Q19 14 26 14'],
 'sun-armor':['M19 6L26 9 32 16 40 7 52 10 61 26 49 31 50 58 14 58 15 31 3 26 10 11Z','M18 14L32 22 46 14M17 50H47','M16 28L32 36 48 28 47 42 32 48 17 42Z','M9 22L14 14M43 12L52 19'],
 'sun-boots':['M12 6H45L39 35 56 44 59 55 9 57 6 44 17 34Z','M14 13H42M11 51H55','M18 18H38L34 36 24 43 15 38 21 33Z','M24 23H33M23 30H31'],
 'sun-cloak':['M26 6L48 12Q43 37 59 56L36 52 30 60 6 53Q24 34 16 14Z','M18 16L31 23 46 15M12 51L29 55','M31 25L24 49 38 45Z','M21 18Q26 30 16 42'],
 'crag-weapon':['M7 51L31 26 17 13 29 3 44 7 60 25 50 41 38 33 16 61Z','M13 50L32 31M22 14L49 36','M20 14L31 6 43 10 56 25 48 33Z','M31 9L38 19 34 22 48 29M15 43L22 50'],
 'crag-shield':['M5 21L34 4 59 35 29 60 19 51Z','M11 27L39 10M24 51L54 29','M16 29L36 17 48 30 29 44Z','M25 30L34 23 40 30 31 38Z'],
 'crag-helmet':['M9 52L14 27 4 12 21 18 31 5 45 17 59 10 52 30 57 53 42 57 40 39 24 39 21 57Z','M13 32L32 26 51 32','M17 24L30 8 46 23 31 19Z','M21 24L30 13'],
 'crag-armor':['M5 25L8 10 23 5 32 18 40 5 57 11 60 27 48 29 52 57 13 57 15 29Z','M14 44H49M22 17L43 38','M7 22L11 12 22 8 32 21 42 9 54 13 58 25 46 21 44 28 32 24 21 29 17 21Z','M19 34L19 40M29 45H36'],
 'crag-boots':['M6 10L32 6 34 29 53 34 60 53 9 58 5 44 13 33Z','M10 48L55 45M15 26L31 24','M5 9L32 5 38 18 30 17 24 23 18 18 8 22Z','M37 36L48 39'],
 'crag-cloak':['M7 21L20 6 46 7 58 24 50 30 59 52 42 49 31 60 22 49 4 53 13 28Z','M14 43L30 52 50 41','M7 21L21 7 31 15 44 8 58 23 46 21 43 32 33 26 26 34 19 23Z','M13 19L21 12M47 15L50 19'],
 'jade-weapon':['M6 56L32 28 27 13 37 19 44 14 54 16 60 9 57 24 41 32 12 61Z','M14 51L37 27M31 22L42 28 55 21','M36 14L48 3 55 10 47 22 40 23Z','M42 14L48 8'],
 'jade-shield':['M32 3L43 17 59 22 54 43 32 61 9 43 5 22 22 17Z','M32 11L50 26 45 41 31 52 14 38 14 26Z','M32 17L42 31 32 47 22 31Z','M32 22V39M26 31H37'],
 'jade-helmet':['M6 55Q18 40 13 23L24 8 52 4 43 16Q58 35 58 54L41 60 32 52 19 60Z','M16 48Q21 17 32 18Q46 19 50 48','M21 47L25 33 33 25 43 46 32 52Z','M19 24L27 13 40 10'],
 'jade-armor':['M21 5L30 15 42 6 54 13 61 38 49 42 45 31 53 57 11 57 18 31 13 43 3 39 10 14Z','M20 10L39 35M42 10L24 34M18 36H46','M29 34H36L43 54H22Z','M14 19L9 35M51 20L56 36'],
 'jade-boots':['M6 30L15 18 11 7 25 13 38 10 37 26 52 25 60 38 54 52 13 56 4 45Z','M10 47L53 44','M6 29L12 15 21 21 30 15 39 23 31 33 21 28 15 35Z','M40 32L44 37M50 31L53 36'],
 'jade-cloak':['M12 14L25 6 45 8 52 23 46 28 56 54 41 60 28 48 7 53 19 27Z','M22 26L14 47M41 28L49 51','M11 16L24 6 33 12 46 7 54 24 44 21 38 29 29 24 19 30Z','M18 16L24 12M42 15L47 19'],
};
export function HeroIcon({art,className=''}:{art:string;className?:string}){
 const id=useId(),paths=artPaths[art];
 if(!Array.isArray(paths))return null;
 const sun=art.startsWith('sun'),crag=art.startsWith('crag'),cape=art.endsWith('cloak');
 const cloth=cape&&!crag?'#db352a':sun?'#963129':crag?'#246aa2':'#847897';
 const gem=sun?'#ffc343':crag?'#95edff':'#50ff9c';
 const metal=art.endsWith('weapon')||art==='sun-helmet';
 return <svg viewBox="0 0 64 64" aria-hidden="true" data-art={art} className={'icon '+className} strokeLinejoin="round" strokeLinecap="round">
  <defs><linearGradient id={id} x2=".32" y2="1"><stop stopColor="#fff3d3"/><stop offset=".32" stopColor={metal?'#a5acbd':cloth}/><stop offset="1" stopColor="#271a33"/></linearGradient></defs>
  <path d={paths[0]} fill={'url(#'+id+')'} stroke="#211829" strokeWidth="4"/>
  <path d={paths[1]} stroke={crag?'#e7faff':'#ffbc47'} fill="none" strokeWidth="4"/>
  <path d={paths[2]} fill={art==='sun-helmet'?'#261f31':art==='sun-weapon'?'#b8d1e8':crag||cape?'#e3eeff':gem} stroke="#352036" strokeWidth="2.5"/>
  <path d={paths[3]} fill="none" stroke="white" strokeWidth="2.5"/>
  {!metal&&<circle cx="32" cy={cape?21:32} r="5" fill={gem} stroke="#623619" strokeWidth="2"/>}
 </svg>
}
