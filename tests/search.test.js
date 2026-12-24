import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const dir = new URL('../public/data/', import.meta.url);
let answer; globalThis.self = globalThis; globalThis.postMessage = (m) => { if (m.hits || m.error) answer(m); };
globalThis.fetch = async (u) => { const t = fs.readFileSync(new URL(u), 'utf8'); return { ok: true, text: async () => t, json: async () => JSON.parse(t) }; };
await import('../src/cities.worker.js');
let id = 0; const ask = (q) => new Promise((r) => { answer = r; globalThis.onmessage({ data: { id: ++id, q, base: dir.href } }); });
test('towns are found through typing mistakes, other alphabets and other names', async () => {
  await ask('london'); await new Promise((r) => setTimeout(r, 1500));
  const slow = [];
  for (const [q, want] of Object.entries({ tashknet: 'Tashkent', toshkent: 'Tashkent', самарканд: 'Samarkand', samarqand: 'Samarkand', 'new yrok': 'New York City', 'new york': 'New York City', 'rio de janero': 'Rio de Janeiro', 'springfield, illinois': 'Springfield', 'qoʻqon': 'Qo‘qon', kokand: 'Qo‘qon', 'sao paolo': 'São Paulo', münchen: 'Munich', munich: 'Munich', москва: 'Moscow', istambul: 'Istanbul', pop: 'Pop', chust: 'Chust', wien: 'Vienna', londn: 'London', reykjavik: 'Reykjavík', 'buenos aries': 'Buenos Aires', 'fargʻona': 'Fergana', lond: 'London', paris: 'Paris', 'paris, us': 'Paris', wanaka: 'Wanaka' })) {
    const t = performance.now(); const { hits } = await ask(q); slow.push([Math.round(performance.now() - t), q]);
    if (hits[0]?.name !== want) console.log('MISS', q, hits.map((h) => `${h.name} ${h.cc}`).join(', '));
    if (/q/.test(q)) assert.ok(!hits[0].near, `${q} is a real spelling`);
    assert.ok(hits.slice(0, 3).some((h) => h.name === want), `${q} should offer ${want}`);
  }
  console.log('slowest ms', slow.sort((a, b) => b[0] - a[0]).slice(0, 4)); console.log('nonsense', (await ask('xqzwv')).hits.length);
});
