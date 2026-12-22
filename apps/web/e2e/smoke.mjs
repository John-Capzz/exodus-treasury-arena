#!/usr/bin/env node
/**
 * EXODUS browser smoke test (Playwright via playwright-core + system Chrome, headless).
 *
 *   node apps/web/e2e/smoke.mjs                 # against http://localhost:3100
 *   EXODUS_URL=http://127.0.0.1:3100 node apps/web/e2e/smoke.mjs
 *   SMOKE_ONLY=routes|interactions node apps/web/e2e/smoke.mjs
 *   SMOKE_SHOTS=0 node apps/web/e2e/smoke.mjs   # skip screenshots
 *
 * Visits every route at desktop (1440×900) and mobile (390×844) and fails on console errors,
 * uncaught exceptions, same-origin HTTP ≥ 400, visible "Could not load" errors and horizontal
 * overflow on mobile. Then exercises the tour, modals, form validation, wallet button and mobile nav.
 * Never signs, never submits transactions and never calls privileged POST endpoints.
 * Screenshots go to docs/screenshots/.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = ((process.env.EXODUS_URL ?? process.env.ORBIT_URL) ?? 'http://localhost:3100').replace(/\/$/, '');
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.SMOKE_OUT ? resolve(process.env.SMOKE_OUT) : resolve(HERE, '../../../docs/screenshots');
const SHOTS = process.env.SMOKE_SHOTS !== '0';
const ONLY = process.env.SMOKE_ONLY ?? 'all';
const TOUR_KEY = 'exodus.tour.v1';
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

const results = []; // { name, viewport, ok, issues[] }
const log = (...a) => console.log(...a);

async function getJson(path) {
  const r = await fetch(BASE + path, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  return r.json();
}

/** Attach listeners that collect problems for the current page. */
function watch(page) {
  const issues = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Next dev server noise that is not an application error.
    if (/\[HMR\]|\[Fast Refresh\]|Download the React DevTools/i.test(t)) return;
    issues.push(`console.error: ${t.slice(0, 240)}`);
  });
  page.on('pageerror', (e) => issues.push(`uncaught: ${e.message.slice(0, 240)}`));
  page.on('response', (r) => {
    const u = r.url();
    if (u.startsWith(BASE) && r.status() >= 400) issues.push(`HTTP ${r.status()} ${u.replace(BASE, '')}`);
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    const f = r.failure()?.errorText ?? '';
    // Aborted polling requests during navigation are expected.
    if (u.startsWith(BASE) && !/ERR_ABORTED|NS_BINDING_ABORTED/i.test(f)) issues.push(`request failed: ${u.replace(BASE, '')} (${f})`);
  });
  return issues;
}

async function settle(page, timeout = 60000) {
  await page.locator('h1').first().waitFor({ state: 'visible', timeout });
  // Wait for live data: no skeletons and no loading regions.
  await page
    .waitForFunction(
      () =>
        !document.querySelector('.skeleton') &&
        !document.querySelector('[aria-label="Loading"]') &&
        ![...document.querySelectorAll('[data-testid="exodus-status"]')].some((e) => /Loading/.test(e.textContent ?? '')),
      null,
      { timeout, polling: 250 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(1200);
}

async function newContext(browser, vp, { tourDone = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor ?? 1 });
  if (tourDone) await ctx.addInitScript((k) => localStorage.setItem(k, 'done'), TOUR_KEY);
  return ctx;
}

async function shot(page, name, full = true) {
  if (!SHOTS) return;
  await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: full, animations: 'allow' });
}

// ------------------------------------------------------------------ routes

