// Every hero's battle starts by itself after a few seconds (#277), so a plain click on the axes could stop it instead.
// The axes are still pressed: browsers allow sound only after a tap, and any other place on the screen may open a window.
module.exports=async function startBattle(frame){
 const axes=frame.locator('button.central'),running=frame.locator('button.central[aria-pressed=true]');
 // Right after a start by itself the game ignores one tap that was meant to start it (#272): press until it really stops.
 if(await running.count()){const still=frame.locator('button.central[aria-pressed=false]');await axes.click();
  await still.waitFor({timeout:2000}).catch(async()=>{await axes.click();await still.waitFor()});return axes.click()}
 await axes.click();
 // It started in the same moment and the press stopped it. Only a battle that stays still for seconds is pressed again.
 // Axes covered by a trophy are not a paused battle; whether the battle advances is what each check asserts next.
 await running.waitFor({timeout:4000}).catch(()=>axes.click({timeout:2000}).catch(()=>{}));
};
