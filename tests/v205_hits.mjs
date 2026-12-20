import { MONSTERS, ANT } from '../src/config.js';
let f=0;const ok=(c,m)=>{console.log((c?'ok  ':'FALHA ')+m);if(!c)f++;};
ok(MONSTERS.louva.hits===6&&MONSTERS.louva.atkCd===0.4,'louva: 6 golpes, 0,4s');
ok(MONSTERS.escorpiao.hits===1&&MONSTERS.escorpiao.atkCd>=1.2,'escorpiao: 1 hit, lento');
for(const [k,d] of Object.entries(MONSTERS)) ok(d.hits>=1&&d.atkCd>0,k+' tem hits/ritmo');
ok(Math.abs(ANT.hp/MONSTERS.louva.hits*6-ANT.hp)<1e-9,'dano fecha em 6');
console.log(f?f+' falhas':'v205 ok');process.exit(f?1:0);
