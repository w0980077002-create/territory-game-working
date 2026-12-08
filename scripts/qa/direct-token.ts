// Prints session tokens made by the Edge Function's own issueVvrSession, for the database gateway test.
// Usage: node --import tsx scripts/qa/direct-token.ts <key> <player> → "<valid> <expired> <foreign-key>"
import {issueVvrSession} from '../../supabase/functions/_shared/vvr-identity.ts';
const [key,player]=process.argv.slice(2);
const now=Date.now();
const valid=await issueVvrSession(player,key,now);
const expired=await issueVvrSession(player,key,now-13*3600_000);
const foreign=await issueVvrSession(player,key.split('').reverse().join(''),now);
console.log([valid,expired,foreign].join(' '));
