/** Fireworks for the holiday event. Pure decoration on its own canvas: it reads nothing from the fight. */
interface Spark {x:number;y:number;vx:number;vy:number;life:number;max:number;hue:number;size:number;trail:boolean}
const hues=[46,8,196,286,128,330];
export class Fireworks{
 private sparks:Spark[]=[];
 private rockets:{x:number;y:number;top:number;hue:number;delay:number;kind:number}[]=[];
 constructor(private width:number,private height:number,private random=Math.random){}
 get busy(){return this.sparks.length>0||this.rockets.length>0}
 launch(count:number){
  for(let i=0;i<count;i++)this.rockets.push({
   x:this.width*(.14+.72*this.random()),y:this.height,top:this.height*(.12+.34*this.random()),
   hue:hues[Math.floor(this.random()*hues.length)],delay:i*.2+this.random()*.12,kind:i%3,
  });
 }
 private burst(x:number,y:number,hue:number,kind:number){
  const total=kind===1?44:34;
  for(let i=0;i<total;i++){
   const angle=i/total*Math.PI*2,star=kind===2?.62+.38*Math.abs(Math.cos(angle*2.5)):1;
   const speed=(kind===1&&i%2?120:235)*star*(.9+.2*this.random()),life=.9+.6*this.random();
   this.sparks.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life,max:life,hue:kind===1&&i%2?hues[(hues.indexOf(hue)+2)%hues.length]:hue,size:3+2*this.random(),trail:kind!==0});
  }
 }
 step(dt:number){
  this.rockets=this.rockets.filter(r=>{
   if(r.delay>0){r.delay-=dt;return true}
   r.y-=900*dt;
   if(r.y>r.top)return true;
   this.burst(r.x,r.top,r.hue,r.kind);return false;
  });
  this.sparks=this.sparks.filter(s=>{
   s.life-=dt;s.x+=s.vx*dt;s.y+=s.vy*dt;
   const drag=Math.exp(-1.7*dt);s.vx*=drag;s.vy=s.vy*drag+95*dt;
   return s.life>0;
  });
 }
 draw(c:CanvasRenderingContext2D){
  c.clearRect(0,0,this.width,this.height);
  c.save();c.globalCompositeOperation='lighter';c.lineCap='round';
  for(const r of this.rockets)if(r.delay<=0){
   c.strokeStyle=`hsl(${r.hue} 100% 78%)`;c.lineWidth=5;c.beginPath();c.moveTo(r.x,r.y);c.lineTo(r.x,r.y+46);c.stroke();
  }
  for(const s of this.sparks){
   const f=s.life/s.max;c.globalAlpha=Math.min(1,f*1.6);
   if(s.trail){c.strokeStyle=`hsl(${s.hue} 100% 62%)`;c.lineWidth=s.size*.8;c.beginPath();c.moveTo(s.x,s.y);c.lineTo(s.x-s.vx*.07,s.y-s.vy*.07);c.stroke()}
   c.fillStyle=`hsl(${s.hue} 100% ${62+26*f}%)`;c.beginPath();c.arc(s.x,s.y,s.size*(.4+.6*f),0,Math.PI*2);c.fill();
  }
  c.restore();
 }
}