async function routeChecks(browser, routes) {
  for (const [vpName, vp] of Object.entries(VIEWPORTS)) {
    const ctx = await newContext(browser, vp);
    const page = await ctx.newPage();
    for (const r of routes) {
      const issues = watch(page);
      const t0 = Date.now();
      try {
        const res = await page.goto(BASE + r.path, { waitUntil: 'domcontentloaded', timeout: 90000 });
        if (!res || res.status() >= 400) issues.push(`document HTTP ${res?.status()}`);
        await settle(page);
        const errBox = await page.locator('[role="alert"]:has-text("Could not load")').count();
        if (errBox) issues.push(`${errBox} "Could not load" error state(s) visible`);
        if (!(await page.getByTestId('wallet-connect').isVisible())) issues.push('wallet connect button not visible');
        // Compare with the configured width: mobile Chrome widens innerWidth when content overflows.
        const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        if (sw > vp.width + 1 || iw > vp.width + 1) issues.push(`horizontal overflow: document ${sw}px / layout ${iw}px > ${vp.width}px`);
        if (r.expect) {
          const n = await page.locator(r.expect).count();
          if (!n) issues.push(`expected element missing: ${r.expect}`);
        }
        await shot(page, `${r.name}-${vpName}`);
      } catch (e) {
        issues.push(`exception: ${String(e.message ?? e).split('\n')[0]}`);
      }
      page.removeAllListeners('console');
      page.removeAllListeners('pageerror');
      page.removeAllListeners('response');
      page.removeAllListeners('requestfailed');
      results.push({ name: r.path, viewport: vpName, ok: issues.length === 0, issues, ms: Date.now() - t0 });
      log(`${issues.length ? 'FAIL' : 'pass'}  ${vpName.padEnd(7)} ${r.path}  (${((Date.now() - t0) / 1000).toFixed(1)}s)${issues.length ? '\n      ' + issues.join('\n      ') : ''}`);
    }
    await ctx.close();
  }
}

// ------------------------------------------------------------------ interactions

async function check(name, viewport, fn, browser, opts) {
  const ctx = await newContext(browser, VIEWPORTS[viewport], opts);
  const page = await ctx.newPage();
  const issues = watch(page);
  const t0 = Date.now();
  try {
    await fn(page, issues);
  } catch (e) {
    issues.push(`exception: ${String(e.message ?? e).split('\n')[0]}`);
  }
  results.push({ name, viewport, ok: issues.length === 0, issues, ms: Date.now() - t0 });
  log(`${issues.length ? 'FAIL' : 'pass'}  ${viewport.padEnd(7)} ${name}${issues.length ? '\n      ' + issues.join('\n      ') : ''}`);
  await ctx.close();
}

const expectTrue = (issues, cond, msg) => {
  if (!cond) issues.push(msg);
};

async function tourStep(page) {
  const card = page.getByTestId('tour-card');
  await card.waitFor({ state: 'visible', timeout: 20000 });
  return card.getAttribute('data-step');
}

async function waitStep(page, step, timeout = 30000) {
  await page.locator(`[data-testid="tour-card"][data-step="${step}"]`).waitFor({ state: 'visible', timeout });
}

async function spotlightFound(page, timeout = 45000) {
  // The spotlight ring renders once the target element is found and measured.
  return page
    // Two rings can coexist briefly (outgoing + incoming step); wait for any visible one.
    .locator('[data-testid="tour"] .ring-1')
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'visible', timeout })
    .then(() => true)
    .catch(() => false);
}

