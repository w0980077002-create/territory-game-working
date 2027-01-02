/**
 * Telegram's English players wait for a downloaded dictionary before the page mounts (#271). A portal bundle carries its
 * own dictionary and is started by the portal SDK, so its page mounts at once and the entry stays one plain statement.
 */
export function mountAtOnce(code:string){
 const begin=code.indexOf('// English players get an English first screen'),tail='else show();\n',end=code.indexOf(tail,begin);
 if(begin<0||end<begin)throw Error('Main dictionary wait changed; review the portal entry');
 return code.slice(0,begin)+"createRoot(document.getElementById('root')!).render(<App/>);\n"+code.slice(end+tail.length)+'\nvoid startTranslation();\n';
}
