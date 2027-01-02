import {clips} from './actorGeometry';

/** Where the flying cap ends in every pose of the goose: x and y in pixels of the frame, tilt, and the size of the frame. */
const heads:readonly (readonly [number,number,number])[]=[[70,9,-.06],[72,9,-.06],[70,9,-.06],[96,14,-.02],[148,27,.12],[160,13,.12],[64,11,-.16],[166,22,.2]];
const flying:readonly (readonly [number,number,number])[]=[[128,9,-.04],[156,11,-.04],[162,9,-.04],[163,9,-.04],[156,9,-.04],[150,11,-.04],[144,11,-.04],[120,11,-.04]];
const still=[171,16,-.06] as const;
/** The New Year hat over the pilot cap. A picture only: the goose keeps its place, its size and its strength. */
export function drawGooseHat(c:CanvasRenderingContext2D,clip:string,frame:number,box:{x:number;y:number;width:number;height:number}){
 const run=clip==='goose_aviator:run',head=frame<0?still:run?flying[frame]:clip==='goose_aviator'?heads[frame]:undefined;if(!head)return;
 const source=frame<0?{w:clips[clip].fallback.width,h:clips[clip].fallback.height}:{w:clips[clip].frames[frame].rect[2],h:clips[clip].frames[frame].rect[3]};
 const unit=frame<0?box.height/clips[clip].fallback.height*2.6:box.height/source.h*(run?1.35:1);
 c.save();c.translate(box.x+head[0]/source.w*box.width,box.y+head[1]/source.h*box.height);c.rotate(head[2]);c.scale(unit,unit);
 c.lineJoin='round';c.lineCap='round';c.lineWidth=1.9;c.strokeStyle='#26120a';
 const cloth=c.createLinearGradient(-14,-30,16,4);cloth.addColorStop(0,'#a81218');cloth.addColorStop(.55,'#e2332a');cloth.addColorStop(1,'#b3161a');c.fillStyle=cloth;c.beginPath();c.moveTo(-20,3);c.bezierCurveTo(-18,-18,-6,-31,5,-32);c.bezierCurveTo(-4,-36,-30,-34,-35,-13);c.bezierCurveTo(-31,-15,-27,-16,-24,-14);
 c.bezierCurveTo(-26,-24,-14,-30,-8,-30);c.moveTo(-20,3);c.bezierCurveTo(-22,-20,-10,-34,4,-31);c.bezierCurveTo(16,-26,20,-10,20,3);c.closePath();c.fill();c.stroke();
 c.fillStyle='#ff8a7360';c.beginPath();c.ellipse(5,-17,4,9,-.3,0,Math.PI*2);c.fill();
 c.fillStyle='#fff';c.beginPath();c.arc(-31,-10,7.5,0,Math.PI*2);c.fill();c.stroke();
 c.beginPath();c.moveTo(-23,1);c.bezierCurveTo(-26,-7,-16,-7,-13,-5);c.bezierCurveTo(-8,-10,-2,-9,1,-6);c.bezierCurveTo(6,-10,13,-8,15,-5);c.bezierCurveTo(24,-7,27,2,22,6);c.bezierCurveTo(17,11,10,9,7,7);c.bezierCurveTo(2,11,-6,11,-9,7);c.bezierCurveTo(-15,11,-24,9,-23,1);c.closePath();c.fill();c.stroke();
 c.fillStyle='#b9d3e8';c.beginPath();c.ellipse(0,6,17,2.4,0,0,Math.PI*2);c.fill();c.beginPath();c.arc(-29,-7,3.2,0,Math.PI*2);c.fill();
 c.restore();
}