async function tourFlow(page, issues, vpName) {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  expectTrue(issues, (await tourStep(page)) === 'welcome', 'tour did not auto-start on first visit at "welcome"');
  if (vpName === 'desktop') await shot(page, 'tour-welcome-desktop', false);

  // Order: welcome → arena → agents → treasury → approval → cctp (the EXODUS loop).
  await page.getByTestId('tour-next').click();
  await waitStep(page, 'arena');
  await page.waitForURL('**/arena', { timeout: 30000 });
  expectTrue(issues, await spotlightFound(page), 'arena step: spotlight target [data-tour=arena-markets] not found');

  await page.getByTestId('tour-back').click();
  await waitStep(page, 'welcome');

  await page.keyboard.press('ArrowRight');
  await waitStep(page, 'arena');

  await page.getByTestId('tour-next').click();
  await waitStep(page, 'agents');
  await page.waitForURL('**/agents', { timeout: 30000 });
  expectTrue(issues, await spotlightFound(page), 'agents step: spotlight not found');
  if (vpName === 'desktop') {
    await page.waitForTimeout(700);
    await shot(page, 'tour-agents-desktop', false);
  }

  await page.getByTestId('tour-next').click();
  await waitStep(page, 'treasury');
  await page.waitForURL('**/command', { timeout: 30000 });
  expectTrue(issues, await spotlightFound(page), 'treasury step: spotlight target [data-tour=treasury] not found');
  await page.waitForTimeout(700);
  await shot(page, `tour-treasury-${vpName}`, false);

  if (vpName === 'desktop') {
    await page.getByTestId('tour-next').click();
    await waitStep(page, 'approval');
    expectTrue(issues, await spotlightFound(page), 'approval step: spotlight not found');
    await page.getByTestId('tour-next').click();
    await waitStep(page, 'cctp');
    await page.waitForURL('**/crosschain', { timeout: 30000 });
    expectTrue(issues, await spotlightFound(page), 'cctp step: spotlight not found');
    await page.waitForTimeout(700);
    await shot(page, 'tour-cctp-desktop', false);
    await page.getByTestId('tour-next').click(); // Finish
  } else {
    await page.getByTestId('tour-skip').click();
  }
  await page.getByTestId('tour-card').waitFor({ state: 'hidden', timeout: 5000 });
  const stored = await page.evaluate((k) => localStorage.getItem(k), TOUR_KEY);
  expectTrue(issues, stored === 'done', `tour completion not stored (got ${stored})`);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  expectTrue(issues, (await page.getByTestId('tour-card').count()) === 0, 'tour reappeared after reload');

  await page.goto(BASE + '/settings', { waitUntil: 'domcontentloaded' });
  // A CDN can serve the static HTML before React hydrates; wait so the click is not lost.
  await settle(page);
  await page.getByTestId('restart-tour').click();
  expectTrue(issues, (await tourStep(page)) === 'welcome', 'restart from Settings did not open the tour at "welcome"');
  await page.keyboard.press('Escape');
  await page.getByTestId('tour-card').waitFor({ state: 'hidden', timeout: 5000 });

  await page.getByTestId('tour-help').click();
  expectTrue(issues, (await tourStep(page)) === 'welcome', 'help button did not open the tour');
  await page.getByRole('button', { name: 'Close tour' }).click();
  await page.getByTestId('tour-card').waitFor({ state: 'hidden', timeout: 5000 });
}

