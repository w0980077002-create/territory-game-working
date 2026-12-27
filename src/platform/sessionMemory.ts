/** Public Playgama build: progress goes through Bridge; notes of one visit live here instead of browser storage. */
const values=new Map<string,string>();
export const sessionMemory={
 get length(){return values.size},
 key(index:number){return [...values.keys()][index]??null},
 getItem(key:string){return values.get(key)??null},
 setItem(key:string,value:string){values.set(key,String(value))},
 removeItem(key:string){values.delete(key)},
};
