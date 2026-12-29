// The first battle of a new guest starts by itself after a few seconds, so a plain click on the axes could stop it instead.
// The axes are still pressed: browsers allow sound only after a tap, and any other place on the screen may open a window.
module.exports=async function startBattle(frame){
 const axes=frame.locator('button.central'),running=frame.locator('button.central[aria-pressed=true]');
 if(await running.count()){await axes.click();await frame.locator('button.central[aria-pressed=false]').waitFor();return axes.click()}
 const first=await frame.locator('.first-start:not(.wear-finds)').count();
 await axes.click();
 // It started in the same moment and the press stopped it. Only a battle that stays still for seconds is pressed again.
 if(first)await running.waitFor({timeout:4000}).catch(()=>axes.click());
};
