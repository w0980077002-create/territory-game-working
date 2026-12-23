// Compiled into SDK-test builds only. Host pause/mute never changes the player's saved sound preference.
let held=false,muted=false;
export function portalHeld(){return held}
export function portalMuted(){return held||muted}
export function setPortalHold(value:boolean){held=value}
export function setPortalMute(value:boolean){muted=value}
