/**
 * EXODUS end-to-end browser journeys on Stellar TESTNET with FRESH accounts.
 *
 * A test wallet stands in for the Freighter/Varial extension: the page talks to it over the same
 * window.postMessage protocol (@stellar/freighter-api 6), and every signature is made in THIS Node
 * process with a throwaway Friendbot-funded keypair. No secret is ever placed in the page, and no
 * project key (deployer, owner, agent) is used. Every action is a real testnet transaction.
 *
 *   EXODUS_URL=http://127.0.0.1:3200 node e2e/journeys.mjs
 * Env: JOURNEY_OUT (screenshots + JSON report dir), JOURNEYS (comma list to run a subset).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';

const URL = ((process.env.EXODUS_URL ?? process.env.ORBIT_URL) ?? 'http://127.0.0.1:3200').replace(/\/$/, '');
const OUT = process.env.JOURNEY_OUT ?? 'e2e/journeys-out';
const ONLY = (process.env.JOURNEYS ?? '').split(',').filter(Boolean);
const PASS = 'Test SDF Network ; September 2015';
mkdirSync(OUT, { recursive: true });

const results = [];
const evidence = {};
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function friendbot(pub) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${pub}`);
    if (r.ok || r.status === 400) return;
    await new Promise((s) => setTimeout(s, 2000));
  }
  throw new Error('Friendbot failed');
}

async function api(path, init) {
  const r = await fetch(URL + path, init);
  const t = await r.text();
  try { return JSON.parse(t); } catch { return t; }
}

/** A browser context whose "wallet" signs with `kp` (held in Node only). */
async function walletContext(browser, kp, viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const signed = [];
  await ctx.exposeFunction('__exodusTestSign', (xdr, passphrase) => {
    const tx = TransactionBuilder.fromXDR(xdr, passphrase || PASS);
    tx.sign(kp);
    signed.push(Buffer.from(tx.hash()).toString('hex'));
    return tx.toXDR();
  });
  await ctx.addInitScript(({ pub, pass }) => {
    try {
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
  }, { pub: kp.publicKey(), pass: PASS });
  return { ctx, signed };
}

/** Wait for the tx-status line inside `scope` to confirm (or throw with the shown error). */
async function waitTx(scope, label, timeout = 120_000) {
  const status = scope.getByTestId('tx-status').last();
  await status.waitFor({ timeout: 30_000 });
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const text = (await status.innerText().catch(() => '')).replace(/\s+/g, ' ');
    if (/Confirmed on Stellar testnet/.test(text)) return text;
    // The step list (Preparing … Confirmed) is hidden once a call fails or is declined.
    if (text && !/Awaiting signature/.test(text)) throw new Error(`${label}: ${text.slice(0, 300)}`);
    await new Promise((s) => setTimeout(s, 1000));
  }
  throw new Error(`${label}: timed out`);
}

async function journey(name, fn) {
  if (ONLY.length && !ONLY.includes(name.split(' ')[0])) return;
  const t0 = Date.now();
  try {
    const notes = (await fn()) ?? [];
    results.push({ name, ok: true, secs: Math.round((Date.now() - t0) / 1000), notes });
    log('PASS', name, notes.join(' | '));
  } catch (e) {
    results.push({ name, ok: false, secs: Math.round((Date.now() - t0) / 1000), error: String(e?.message ?? e).slice(0, 500) });
    log('FAIL', name, String(e?.message ?? e).slice(0, 500));
  }
}

