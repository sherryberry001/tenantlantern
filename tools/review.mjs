// Opens every page at three widths in both themes, saves screenshots, and reports console errors, failed requests,
// sideways overflow and axe violations. Usage: node tools/review.mjs <output folder> [filter]
// For another demo tenant: TENANT=<id>. For the website: SITE=1 BASE=http://localhost:3210 node tools/review.mjs <output folder>
import { mkdirSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from '@playwright/test';

const [out = 'review', filter = ''] = process.argv.slice(2), base = process.env.BASE ?? 'http://localhost:3200', T = `/t/${process.env.TENANT ?? '7a1d0c52-3f64-4b0e-9a11-0d5e6c2b8f01'}`;
const site = ['/', '/product', '/features', '/security', '/architecture', '/community', '/roadmap', '/changelog', '/about', '/privacy', '/terms', '/licence', '/docs', '/docs/getting-started', '/docs/entra-setup', '/docs/permissions', '/docs/controls', '/docs/control-schema', '/docs/methodology', '/docs/small-problems-that-meet', '/docs/unknown-is-not-a-pass', '/missing'];
const pages = process.env.SITE ? site : ['', '/briefing', '/briefing?days=90', '/coming-up', '/ask', '/coming-up?days=365', '/what-if', '/what-if?change=unused-accounts', '/what-if?view=plan', '/findings', '/findings/PA-002', '/graph', '/graph?view=access', '/graph?view=access&from=group:06b17d47-01bb-47e5-a017-63ee94c452ee', '/graph?view=access&from=app:2891da29-459d-42ce-a62d-6a1a1b8e7aa4&show=leak', '/graph?view=changes', '/graph?view=changes&all=1', '/reports/changes', '/graph?view=reviews', '/graph?view=key', '/identity?view=several', '/identity?view=credentials', '/identity?view=access', '/identity?view=access&policy=5b46719c-6089-4696-af84-7f705965de96', '/sharepoint?view=unused', '/sharepoint?view=alike', '/graph?view=access&show=new&from=user:47370409-6574-4260-a589-906550eef7fa', '/graph?view=unused', '/graph?view=owners', '/graph?view=outside', '/findings/SP-003', '/findings/SP-008', '/graph?view=reviews&from=user:47370409-6574-4260-a589-906550eef7fa', '/graph?view=access&from=user:47370409-6574-4260-a589-906550eef7fa', '/graph?view=access&from=user:47370409-6574-4260-a589-906550eef7fa&show=signin', '/graph?view=access&from=user:47370409-6574-4260-a589-906550eef7fa&show=leave', '/graph?view=access&from=user:47370409-6574-4260-a589-906550eef7fa&show=taken', '/graph?view=access&from=user:47370409-6574-4260-a589-906550eef7fa&show=compare&with=user:9ec775b6-5380-4298-aa8f-514ff0cdfd98', '/remediation', '/identity', '/identity?view=guests', '/identity?view=privileged', '/identity?view=apps', '/identity?view=app-review', '/identity?view=methods', '/identity?view=access', '/identity?view=protection', '/findings/CA-006', '/findings/APP-004', '/sharepoint', '/sharepoint?view=open', '/findings/SP-007', '/email', '/findings/EM-003', '/copilot', '/copilot?view=people', '/licences', '/licences?need=30&product=cf6b86cb-f088-4836-a112-4f1b6584421e', '/threats', '/threats?view=pretend', '/graph?view=access&show=delete&from=group:e90c2c10-43e8-4c4d-a39a-1021c49e4462', '/compliance', '/compliance?view=questions', '/identity?view=around', '/graph?view=outside&company=tidalfreight.example', '/reports/questions', '/assistant', '/scripts', '/reports', '/reports/executive', '/reports/monthly', '/reports/handbook', '/automation', '/history', '/audit', '/settings'].map((p) => T + p).concat(['/tasks', '/tenants', '/tenants/briefing', '/controls', '/controls/CA-001', '/settings', '/missing']);
const views = [['desktop', 1440, 900], ['tablet', 834, 1112], ['mobile', 390, 844]].flatMap((v) => ['dark', 'light'].map((t) => [...v, t]));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(), jobs = pages.filter((p) => p.includes(filter)).flatMap((p) => views.map((v) => ({ p, v }))), issues = new Map();
const add = (k, w) => issues.set(k, [...(issues.get(k) ?? []), w]);
await Promise.all(Array.from({ length: Number(process.env.WORKERS ?? 8) }, async () => {
  for (let j; (j = jobs.shift()); ) {
    const [name, width, height, theme] = j.v, ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: theme }), where = `${name}/${theme}`, short = j.p.replace(T, '') || '/dashboard', site = !!process.env.SITE;
    await ctx.addCookies([{ name: 'theme', value: theme, url: base }]);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !(short === '/missing' && m.text().includes('404'))) add(`${short} console: ${m.text().slice(0, 400)}`, where); });
    page.on('pageerror', (e) => add(`${short} exception: ${e.message.slice(0, 400)}`, where));
    try {
      const r = await page.goto(base + j.p, { waitUntil: 'networkidle', timeout: 45_000 });
      if (r.status() >= 400 && short !== '/missing') add(`${short} HTTP ${r.status()}`, where);
      await page.waitForTimeout(300);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) add(`${short} overflows by ${wide}px`, where);
      for (const x of (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()).violations) add(`${short} axe ${x.id}: ${x.nodes.slice(0, 2).map((n) => n.html.slice(0, 160) + ' | ' + (n.any[0]?.message ?? '').slice(0, 140)).join(' || ')}`, where);
      await page.screenshot({ path: `${out}/${short.replace(/^\//, '').replace(/[^\w]+/g, '_') || 'home'}${site || j.p.startsWith(T) ? '' : '_ws'}-${name}-${theme}.png`, fullPage: true });
    } catch (e) { add(`${short} ${String(e.message).slice(0, 200)}`, where); }
    await ctx.close();
  }
}));
await browser.close();
for (const [k, w] of [...issues].sort()) console.log(`- ${k}\n    ${w.length === 6 ? 'all views' : w.join(', ')}`);
console.log(`${issues.size} distinct issues`);
process.exitCode = issues.size ? 1 : 0;
