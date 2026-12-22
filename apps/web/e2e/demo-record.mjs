/**
 * Records the EXODUS demo video against a deployment (default: the public site), on Stellar TESTNET.
 *
 * A fresh Friendbot-funded keypair plays the user. The page talks to a test wallet over the
 * Freighter postMessage protocol and every signature is made in THIS Node process (as in
 * journeys.mjs). No project key is used, and every transaction shown is real.
 *
 * Captions, title cards and the visible cursor are injected into the recording only; the app is
 * unchanged. Waits for ledger confirmation are logged and later sped up (and labelled so on screen).
 *
 *   EXODUS_URL=https://exodus-treasury-arena.vercel.app DEMO_OUT=<dir> FFMPEG=<ffmpeg.exe> node e2e/demo-record.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';

const URL = (process.env.EXODUS_URL ?? 'https://exodus-treasury-arena.vercel.app').replace(/\/$/, '');
const OUT = resolve(process.env.DEMO_OUT ?? 'e2e/demo-out');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const SPEED = 4;
const PASS = 'Test SDF Network ; September 2015';
const VW = 1600;
const VH = 900;
mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function friendbot(pub) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${pub}`);
    if (r.ok || r.status === 400) return;
    await sleep(2000);
  }
  throw new Error('Friendbot failed');
}
const api = async (p) => (await fetch(URL + p)).json();

// ------------------------------------------------------------------ overlay (recording only)

const OVERLAY = () => {
  const css = `
  #demo-cursor{position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#1f4d3d;border:2.5px solid #fbf9f3;box-shadow:0 2px 8px rgb(23 50 42/.35);z-index:2147483647;pointer-events:none;transition:transform .12s ease}
  #demo-cursor.down{transform:scale(.72)}
  .demo-ripple{position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:2px solid #1f4d3d;z-index:2147483646;pointer-events:none;animation:demo-rip .6s ease-out forwards}
  @keyframes demo-rip{from{opacity:.8;transform:scale(.3)}to{opacity:0;transform:scale(1.4)}}
  #demo-cap{position:fixed;left:32px;bottom:32px;max-width:600px;background:#fbf9f3;border:1px solid #e3ddcd;border-left:3px solid #1f4d3d;border-radius:10px;padding:18px 22px 18px 20px;box-shadow:0 24px 48px -24px rgb(23 50 42/.4);z-index:2147483645;pointer-events:none;opacity:0;transform:translateY(8px);transition:opacity .45s ease,transform .45s ease;font-family:var(--font-ui),system-ui,sans-serif;color:#1c2f28}
  #demo-cap.on{opacity:1;transform:none}
  #demo-cap .k{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#7d5418;font-weight:500;margin-bottom:6px}
  #demo-cap .t{font-family:var(--font-heading),Georgia,serif;font-size:26px;line-height:1.1;color:#17322a;font-weight:500}
  #demo-cap .b{margin-top:6px;font-size:15px;line-height:1.5;color:#46564e}
  #demo-cap .fast{display:none;margin-top:10px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#1f4d3d;font-weight:600}
  #demo-cap.isfast .fast{display:block}
  #demo-card{position:fixed;inset:0;z-index:2147483640;background:#f4f1e8;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;opacity:0;transition:opacity .7s ease;pointer-events:none;color:#17322a}
  #demo-card.on{opacity:1}
  #demo-card .w{font-family:var(--font-heading),Georgia,serif;letter-spacing:.22em;font-size:72px;color:#1f4d3d;font-weight:500}
  #demo-card .s{font-family:var(--font-script),cursive;font-size:64px;color:#1f4d3d;margin-top:-6px}
  #demo-card .l{font-family:var(--font-heading),Georgia,serif;font-size:34px;margin-top:22px;max-width:980px;line-height:1.2}
  #demo-card .m{font-family:var(--font-ui),system-ui,sans-serif;font-size:17px;color:#46564e;margin-top:20px;line-height:1.7}
  #demo-card .rule{width:64px;height:1px;background:#1f4d3d;opacity:.5;margin:26px auto 0}`;
  const boot = () => {
    if (document.getElementById('demo-cursor')) return;
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    const c = document.createElement('div');
    c.id = 'demo-cursor';
    document.body.appendChild(c);
    const cap = document.createElement('div');
    cap.id = 'demo-cap';
    cap.innerHTML = '<div class="k"></div><div class="t"></div><div class="b"></div><div class="fast">⏩ Waiting for testnet confirmation · sped up 4×</div>';
    document.body.appendChild(cap);
    const card = document.createElement('div');
    card.id = 'demo-card';
    document.body.appendChild(card);
    const pos = window.__demoPos;
    if (pos) Object.assign(c.style, { left: pos.x + 'px', top: pos.y + 'px' });
    addEventListener('mousemove', (e) => {
      c.style.left = e.clientX + 'px';
      c.style.top = e.clientY + 'px';
    }, true);
    addEventListener('mousedown', (e) => {
      c.classList.add('down');
      const r = document.createElement('div');
      r.className = 'demo-ripple';
      r.style.left = e.clientX + 'px';
      r.style.top = e.clientY + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 700);
    }, true);
    addEventListener('mouseup', () => c.classList.remove('down'), true);
  };
  if (document.body) boot();
  else addEventListener('DOMContentLoaded', boot);
  window.__demoBoot = boot;
};

// ------------------------------------------------------------------ recorder

const owner = Keypair.random();
const signed = [];
const fastSegs = [];
let t0 = 0;
const now = () => (Date.now() - t0) / 1000;
const evidence = { account: owner.publicKey() };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, recordVideo: { dir: OUT, size: { width: VW, height: VH } } });
await ctx.exposeFunction('__exodusTestSign', (xdr, passphrase) => {
  const tx = TransactionBuilder.fromXDR(xdr, passphrase || PASS);
  tx.sign(owner);
  signed.push(Buffer.from(tx.hash()).toString('hex'));
  return tx.toXDR();
});
await ctx.addInitScript(({ pub, pass }) => {
  try {
    localStorage.setItem('exodus.tour.v1', 'done');
    localStorage.setItem('exodus.wallet', '1');
    localStorage.setItem('@StellarWalletsKit/activeAddress', pub);
    localStorage.setItem('@StellarWalletsKit/selectedModuleId', 'varial');
  } catch {}
  window.freighter = true;
  window.addEventListener('message', async (ev) => {
    const d = ev.data;
    if (ev.source !== window || !d || d.source !== 'FREIGHTER_EXTERNAL_MSG_REQUEST') return;
    let res = {};
    const net = { network: 'TESTNET', networkName: 'Test Net', networkUrl: 'https://horizon-testnet.stellar.org', networkPassphrase: pass, sorobanRpcUrl: 'https://soroban-testnet.stellar.org' };
    switch (d.type) {
      case 'REQUEST_CONNECTION_STATUS': res = { isConnected: true }; break;
      case 'REQUEST_ALLOWED_STATUS': res = { isAllowed: true }; break;
      case 'REQUEST_ACCESS':
      case 'REQUEST_PUBLIC_KEY': res = { publicKey: pub }; break;
      case 'REQUEST_NETWORK':
      case 'REQUEST_NETWORK_DETAILS': res = { networkDetails: net }; break;
      case 'SUBMIT_TRANSACTION':
        res = { signedTransaction: await window.__exodusTestSign(d.transactionXdr, d.networkPassphrase || pass), signerAddress: pub };
        break;
      default: res = { apiError: { code: -1, message: `test wallet: ${d.type} unsupported` } };
    }
    window.postMessage({ source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE', messagedId: d.messageId, ...res }, window.location.origin);
  });
}, { pub: owner.publicKey(), pass: PASS });
await ctx.addInitScript(OVERLAY);

await friendbot(owner.publicKey());
const page = await ctx.newPage();
page.on('dialog', (d) => void d.accept());
t0 = Date.now();
let mouse = { x: VW / 2, y: VH / 2 };

const ensureOverlay = () => page.evaluate(() => window.__demoBoot?.()).catch(() => {});
async function go(path) {
  await page.goto(URL + path, { waitUntil: 'networkidle' });
  await ensureOverlay();
  await page.evaluate((p) => { window.__demoPos = p; const c = document.getElementById('demo-cursor'); if (c) { c.style.left = p.x + 'px'; c.style.top = p.y + 'px'; } }, mouse);
}
async function caption(kicker, title, body = '', { fast = false } = {}) {
  await ensureOverlay();
  await page.evaluate(({ kicker, title, body, fast }) => {
    const c = document.getElementById('demo-cap');
    if (!c) return;
    c.classList.remove('on');
    setTimeout(() => {
      c.querySelector('.k').textContent = kicker;
      c.querySelector('.t').textContent = title;
      c.querySelector('.b').textContent = body;
      c.classList.toggle('isfast', fast);
      c.classList.add('on');
    }, 260);
  }, { kicker, title, body, fast });
  await sleep(500);
}
const hideCaption = () => page.evaluate(() => document.getElementById('demo-cap')?.classList.remove('on')).catch(() => {});
const fastLabel = (on) => page.evaluate((on) => document.getElementById('demo-cap')?.classList.toggle('isfast', on), on).catch(() => {});
let cutStart = 0;
async function card(html, ms, { keep = false } = {}) {
  await ensureOverlay();
  await page.evaluate((h) => { const c = document.getElementById('demo-card'); c.innerHTML = h; c.classList.add('on'); }, html);
  if (!cutStart) { await sleep(800); cutStart = now(); ms -= 800; }
  await sleep(ms);
  if (keep) return;
  await page.evaluate(() => document.getElementById('demo-card').classList.remove('on'));
  await sleep(800);
}
async function moveTo(x, y, steps = 28) {
  await page.mouse.move(x, y, { steps });
  mouse = { x, y };
  await page.evaluate((p) => { window.__demoPos = p; }, mouse).catch(() => {});
}
async function point(locator, pause = 350) {
  await locator.scrollIntoViewIfNeeded();
  await sleep(250);
  const b = await locator.boundingBox();
  if (!b) throw new Error('no box for pointer target');
  await moveTo(b.x + Math.min(b.width / 2, 120), b.y + b.height / 2);
  await sleep(pause);
}
async function click(locator, pause = 450) {
  await point(locator, pause);
  await locator.click();
}
async function typeInto(locator, text) {
  await click(locator, 250);
  await locator.fill('');
  await locator.pressSequentially(text, { delay: 45 });
}
async function scrollBy(dy, ms = 1400) {
  await page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'smooth' }), dy);
  await sleep(ms);
}
async function scrollToEl(locator, offset = 110) {
  const y = await locator.evaluate((el, off) => el.getBoundingClientRect().top + window.scrollY - off, offset);
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), y);
  await sleep(1300);
}
/** Wait for a tx to confirm; the wait is sped up in the final cut and labelled on screen. */
async function waitTx(scope, label, timeout = 180_000) {
  const status = scope.getByTestId('tx-status').last();
  await status.waitFor({ timeout: 30_000 });
  const start = now();
  await fastLabel(true);
  const tEnd = Date.now() + timeout;
  let text = '';
  while (Date.now() < tEnd) {
    text = (await status.innerText().catch(() => '')).replace(/\s+/g, ' ');
    if (/Confirmed on Stellar testnet/.test(text)) break;
    if (text && !/Awaiting signature/.test(text)) throw new Error(`${label}: ${text.slice(0, 300)}`);
    await sleep(700);
  }
  if (!/Confirmed on Stellar testnet/.test(text)) throw new Error(`${label}: timed out`);
  const end = now();
  if (end - start > 2.5) fastSegs.push([start + 0.8, end - 0.3]);
  await fastLabel(false);
  await sleep(1600);
  return text;
}
async function waitQuiet(fn, label) {
  const start = now();
  await fastLabel(true);
  await fn();
  const end = now();
  if (end - start > 2.5) fastSegs.push([start + 0.8, end - 0.3]);
  await fastLabel(false);
  log('   waited', label, (end - start).toFixed(1), 's');
}

