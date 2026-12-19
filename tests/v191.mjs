// v1.9.1: cutscene nao pulavel + posicao/tamanho dos botoes configuraveis
import { readFileSync } from 'node:fs';
import { saveSettings, settings } from '../src/settings.js';
let fail=0; const ok=(c,m)=>{console.log((c?'ok  ':'FALHA ')+m); if(!c)fail++;};
const intro=readFileSync(new URL('../src/intro.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
ok(!intro.includes('onSkip') && !html.includes('para pular'),'cutscene sem pular (sem listener nem aviso)');
saveSettings({buttonScale:1.8,buttonOffsetX:-160,buttonOffsetY:-220});
ok(settings.buttonScale===1.8&&settings.buttonOffsetX===-160&&settings.buttonOffsetY===-220,'tamanho ate 180% e posicao X/Y salvos');
saveSettings({buttonScale:99,buttonOffsetX:9999,buttonOffsetY:9999});
ok(settings.buttonScale===1.8&&settings.buttonOffsetX===160&&settings.buttonOffsetY===60,'valores limitados (nao somem da tela)');
ok(html.includes('setButtonX')&&html.includes('setButtonY')&&html.includes('resetButtons'),'configuracoes tem posicao, tamanho e reset');
ok(html.includes('translate(var(--btn-x),var(--btn-y))'),'CSS aplica a posicao aos botoes');
console.log(fail?fail+' falhas':'v191 ok'); process.exit(fail?1:0);
