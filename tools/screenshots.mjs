// Takes the product pictures for the website from a running demo. Usage: node tools/screenshots.mjs
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const base = process.env.BASE ?? 'http://localhost:3200', T = '/t/7a1d0c52-3f64-4b0e-9a11-0d5e6c2b8f01', out = fileURLToPath(new URL('../apps/site/public/screens/', import.meta.url));
mkdirSync(out, { recursive: true });
const shots = { dashboard: T, graph: `${T}/graph`, chain: `${T}/graph`, finding: `${T}/findings/PA-002`, copilot: `${T}/copilot`, scripts: `${T}/scripts?control=ID-002`, licences: `${T}/licences`, tenants: '/tenants' };
const b = await chromium.launch();
await Promise.all(['dark', 'light'].map(async (theme) => {
  const ctx = await b.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' }); await ctx.addCookies([{ name: 'theme', value: theme, url: base }]);
  const p = await ctx.newPage();
  for (const [name, url] of Object.entries(shots)) {
    await p.goto(base + url, { waitUntil: 'networkidle' });
    if (name === 'chain') await p.getByRole('button', { name: /Warehouse North is shared/ }).click();
    await p.waitForTimeout(600);
    await sharp(await p.screenshot()).webp({ quality: 82 }).toFile(`${out}${name}-${theme}.webp`);
  }
}));
await b.close();
// The picture shown when someone shares a link.
await sharp(`${out}graph-dark.webp`).resize(1200, 630, { fit: 'cover', position: 'top' }).png().toFile(`${out}../og.png`);
