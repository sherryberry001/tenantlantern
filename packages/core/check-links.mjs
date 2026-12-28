// Checks that every documentation link in the control library and dataset catalogue resolves.
// Usage: npx tsx packages/core/check-links.mjs
import { CONTROLS, DATASETS } from './src/index.ts';
const urls = [...new Set([...CONTROLS.flatMap((c) => c.references.map((r) => r.url)), ...Object.values(DATASETS).map((d) => d.docs)])];
const bad = [];
const queue = [...urls];
await Promise.all(Array.from({ length: 10 }, async () => {
  for (let u = queue.pop(); u; u = queue.pop()) {
    try {
      const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      if (!r.ok) bad.push(`${r.status} ${u}`);
    } catch (e) { bad.push(`${e.name} ${u}`); }
  }
}));
console.log(`${urls.length} links checked, ${bad.length} broken`);
bad.forEach((b) => console.log(b));
process.exit(bad.length ? 1 : 0);
