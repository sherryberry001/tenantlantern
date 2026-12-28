// Puts several screenshots on one image. Usage: node tools/sheet.mjs out.png columns width height files...
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [out, cols, w, h, ...files] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage({ viewport: { width: cols * (Number(w) + 10), height: 400 } });
await p.setContent(`<body style="margin:0;background:#808;display:grid;gap:10px;grid-template-columns:repeat(${cols},${w}px)">${files.map((f) => `<div style="height:${h}px;overflow:hidden"><img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}"></div>`).join('')}`);
await p.screenshot({ path: out, fullPage: true }); await b.close();
