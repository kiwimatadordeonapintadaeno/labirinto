// Carimba a versão nos módulos pra o navegador nunca misturar página nova com
// código velho (o GitHub Pages guarda cada arquivo 10 min no cache).
// Rodar ANTES de publicar, depois de trocar o número da versão no index.html:
//   node tools/stamp.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const html = readFileSync('index.html', 'utf8');
const ver = (html.match(/aria-label="Versão do jogo">v([^<]+)</) || [])[1];
if (!ver) throw new Error('versão não encontrada no index.html');
const imports = { three: 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js' };
for (const f of readdirSync('src').filter((f) => f.endsWith('.js')).sort()) imports[`./src/${f}`] = `./src/${f}?v=${ver}`;
const map = `<script type="importmap">\n${JSON.stringify({ imports }, null, 1)}\n</script>\n<script type="module" src="./src/main.js?v=${ver}"></script>`;
const out = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*<script type="module" src="\.\/src\/main\.js[^"]*"><\/script>/, map);
if (out === html && !html.includes(`main.js?v=${ver}"`)) throw new Error('bloco do importmap não encontrado');
writeFileSync('index.html', out);
console.log(`carimbado v${ver} em ${Object.keys(imports).length - 1} módulos`);
