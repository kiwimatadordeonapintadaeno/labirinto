import { readFileSync } from 'node:fs';
let f=0;const ok=(c,m)=>{console.log((c?'ok  ':'FALHA ')+m);if(!c)f++;};
const w=readFileSync(new URL('../src/waterfall.js',import.meta.url),'utf8');
ok(!w.includes('PointLight'),'sem luz nova');
ok(readFileSync(new URL('../src/noise.js',import.meta.url),'utf8').includes('waterfall'),'anel abafado perto da cachoeira');
console.log(f?f+' falhas':'v210 ok');process.exit(f?1:0);