const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  // ------------------------------------------------------------ visitor (no wallet)
  await journey('J1 visitor sees an active mission, live markets and oracle evidence', async () => {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    await page.goto(`${URL}/arena`, { waitUntil: 'networkidle' });
    await page.getByTestId('featured-mission').waitFor({ timeout: 30_000 });
    const live = await page.locator('article', { hasText: 'Live' }).count();
    expect(live >= 3, `expected ≥3 live cards, saw ${live}`);
    const ref = await page.getByText('(opening reference)').count();
    expect(ref >= 1, 'opening reference not shown on market cards');
    expect(!(await page.getByText('SIMULATED').count()), 'nothing on the Arena should be labelled SIMULATED');
    await page.screenshot({ path: join(OUT, 'j1-arena.png'), fullPage: true });
    const ms = await api('/api/markets');
    const liveIds = ms.filter((m) => m.phase === 'Live').map((m) => m.id);
    const sprint = ms.find((m) => m.phase === 'Live' && m.template?.id === 1) ?? ms.find((m) => m.phase === 'Live');
    evidence.sprint = sprint?.id;
    await page.goto(`${URL}/arena/${sprint.id}`, { waitUntil: 'networkidle' });
    await page.getByTestId('opening-reference').waitFor({ timeout: 30_000 });
    await page.screenshot({ path: join(OUT, 'j1-market.png'), fullPage: true });
    await page.close();
    return [`live markets ${liveIds.join(',')}`, `opening ref ${sprint.opening.reflectorPrice} @ ${new Date(sprint.opening.reflectorTs * 1000).toISOString()}`];
  });

  // ------------------------------------------------------------ player
  const player = Keypair.random();
  await journey('J2 new player registers and predicts YES with virtual points', async () => {
    await friendbot(player.publicKey());
    const { ctx, signed } = await walletContext(browser, player);
    const page = await ctx.newPage();
    await page.goto(`${URL}/arena`, { waitUntil: 'networkidle' });
    const reg = page.getByRole('button', { name: /Register \(1,000 pts\)/ });
    await reg.waitFor({ timeout: 30_000 });
    await reg.click();
    await waitTx(page, 'register');
    const id = evidence.sprint;
    await page.goto(`${URL}/arena/${id}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^YES/ }).click();
    await page.getByLabel(/Points to commit/).fill('100');
    await page.getByRole('button', { name: 'Sign forecast' }).click();
    await waitTx(page, 'predict');
    await page.getByText(/You forecast YES with 100 points/).waitFor({ timeout: 60_000 });
    await page.screenshot({ path: join(OUT, 'j2-predicted.png'), fullPage: false });
    const me = await api(`/api/me?address=${player.publicKey()}`);
    expect(me.points === 900, `expected 900 points left, got ${me.points}`);
    const m = await api(`/api/markets/${id}?player=${player.publicKey()}`);
    expect(m.market.myPrediction?.yes === true && m.market.myPrediction.points === 100, 'prediction not on-chain');
    evidence.playerTxs = signed;
    // J3: duplicate is impossible from the UI (form replaced) — the contract also refuses (AlreadyPredicted, contract test).
    expect(!(await page.getByRole('button', { name: 'Sign forecast' }).count()), 'forecast form still offered after predicting');
    await page.goto(`${URL}/arena`, { waitUntil: 'networkidle' });
    await page.getByTestId('my-forecasts').waitFor({ timeout: 30_000 });
    await page.screenshot({ path: join(OUT, 'j2-history.png'), fullPage: true });
    await ctx.close();
    return [`player ${player.publicKey()}`, `txs ${signed.join(',')}`, 'points 1000 → 900', 'duplicate form hidden'];
  });

  // ------------------------------------------------------------ owner + agent
  const owner = Keypair.random();
  // One browser for the owner across J4–J7: the selected treasury and the agent key live in this browser's storage.
  let ownerWallet = null;
  const ownerPage = async () => {
    if (!ownerWallet) ownerWallet = await walletContext(browser, owner);
    return ownerWallet.ctx.newPage();
  };
  await journey('J4 owner creates a treasury, allows a Base recipient and activates an agent', async () => {
    await friendbot(owner.publicKey());
    const page = await ownerPage();
    const signed = ownerWallet.signed;
    const cfg = await api('/api/config');
    await page.goto(`${URL}/treasury`, { waitUntil: 'networkidle' });
    const create = page.locator('form', { has: page.getByRole('button', { name: 'Deploy treasury' }) });
    await create.getByLabel('Treasury name').fill('Journey Treasury');
    await create.getByRole('button', { name: 'Deploy treasury' }).click();
    await waitTx(create, 'deploy treasury', 180_000);
    const createdText = await create.getByText(/Treasury created/).innerText();
    log('  ', createdText.replace(/\s+/g, ' '));
    await page.waitForTimeout(1500);
    await page.goto(`${URL}/treasury`, { waitUntil: 'networkidle' });
    // Allow EXODUS's public Base Sepolia operations address as the CCTP recipient (domain 6).
    const rinput = page.getByRole('textbox', { name: /Add recipient/ });
    const rform = page.locator('form').filter({ has: rinput });
    await rinput.fill(cfg.baseRecipient);
    await rform.getByRole('button', { name: 'Allow', exact: true }).click();
    await waitTx(rform, 'set_recipient');
    const act = page.getByTestId('agent-activation');
    await act.getByRole('button', { name: 'Create agent key' }).click();
    await act.getByText(/account ↗/).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(6000); // Friendbot
    await act.getByRole('button', { name: 'Authorise agent' }).click();
    await waitTx(act, 'set_agent');
    await page.waitForTimeout(4000);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('agent-activation').getByText('Authorised on-chain').waitFor({ timeout: 60_000 });
    evidence.ownerTxs = signed;
    evidence.treasury = (await page.evaluate(() => localStorage.getItem('exodus.treasury'))) ?? '';
    await page.getByTestId('agent-activation').scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(OUT, 'j4-agent-authorised.png'), fullPage: false });
    await page.close();
    return [`owner ${owner.publicKey()}`, `treasury ${evidence.treasury}`, `txs ${signed.join(',')}`];
  });

  const runAgent = async (page, persona, missionTag) => {
    const act = page.getByTestId('agent-activation');
    await act.getByLabel('Persona').selectOption(persona);
    await act.getByLabel('Mission tag').selectOption(String(missionTag));
    await act.getByRole('button', { name: 'Run the agent' }).click();
    await act.getByTestId('agent-plan').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    await act.getByTestId('agent-plan').waitFor({ timeout: 90_000 });
    return (await act.getByTestId('agent-plan').innerText()).replace(/\s+/g, ' ');
  };

  await journey('J5 agent proposes on the owner treasury; the Guardian rules on-chain', async () => {
    const page = await ownerPage();
    const signed = ownerWallet.signed;
    await page.goto(`${URL}/treasury`, { waitUntil: 'networkidle' });
    const plan = await runAgent(page, 'aggressive', 15);
    log('   plan:', plan.slice(0, 300));
    const act = page.getByTestId('agent-activation');
    const submit = act.getByRole('button', { name: 'Submit proposal' });
    if (!(await submit.count())) return [`agent decided HOLD (no proposal): ${plan.slice(0, 160)}`];
    await submit.click();
    await waitTx(act, 'propose (agent key)');
    const result = await act.getByText(/Proposal #\d+:/).innerText();
    await page.screenshot({ path: join(OUT, 'j5-proposal.png'), fullPage: false });
    const pid = Number(/#(\d+)/.exec(result)[1]);
    evidence.proposal = pid;
    const p = await api(`/api/proposals/${pid}?treasury=${evidence.treasury}`);
    const prop = p.proposal ?? p;
    await page.goto(`${URL}/proposals/${pid}?treasury=${evidence.treasury}`, { waitUntil: 'networkidle' });
    // What the owner sees: the explanation must hash to the on-chain reason_hash, either as published by the
    // server or as re-hashed in this browser from the copy it signed (hosted instances have per-instance storage).
    const chip = page.getByText(/Reason hash verified (on-chain|in this browser) ✓/);
    await chip.first().waitFor({ timeout: 30_000 }).catch(() => undefined);
    const chipText = (await chip.count()) ? await chip.first().innerText() : '';
    expect(prop.explanationVerified === true || /verified/.test(chipText), 'explanation hash not verified against on-chain reason_hash (server or browser)');
    const verifiedBy = prop.explanationVerified ? 'server' : 'browser';
    await page.screenshot({ path: join(OUT, 'j5-proposal-page.png'), fullPage: true });
    if (prop.status === 'Rejected') {
      expect(!(await page.getByRole('button', { name: /^Execute/ }).count()), 'Execute offered on a rejected proposal');
    }
    await page.close();
    return [`${result.replace(/\s+/g, ' ').slice(0, 120)}`, `status ${prop.status} (${prop.reject})`, `mission ${prop.missionId}`, `explanation verified (${verifiedBy})`, `owner signed ${signed.length} tx (agent key signed propose)`];
  });

  await journey('J6 pause is respected: proposals are rejected while paused', async () => {
    const page = await ownerPage();
    await page.goto(`${URL}/settings`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Emergency pause' }).first().click();
    await page.getByRole('button', { name: 'Sign pause' }).click();
    await waitTx(page, 'pause');
    await page.waitForTimeout(3000);
    await page.goto(`${URL}/treasury`, { waitUntil: 'networkidle' });
    const plan = await runAgent(page, 'aggressive', 15);
    expect(/paused/i.test(plan), 'plan does not show the paused treasury');
    const act = page.getByTestId('agent-activation');
    const submit = act.getByRole('button', { name: 'Submit proposal' });
    let outcome = 'HOLD';
    if (await submit.count()) {
      await submit.click();
      await waitTx(act, 'propose while paused');
      outcome = (await act.getByText(/Proposal #\d+:/).innerText()).replace(/\s+/g, ' ');
      expect(/Rejected/.test(outcome), `expected Guardian rejection while paused, got ${outcome}`);
    }
    // careful persona never submits while paused
    const careful = await runAgent(page, 'careful', 0);
    expect(/HOLD/.test(careful), 'careful agent should HOLD while paused');
    await page.screenshot({ path: join(OUT, 'j6-paused.png'), fullPage: false });
    await page.close();
    return [`aggressive: ${outcome.slice(0, 100)}`, 'careful: HOLD'];
  });

  await journey('J7 revoked agent cannot propose', async () => {
    const page = await ownerPage();
    await page.goto(`${URL}/treasury`, { waitUntil: 'networkidle' });
    const act = page.getByTestId('agent-activation');
    await act.getByRole('button', { name: 'Revoke' }).click();
    await waitTx(act, 'revoke');
    await page.waitForTimeout(3000);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('agent-activation').getByRole('button', { name: 'Authorise agent' }).waitFor({ timeout: 60_000 });
    await runAgent(page, 'aggressive', 15);
    const msg = await page.getByTestId('agent-activation').getByText(/Authorise the agent first|Nothing to submit/).count();
    expect(msg > 0, 'submit should be unavailable for a revoked agent');
    await page.close();
    return ['revoked: Submit unavailable (contract would also refuse: NotAgent)'];
  });

  await journey('J8 mobile arena renders without horizontal overflow', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${URL}/arena`, { waitUntil: 'networkidle' });
    await page.getByTestId('featured-mission').waitFor({ timeout: 30_000 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.screenshot({ path: join(OUT, 'j8-mobile.png'), fullPage: true });
    await page.close();
    expect(over <= 1, `horizontal overflow ${over}px`);
    return ['no overflow at 390px'];
  });
} finally {
  await browser.close();
}

writeFileSync(join(OUT, 'journeys.json'), JSON.stringify({ url: URL, at: new Date().toISOString(), results, evidence }, null, 2));
const failed = results.filter((r) => !r.ok);
log(`${results.length - failed.length}/${results.length} journeys passed`);
process.exit(failed.length ? 1 : 0);
