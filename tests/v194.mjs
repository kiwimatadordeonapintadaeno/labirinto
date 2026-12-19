// v1.9.4: segurando para desenterrar, timer do casulo para
import { readFileSync } from 'node:fs';
let fail=0; const ok=(c,m)=>{console.log((c?'ok  ':'FALHA ')+m); if(!c)fail++;};
const g=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
ok(g.includes('beingDug') && g.includes('timer do casulo PARA'),'casulo pausa enquanto desenterra');
ok(/if \(!beingDug\) \{\s*e\.buryT -= dt;/.test(g),'buryT so decrementa sem resgate ativo');
console.log(fail?fail+' falhas':'v194 ok'); process.exit(fail?1:0);
