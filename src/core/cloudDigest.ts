/** FNV-1a over the stored text: a bank mixed with chunks of an abandoned upload is refused, not restored. */
export function cloudDigest(text:string){let h=0x811c9dc5;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return h.toString(16).padStart(8,'0')}
