/** SDK-only coordinator. Independent visibility and SDK holds cannot release each other. */
export type PortalHoldReason='sdk'|'visibility';
export function createPortalSuspension(){
 const reasons=new Set<PortalHoldReason>();
 let resumeIntent=false;
 return {
  set(reason:PortalHoldReason,enabled:boolean,running:boolean){
   const previous=reasons.size>0;
   if(enabled)reasons.add(reason);else reasons.delete(reason);
   const held=reasons.size>0,changed=previous!==held;
   if(changed&&held)resumeIntent=running;
   const resume=changed&&!held&&resumeIntent;
   if(changed&&!held)resumeIntent=false;
   return {changed,held,resume};
  },
  held:()=>reasons.size>0,
 };
}
