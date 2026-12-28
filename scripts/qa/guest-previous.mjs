// Run with cwd set to an unmodified earlier worktree and tsx installed there.
const bot=await import(process.cwd()+'/scripts/sim/bot.ts');
const store=await import(process.cwd()+'/src/core/store.ts');
bot.seedRandom(81);
bot.playCampaign('berserker',3,{maxSeconds:1600});
process.stdout.write(store.exportSave());
