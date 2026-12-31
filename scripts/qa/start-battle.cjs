// The first battle of a new guest starts by itself after a few seconds, so a plain click on the axes could stop it instead.
// The axes are still pressed: browsers allow sound only after a tap, and any other place on the screen may open a window.
module.exports=async function startBattle(frame){
 const axes=frame.locator('button.central'),running=frame.locator('button.central[aria-pressed=true]');
 // Right after a start by itself the game ignores one tap that was meant to start it (#272): press until it really stops.
 if(await running.count()){const still=frame.locator('button.central[aria-pressed=false]');await axes.click();
  await still.waitFor({timeout:2000}).catch(async()=>{await axes.click();await still.waitFor()});return axes.click()}
 const first=await frame.locator('.first-start:not(.wear-finds)').count();
 await axes.click();
 // It started in the same moment and the press stopped it. Only a battle that stays still for seconds is pressed again.
 if(first)await running.waitFor({timeout:4000}).catch(()=>axes.click());
};
