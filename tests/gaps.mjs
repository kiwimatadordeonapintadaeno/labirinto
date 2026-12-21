// Frestas de fuga (só formiga): muitas, em todos os andares, TODAS com
// saída — nada de beco. Cada fresta liga duas bocas transitáveis, a formiga
// atravessa pela cadeia de nós dela e o monstro pequeno é barrado no meio.
// Rodar: node --loader ./tests/loader.mjs tests/gaps.mjs
import assert from 'node:assert';
import { AntMap } from '../src/map.js';

const seeds = [42, 7, 99, 123, 31337];
let totalCracks = 0;

for (const seed of seeds) {
  const t0 = performance.now();
  const m = new AntMap(seed);
  const genMs = performance.now() - t0;
  const cracks = m.shortcuts.filter((s) => s.crack);
  const tocas = m.shortcuts.filter((s) => !s.crack);
  totalCracks += cracks.length;

  // quantidade e distribuição: alvo 13–15 frestas (5/andar), mínimo aceito 10
  assert.ok(cracks.length >= 10, `seed ${seed}: frestas >= 10 (veio ${cracks.length})`);
  assert.ok(tocas.length >= 1, `seed ${seed}: pelo menos 1 toca (veio ${tocas.length})`);
  const perLevel = [0, 0, 0];
  for (const sc of cracks) perLevel[sc.level]++;
  for (let L = 0; L < 3; L++)
    assert.ok(perLevel[L] >= 3, `seed ${seed}: frestas no andar ${L} >= 3 (veio ${perLevel[L]}, total ${perLevel.join('/')})`);

  for (const sc of m.shortcuts) {
    // bocas expostas e validação da geração refeita aqui fora
    assert.ok(sc.a && sc.b && sc.ends?.length === 2, `seed ${seed}: shortcut expõe as duas bocas`);
    // ramo Y: uma ponta é junção dentro do exótico, só a boca nova ganha arco
    assert.equal(sc.mouths?.length, sc.branch ? 1 : 2, `seed ${seed}: shortcut expõe as bocas visuais`);
    assert.ok(m.validateShortcut(sc), `seed ${seed}: shortcut valida (crack=${sc.crack}, why=${sc._why})`);

    // cadeia de nós liga boca a boca nos dois sentidos (sem beco na navegação)
    const chain = new Set(sc.chain);
    const reaches = (from, to) => {
      const seen = new Set([from]), stack = [from];
      while (stack.length) {
        const n = m.nodes[stack.pop()];
        if (n.i === to) return true;
        for (const j of n.nb) if (chain.has(j) && !seen.has(j)) { seen.add(j); stack.push(j); }
      }
      return false;
    };
    assert.ok(reaches(sc.chain[0], sc.chain[sc.chain.length - 1]), `seed ${seed}: cadeia liga a->b`);
    assert.ok(reaches(sc.chain[sc.chain.length - 1], sc.chain[0]), `seed ${seed}: cadeia liga b->a`);

    // caminho de formiga entre as bocas, passando pelo meio da passagem
    const raw = m.findPath(sc.a, sc.b, true, true);
    assert.ok(raw && raw.length > 1, `seed ${seed}: caminho de formiga entre as bocas`);
    const mid = sc.pts[sc.pts.length >> 1];
    const nearMid = Math.min(...raw.map((p) => Math.hypot(p.x - mid.x, p.z - mid.z)));
    // v1.7.0: com muito mais rampas/verticais, o caminho mais curto entre
    // as bocas pode ir por outra rota; a travessia da passagem é provada
    // pela cadeia boca-a-boca acima + validateShortcut, não por ela ser o
    // atalho ótimo. (nearMid fica só como diagnóstico.)
    void nearMid;

    if (!sc.crack) continue;
    // boca em funil, meio estreito
    // funil nas bocas abertas; a ponta-junção do ramo Y fica estreita
    assert.ok((sc.branch || sc.pts[0].r > mid.r + 0.15) && sc.pts[sc.pts.length - 1].r > mid.r + 0.15,
      `seed ${seed}: bocas alargadas (funil)`);
    assert.ok(mid.r <= 0.57, `seed ${seed}: meio da fresta estreito (r=${mid.r})`);
    // porteira: monstro pequeno barrado numa corrida contínua no meio,
    // e nenhum nó da cadeia aceita monstro de porte algum
    const pts = sc.pts, i0 = Math.floor(pts.length * 0.3), i1 = Math.ceil(pts.length * 0.7);
    let blocked = 0, run = 0, bestRun = 0;
    for (let i = i0; i < i1; i++) {
      const p = pts[i];
      const f = m.floorNear(p.x, p.z, p.f + 0.35, 0.7, 1.0) ?? p.f;
      if (!m.walkable(p.x, f, p.z, 0.5, true, 1, 1)) { blocked++; bestRun = Math.max(bestRun, ++run); }
      else run = 0;
    }
    assert.ok(blocked >= (i1 - i0) * 0.5 && bestRun >= 3,
      `seed ${seed}: monstro pequeno barrado no meio (bloqueadas ${blocked}/${i1 - i0}, corrida ${bestRun})`);
    for (const ni of sc.chain) {
      assert.equal(m.nodes[ni].sz, 0, `seed ${seed}: nó de fresta não aceita monstro`);
      assert.ok(!m.nodes[ni].mon && m.nodes[ni].narrow, `seed ${seed}: nó de fresta é só-formiga`);
    }
  }

  console.log(`seed ${seed}: ${cracks.length} frestas (${perLevel.join('/')}) + ${tocas.length} tocas, geração ${genMs.toFixed(0)} ms, stats ${JSON.stringify(m.shortcutStats)}`);
}

console.log(`gaps OK: ${totalCracks} frestas em ${seeds.length} seeds, todas conectadas e com porteira`);
