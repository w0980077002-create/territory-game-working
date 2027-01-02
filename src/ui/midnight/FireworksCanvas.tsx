import {useEffect,useRef} from 'react';
import {Fireworks} from './fireworks';

/** Every new `shot` launches a volley; the canvas works only while something is in the air. */
export function FireworksCanvas({shot,count=5,width=432,height=360,className}:{shot:number;count?:number;width?:number;height?:number;className?:string}){
 const canvas=useRef<HTMLCanvasElement>(null),show=useRef<Fireworks|null>(null),frame=useRef(0);
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
 useEffect(()=>{
  const c=canvas.current?.getContext('2d');
  if(!shot||!c)return;
  const works=show.current??=new Fireworks(width,height);
  works.launch(count);
  cancelAnimationFrame(frame.current);
  let last=performance.now();
  const tick=(now:number)=>{
   works.step(Math.min(.05,(now-last)/1000));last=now;works.draw(c);
   if(works.busy)frame.current=requestAnimationFrame(tick);
  };
  frame.current=requestAnimationFrame(tick);
 },[shot,count,width,height]);
 return <canvas ref={canvas} width={width} height={height} className={className} aria-hidden="true"/>;
}
