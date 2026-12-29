// The first battle of a new guest starts by itself after a few seconds, so a plain click on the axes could stop it instead.
// The tap is still made: browsers allow sound only after one.
module.exports=async function startBattle(frame){
 const axes=frame.locator('button.central');
 if(await axes.getAttribute('aria-pressed')==='true')return frame.locator('canvas').first().click({position:{x:4,y:4},force:true});
 await axes.click();await frame.waitForTimeout(150);
 if(await axes.getAttribute('aria-pressed')!=='true')await axes.click();
};