try {
  // ---------------------------------------------------------------- 0. open
  await go('/');
  await card(`<div class="w">EXODUS</div><div class="s">Money moves</div><div class="l">A treasury strategy arena on Stellar.<br/>People predict. Agents propose. A contract you control decides.</div><div class="rule"></div><div class="m">Live recording of the public demo · Stellar testnet and Base Sepolia · no real funds</div>`, 5200);
  await caption('The idea', 'Forecasts become treasury strategy', 'Crowd forecasts feed deterministic agents. An on-chain Guardian enforces the owner’s rules, and approved USDC moves cross-chain with Circle CCTP.');
  await moveTo(560, 420);
  await sleep(4200);
  await scrollBy(780, 2200);
  await caption('The loop', 'Six stops, from a forecast to verified money', 'Forecast · Strategise · Guard · Approve · Execute · Verify. Every stop shows its on-chain evidence.');
  await sleep(4200);

  // ---------------------------------------------------------------- 1. arena
  await go('/arena');
  await caption('Step 1 · Arena', 'Markets that are always open', 'Recurring YES/NO rounds on ETH, BTC and XLM. Anyone can open the next round; the contract reads the opening price from the Reflector oracle itself.');
  await sleep(3800);
  await scrollToEl(page.getByTestId('featured-mission'), 140);
  await sleep(3200);
  const reg = page.getByRole('button', { name: /Register \(1,000 pts\)/ });
  await scrollToEl(reg, 260);
  await caption('Step 1 · Arena', 'Join with a testnet wallet', 'Registering gives 1,000 virtual points. They are not money and cannot be redeemed.');
  await click(reg);
  await waitTx(page, 'register');

  // A template with no live round: open it from the browser (permissionless; the contract fixes the price).
  const openBtn = page.getByRole('button', { name: 'Open next round' }).first();
  if (await openBtn.count()) {
    await scrollToEl(openBtn, 320);
    await caption('Step 1 · Arena', 'Anyone can open the next round', 'No admin needed. The contract reads a fresh Reflector price and stores it as the round’s opening reference; nobody can choose the threshold.');
    await sleep(1800);
    await click(openBtn);
    await waitTx(page, 'open_round');
    evidence.openedRound = true;
    await sleep(1500);
  }

  const ms = await api('/api/markets');
  const tnow = Date.now() / 1000;
  const live = ms.filter((m) => m.phase === 'Live' && m.close - tnow > 420);
  const pick = live.find((m) => m.template?.id === 1) ?? live.find((m) => m.template?.id === 2) ?? live[0];
  if (!pick) throw new Error('no live market with enough time left');
  evidence.market = pick.id;
  await go(`/arena/${pick.id}`);
  await caption(`Market #${pick.id}`, 'One question, one immutable reference', 'The opening reference was read on-chain when the round opened. At close, the contract settles from the oracle price recorded for that time; stale or disagreeing data cannot settle it.');
  await sleep(3000);
  await scrollToEl(page.getByTestId('opening-reference'), 140);
  await sleep(4200);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await sleep(1200);
  await click(page.getByRole('button', { name: /^YES/ }));
  await typeInto(page.getByLabel(/Points to commit/), '100');
  await caption(`Market #${pick.id}`, 'Forecast YES with 100 points', 'Signed in the wallet and recorded by the arena contract.');
  await click(page.getByRole('button', { name: 'Sign forecast' }));
  await waitTx(page, 'predict');
  await point(page.getByTestId('tx-status').last(), 2600);

  // ---------------------------------------------------------------- 2. own treasury
  await go('/treasury');
  await caption('Step 2 · Your treasury', 'Deploy a treasury you own', 'One signature deploys your own copy of the treasury contract. Your wallet is the owner; the spending rules live in the contract, not in this website.');
  await sleep(2400);
  const create = page.locator('form', { has: page.getByRole('button', { name: 'Deploy treasury' }) });
  await scrollToEl(create, 160);
  await typeInto(create.getByLabel('Treasury name'), 'Demo Treasury');
  await click(create.getByRole('button', { name: 'Deploy treasury' }));
  await waitTx(create, 'deploy treasury', 240_000);
  await sleep(1200);
  await go('/treasury');
  evidence.treasury = await page.evaluate(() => localStorage.getItem('exodus.treasury'));
  await caption('Step 2 · Your treasury', 'The policy is enforced on-chain', 'Per-transaction cap, daily limit, an approval threshold, allowed recipients and chains. A UI bug or a rogue agent cannot get around them.');
  await sleep(4600);

  const cfg = await api('/api/config');
  const rinput = page.getByRole('textbox', { name: /Add recipient/ });
  const rform = page.locator('form').filter({ has: rinput });
  await scrollToEl(rform, 220);
  await caption('Step 2 · Your treasury', 'Allow a destination on Base Sepolia', 'Money can only go to recipients the owner has allowed, on chains the owner has allowed.');
  await typeInto(rinput, cfg.baseRecipient);
  await click(rform.getByRole('button', { name: 'Allow', exact: true }));
  await waitTx(rform, 'set_recipient');

  // ---------------------------------------------------------------- 3. agent
  const act = page.getByTestId('agent-activation');
  await scrollToEl(act, 100);
  await caption('Step 3 · Agents', 'Activate an agent', 'A testnet key is created in this browser. The owner authorises it on-chain. It can only propose: it cannot approve, withdraw or change the rules.');
  await sleep(2600);
  await click(act.getByRole('button', { name: 'Create agent key' }));
  await act.getByText(/account ↗/).waitFor({ timeout: 30_000 });
  await waitQuiet(() => sleep(6000), 'friendbot');
  await click(act.getByRole('button', { name: 'Authorise agent' }));
  await waitTx(act, 'set_agent');
  await waitQuiet(async () => {
    await sleep(3000);
    await page.reload({ waitUntil: 'networkidle' });
    await ensureOverlay();
    await page.getByTestId('agent-activation').getByText('Authorised on-chain').waitFor({ timeout: 60_000 });
  }, 'authorised');
  await scrollToEl(act, 100);
  await caption('Step 3 · Agents', 'The agent reads the signals', 'Scout gathers oracle prices and the Arena crowd; the Strategist turns them into a move; the Guardian rules are dry-run first. Deterministic code, not an LLM.');
  await act.getByLabel('Persona').selectOption('aggressive');
  await act.getByLabel('Mission tag').selectOption('15');
  await click(act.getByRole('button', { name: 'Run the agent' }));
  await act.getByTestId('agent-plan').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  await act.getByTestId('agent-plan').waitFor({ timeout: 90_000 });
  await scrollToEl(act.getByTestId('agent-plan'), 120);
  await sleep(5200);
  const submit = act.getByRole('button', { name: 'Submit proposal' });
  if (await submit.count()) {
    await caption('Step 4 · Guardian', 'The agent proposes. The contract decides.', 'This aggressive plan is above the treasury’s per-transaction cap. The agent key signs the proposal; the treasury contract checks it on-chain.');
    await click(submit);
    await waitTx(act, 'propose (agent key)');
    const result = await act.getByText(/Proposal #\d+:/).innerText();
    evidence.proposal = Number(/#(\d+)/.exec(result)[1]);
    await point(act.getByText(/Proposal #\d+:/), 3200);
    await go(`/proposals/${evidence.proposal}?treasury=${evidence.treasury}`);
    await caption('Step 4 · Guardian', 'Rejected on-chain', 'The Guardian refused it (CapPerTx). Rejected stays rejected: no owner click and no server can execute it. Its published reasoning hashes to the reason_hash stored on-chain.');
    await sleep(5200);
    await scrollBy(560, 1600);
    await sleep(4200);
  } else {
    evidence.proposal = null;
    await caption('Step 4 · Guardian', 'The agent chose to hold', 'Its dry-run found no move worth proposing, so nothing was signed.');
    await sleep(4000);
  }

  // ---------------------------------------------------------------- 4. cross-chain evidence (demo treasury)
  const demoTreasury = cfg.treasuries?.[0]?.id;
  await page.evaluate((id) => localStorage.setItem('exodus.treasury', id), demoTreasury);
  await go('/crosschain');
  await page.getByText(/Completed · verified/).first().waitFor({ timeout: 30_000 }).catch(() => {});
  await caption('Step 5 · Execute & verify', 'Real CCTP transfers, independently verified', 'From the project’s demo treasury (2026-12-18): the treasury contract burned testnet USDC on Stellar through Circle CCTP, and the mint on Base Sepolia was checked before it was marked Completed.');
  await sleep(4200);
  const done = page.getByText(/Completed · verified/).first();
  if (await done.count()) await scrollToEl(done, 260);
  else await scrollBy(520, 1600);
  await sleep(6200);

  await go('/activity');
  await page.waitForFunction(() => !document.querySelector('.skeleton'), null, { timeout: 30_000 }).catch(() => {});
  await caption('Audit', 'Every step leaves evidence', 'Contract events, oracle readings and agent explanations, each linked to a testnet explorer.');
  await sleep(5200);

  // ---------------------------------------------------------------- close
  await hideCaption();
  await card(`<div class="w">EXODUS</div><div class="l">People predict. Agents strategise.<br/>Humans govern. Contracts enforce.</div><div class="rule"></div><div class="m">exodus-treasury-arena.vercel.app<br/>github.com/John-Capzz/exodus-treasury-arena<br/>Stellar testnet and Base Sepolia only · Arena points are virtual and non-redeemable</div>`, 6500, { keep: true });
} finally {
  const video = page.video();
  evidence.seconds = now();
  await ctx.close();
  await browser.close();
  const raw = video ? await video.path() : null;
  evidence.signed = signed;
  evidence.fastSegments = fastSegs;
  evidence.raw = raw;
  writeFileSync(join(OUT, 'demo-evidence.json'), JSON.stringify(evidence, null, 2));
  log('raw video', raw);
  log('evidence', JSON.stringify(evidence));
}

// ------------------------------------------------------------------ cut: speed up confirmation waits, encode MP4
const raw = evidence.raw;
const dur = evidence.seconds + 2;
const segs = [];
let cur = cutStart;
for (const [a, b] of fastSegs.sort((x, y) => x[0] - y[0])) {
  if (b - a < 1 || a < cur) continue;
  segs.push([cur, a, 1]);
  segs.push([a, b, SPEED]);
  cur = b;
}
segs.push([cur, dur, 1]);
const parts = segs.map(([a, b, s], i) => `[0:v]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=(PTS-STARTPTS)/${s}[v${i}]`);
const filter = `${parts.join(';')};${segs.map((_, i) => `[v${i}]`).join('')}concat=n=${segs.length}:v=1:a=0,scale=1920:1080:flags=lanczos,format=yuv420p[out]`;
const mp4 = join(OUT, 'exodus-demo.mp4');
execFileSync(FFMPEG, ['-y', '-i', raw, '-filter_complex', filter, '-map', '[out]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-r', '30', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
log('wrote', mp4);
