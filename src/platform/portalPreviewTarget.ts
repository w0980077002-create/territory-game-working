/** Test-only compile-time flag. Never selected by query strings or SDK globals. */
export type PortalPreviewTarget='crazygames'|'gamepix'|'playgama'|'itchio';
declare const __VVR_PORTAL_PREVIEW__:unknown;
export function isPortalPreviewTarget(value:unknown):value is PortalPreviewTarget{
 return value==='crazygames'||value==='gamepix'||value==='playgama'||value==='itchio';
}
export const portalPreviewTarget:PortalPreviewTarget|undefined=
 typeof __VVR_PORTAL_PREVIEW__!=='undefined'&&isPortalPreviewTarget(__VVR_PORTAL_PREVIEW__)?__VVR_PORTAL_PREVIEW__:undefined;
