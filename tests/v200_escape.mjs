// v2.0: fuga sem cavar + animacao + casulo de apertar
import { readFileSync } from 'node:fs';
import { escapePhase, ESCAPE_TOTAL } from '../src/escape.js';
let fail=0; const ok=(c,m)=>{console.log((c?'ok  ':'FALHA ')+m); if(!c)fail++;};
ok(escapePhase(0).phase==='walk','comeca andando');
ok(escapePhase(1).phase==='climb','depois escala pra luz');
ok(escapePhase(ESCAPE_TOTAL-0.1).phase==='gone','some na luz');
ok(escapePhase(ESCAPE_TOTAL+1).phase==='done','termina escapada');
const g=readFileSync(new URL('../src/game.js',import.meta.url),'utf8');
ok(!g.includes("kind: 'exitdig'"),'sem mecanica de cavar saida');
ok(g.includes("banner('ESCAPOU!'"),'texto ESCAPOU apos subir');
ok(g.includes('camera fica pra tras')||g.includes('câmera fica pra trás'),'camera atras na fuga');
ok(g.includes('apertar várias vezes'),'casulo e apertar, nao segurar');
console.log(fail?fail+' falhas':'v200_escape ok'); process.exit(fail?1:0);
