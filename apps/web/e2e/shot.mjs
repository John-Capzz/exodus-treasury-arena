// Dev helper: screenshot routes. Usage: node e2e/shot.mjs <outDir> <w>x<h> /route1 /route2 ...
import { chromium } from 'playwright-core';
const [out, size, ...routes] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const BASE = (process.env.EXODUS_URL ?? process.env.ORBIT_URL) ?? 'http://localhost:3100';
const b = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => { try { localStorage.setItem('exodus.tour.v1', 'done'); } catch {} });
const p = await ctx.newPage();
p.on('console', (m) => { if (m.type() === 'error') console.log('console.error', p.url(), m.text().slice(0, 300)); });
p.on('pageerror', (e) => console.log('pageerror', p.url(), e.message));
for (const r of routes) {
  await p.goto(BASE + r, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForTimeout(Number(process.env.WAIT ?? 7000));
  const name = (r === '/' ? 'home' : r.slice(1).replace(/\//g, '_')) + `-${w}.png`;
  await p.screenshot({ path: `${out}/${name}`, fullPage: process.env.FULL !== '0' });
  console.log('saved', name);
}
await b.close();