async function interactionChecks(browser, ids) {
  await check('tour: auto-start, next/back/keys, spotlight, skip, persist, restart', 'desktop', (p, i) => tourFlow(p, i, 'desktop'), browser, { tourDone: false });
  await check('tour: mobile next/back/skip, persist, restart', 'mobile', (p, i) => tourFlow(p, i, 'mobile'), browser, { tourDone: false });

  if (ids.proposalWithExplanation !== null) {
    await check(`modal: reason-hash verifier on /proposals/${ids.proposalWithExplanation}`, 'desktop', async (page, issues) => {
      await page.goto(`${BASE}/proposals/${ids.proposalWithExplanation}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await settle(page);
      await page.getByTestId('verify-hash').click();
      const dlg = page.locator('dialog[open]');
      await dlg.waitFor({ state: 'visible', timeout: 5000 });
      await dlg.getByText(/^(Match|Mismatch)$/).waitFor({ timeout: 10000 });
      expectTrue(issues, (await dlg.getByText('Match', { exact: true }).count()) === 1, 'reason hash did not verify as Match in the browser');
      await shot(page, 'modal-verify-reason-desktop', false);
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'hidden', timeout: 5000 });
      await page.getByTestId('verify-hash').click();
      await page.locator('dialog[open]').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Close dialog' }).click();
      await page.locator('dialog[open]').waitFor({ state: 'hidden', timeout: 5000 });
    }, browser);
  }

  const HOSTED = (await getJson('/api/config').catch(() => ({})))?.mode === 'hosted';

  if (HOSTED)
    await check('hosted: banner, operator-only actions labelled, privileged APIs refused', 'desktop', async (page, issues) => {
      await page.goto(`${BASE}/arena`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await settle(page);
      await page.getByTestId('hosted-banner').waitFor({ timeout: 15000 });
      expectTrue(issues, (await page.getByTestId('create-market-form').count()) === 0, 'create-market form rendered on the hosted demo');
      await page.getByTestId('operator-tools').getByText('Local operator instance only').waitFor({ timeout: 5000 });
      await page.goto(`${BASE}/agents`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await settle(page);
      await page.getByRole('button', { name: 'Local operator only' }).first().waitFor({ timeout: 15000 });
      for (const [path, body] of [['/api/markets', {}], ['/api/agents/vega/cycle', {}], ['/api/proposals/2/execute', {}]]) {
        const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-exodus-admin-token': 'guess' }, body: JSON.stringify(body) });
        expectTrue(issues, r.status === 403, `POST ${path} returned ${r.status}, expected 403 on the hosted demo`);
      }
      await shot(page, 'hosted-agents-desktop', false);
    }, browser);

  if (!HOSTED) await check('forms: create-market validation (no submission)', 'desktop', async (page, issues) => {
    await page.goto(`${BASE}/arena`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await settle(page);
    const form = page.getByTestId('create-market-form');
    await form.scrollIntoViewIfNeeded();
    // Empty strike → client error, nothing sent.
    let posted = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/api/markets')) posted++;
    });
    await form.locator('input[name="close"]').fill('0');
    await form.getByRole('button', { name: 'Create market' }).click();
    await form.getByText('Enter a strike price in USD.').waitFor({ timeout: 3000 });
    await form.getByText('Whole minutes, at least 1.').waitFor({ timeout: 3000 });
    expectTrue(issues, (await form.locator('input[name="strike"]').getAttribute('aria-invalid')) === 'true', 'strike input not marked aria-invalid');
    await form.locator('input[name="strike"]').fill('-5');
    await form.locator('input[name="close"]').fill('30');
    await form.locator('input[name="resolve"]').fill('10');
    await form.getByRole('button', { name: 'Create market' }).click();
    await form.getByText('Strike must be a number above zero.').waitFor({ timeout: 3000 });
    await form.getByText('Must be after the close time.').waitFor({ timeout: 3000 });
    expectTrue(issues, posted === 0, `invalid form still POSTed ${posted} time(s)`);
    await form.screenshot({ path: join(OUT, 'form-validation-desktop.png') }).catch(() => undefined);
  }, browser);

  await check('forms: add-treasury validation, owner-gated controls disabled without wallet', 'desktop', async (page, issues) => {
    await page.goto(`${BASE}/treasury`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await settle(page);
    await page.getByLabel('Treasury contract id').fill('not-a-contract');
    await page.getByRole('button', { name: 'Add & select' }).click();
    await page.getByText('Enter a contract id (C… 56 characters).').waitFor({ timeout: 3000 });
    for (const name of ['Sign policy update', 'Sign withdrawal', 'Sign deposit', 'Deploy treasury', 'Emergency pause']) {
      const b = page.getByRole('button', { name }).first();
      if ((await b.count()) === 0) issues.push(`button "${name}" missing`);
      else expectTrue(issues, await b.isDisabled(), `button "${name}" should be disabled without the owner wallet`);
    }
    const gate = await page.getByText(/Only the treasury owner can|Connect the owner wallet/).count();
    expectTrue(issues, gate > 0, 'no owner-gating explanation shown');
  }, browser);

  await check('command: approvals gated, exodus flow rendered from live data', 'desktop', async (page, issues) => {
    await page.goto(`${BASE}/command`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await settle(page);
    const flow = page.getByTestId('exodus-flow');
    await flow.waitFor({ state: 'visible' });
    const status = (await page.getByTestId('exodus-status').first().textContent()) ?? '';
    expectTrue(issues, !/Loading/.test(status), `exodus status still loading: ${status}`);
    const approve = page.getByRole('button', { name: 'Approve' });
    if (await approve.count()) expectTrue(issues, await approve.first().isDisabled(), 'Approve enabled without the owner wallet');
    const nodes = await flow.locator('[data-node]').count();
    expectTrue(issues, nodes === 6, `expected 6 exodus nodes, got ${nodes}`);
    await flow.screenshot({ path: join(OUT, 'exodus-flow-desktop.png') }).catch(() => undefined);
    await flow.locator('[data-node="arena"]').click();
    await page.waitForURL('**/arena', { timeout: 30000 });
  }, browser);

  await check('wallet: connect button opens the wallet picker without errors', 'desktop', async (page, issues) => {
    await page.goto(`${BASE}/settings`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await settle(page);
    const btn = page.getByTestId('wallet-connect');
    expectTrue(issues, await btn.isVisible(), 'wallet connect button not visible');
    await btn.click();
    // Stellar Wallets Kit renders its own modal (web component). We only check it loads cleanly.
    await page.waitForTimeout(3500);
    await shot(page, 'wallet-picker-desktop', false);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }, browser);

  await check('mobile nav: open, navigate, closes', 'mobile', async (page, issues) => {
    await page.goto(`${BASE}/command`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await settle(page); // wait for hydration + data; a click on server HTML before hydration is a no-op
    await page.getByTestId('mobile-menu').click();
    const nav = page.locator('#mobile-nav');
    await nav.waitFor({ state: 'visible', timeout: 3000 });
    await shot(page, 'mobile-nav-mobile', false);
    await nav.getByRole('link', { name: 'Arena' }).click();
    await page.waitForURL('**/arena', { timeout: 30000 });
    await nav.waitFor({ state: 'hidden', timeout: 5000 });
    expectTrue(issues, !(await nav.isVisible()), 'mobile nav did not close after navigating');
  }, browser);
}

// ------------------------------------------------------------------ main

async function main() {
  const config = await getJson('/api/config');
  const treasury = config.treasuries?.[0]?.id ?? null;
  const markets = await getJson('/api/markets').catch(() => []);
  const proposals = treasury ? await getJson(`/api/proposals?treasury=${treasury}`).catch(() => []) : [];
  const ids = {
    market: markets[0]?.id ?? null,
    proposal: proposals[0]?.id ?? null,
    proposalWithExplanation: proposals.find((p) => p.explanation && p.explanationVerified)?.id ?? null,
  };
  log(`EXODUS smoke → ${BASE}  treasury=${treasury}  market=${ids.market}  proposal=${ids.proposal}`);

  const routes = [
    { path: '/', name: 'landing', expect: '[data-testid="exodus-flow"]' },
    { path: '/command', name: 'command', expect: '[data-tour="treasury"]' },
    { path: '/arena', name: 'arena', expect: '[data-tour="arena-markets"]' },
    ...(ids.market !== null ? [{ path: `/arena/${ids.market}`, name: 'market-detail' }] : []),
    { path: '/agents', name: 'agents', expect: '[data-tour="agents-pipeline"]' },
    { path: '/treasury', name: 'treasury' },
    { path: '/proposals', name: 'proposals' },
    ...(ids.proposal !== null ? [{ path: `/proposals/${ids.proposalWithExplanation ?? ids.proposal}`, name: 'proposal-detail' }] : []),
    { path: '/crosschain', name: 'crosschain', expect: '[data-tour="cctp-flow"]' },
    { path: '/leaderboard', name: 'leaderboard' },
    { path: '/activity', name: 'activity' },
    { path: '/settings', name: 'settings', expect: '[data-testid="restart-tour"]' },
    { path: '/does-not-exist', name: 'not-found', allow404: true },
  ];

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    if (ONLY === 'all' || ONLY === 'routes') {
      await routeChecks(browser, routes.filter((r) => !r.allow404));
      // 404 page: the document 404 is expected; only check it renders without client errors.
      const ctx = await newContext(browser, VIEWPORTS.desktop);
      const page = await ctx.newPage();
      const issues = watch(page);
      await page.goto(BASE + '/does-not-exist', { waitUntil: 'domcontentloaded' });
      await page.getByText('Off the map').waitFor({ timeout: 30000 });
      await shot(page, 'not-found-desktop', false);
      // The document's own 404 shows as a console error; over HTTP/2 Chrome omits the reason phrase ("404 ()").
      const real = issues.filter((x) => !/HTTP 404 \/does-not-exist/.test(x) && !/status of 404 \((Not Found)?\)/.test(x));
      results.push({ name: '/does-not-exist (404 page)', viewport: 'desktop', ok: real.length === 0, issues: real });
      log(`${real.length ? 'FAIL' : 'pass'}  desktop /does-not-exist (404 page)${real.length ? '\n      ' + real.join('\n      ') : ''}`);
      await ctx.close();
    }
    if (ONLY === 'all' || ONLY === 'interactions') await interactionChecks(browser, ids);
  } finally {
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok);
  log('\n| Check | Viewport | Result | Issues |\n|---|---|---|---|');
  for (const r of results) log(`| ${r.name} | ${r.viewport} | ${r.ok ? 'pass' : 'FAIL'} | ${r.issues.join('; ').replace(/\|/g, '/') || '—'} |`);
  log(`\n${results.length - failed.length}/${results.length} passed. Screenshots: ${SHOTS ? OUT : 'skipped'}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
