'use client';

/*
 * Activate an agent on YOUR treasury, entirely from the browser:
 *   1. create a separate testnet agent key (stored only in this browser, funded by Friendbot);
 *   2. as owner, authorise it on-chain with set_agent (your wallet signs);
 *   3. Scout + Strategist + Guardian dry-run run keyless on the server (/api/agent/plan);
 *   4. the agent key signs `propose`; the Guardian re-checks every rule on-chain;
 *   5. you approve / execute with your own wallet on the proposal page.
 * The agent key can only propose. It cannot approve, execute on its own above the threshold, change the
 * policy, withdraw or unpause. A forecast never moves money by itself. No developer key is involved.
 */
import Link from 'next/link';
import { useId, useState, useSyncExternalStore } from 'react';
import { contract, Keypair } from '@stellar/stellar-sdk';
import type { StrategyExplanation, TreasuryView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { recipientFromView, treasury as tc } from '@/lib/contracts';
import { actionErrorMessage, apiPost, syncAndRefresh } from '@/lib/api';
import { fmtUsdc, links, shortAddr } from '@/lib/format';
import { toast } from '@/lib/toast';
import { useTxRunner } from '@/lib/tx';
import { useWallet } from '@/lib/wallet';
import { canonicalJson } from './treasury-forms';
import { saveLocalExplanation } from '@/lib/local-explanations';
import { TxStatusLine } from './proposals';
import { Button, Callout, Chip, cx, ExtLink } from './ui';

type PlanRecipient = { kind: 'stellar'; address: string } | { kind: 'remote'; domain: number; address: string; bytes32: string };
type AgentPlan = {
  agent: string;
  persona: 'careful' | 'aggressive';
  agentActive: boolean;
  paused: boolean;
  strategy: 'HOLD' | 'REBALANCE_OUT' | 'LOCAL_PAY';
  score: number;
  summary: string;
  explanation: StrategyExplanation;
  reasonHash: string;
  input?: { source_domain: number; dest_domain: number; asset: string; amount: string; recipient: PlanRecipient; max_fee: string; mission_id: number; signal_ref: number; reason_hash: string };
  guardian?: { reject: string; text: string };
  needsOwnerApproval?: boolean;
  duplicateOf?: number;
  holdReason?: string;
};

// ---------------------------------------------------------------- browser-held agent key

const keyName = (treasury: string) => `exodus.agentKey.${treasury}`;
const keyListeners = new Set<() => void>();
function subscribeKeys(cb: () => void) {
  keyListeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    keyListeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}
function readKey(treasury: string): string | null {
  try {
    return localStorage.getItem(keyName(treasury));
  } catch {
    return null;
  }
}
function writeKey(treasury: string, secret: string | null) {
  try {
    if (secret) localStorage.setItem(keyName(treasury), secret);
    else localStorage.removeItem(keyName(treasury));
  } catch {}
  keyListeners.forEach((l) => l());
}

function useAgentKey(treasury: string): Keypair | null {
  const secret = useSyncExternalStore(subscribeKeys, () => readKey(treasury), () => null);
  if (!secret) return null;
  try {
    return Keypair.fromSecret(secret);
  } catch {
    return null;
  }
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => Uint8Array.from((h.replace(/^0x/, '').match(/../g) ?? []).map((x) => parseInt(x, 16)));

const MISSION_TAGS = [
  { id: 0, label: 'Auto (by strategy)' },
  { id: 14, label: 'Cross-chain Strategy Challenge (#14)' },
  { id: 15, label: 'Treasury Risk Challenge (#15)' },
];

export function AgentActivation({ t }: { t: TreasuryView }) {
  const { config } = useExodus();
  const { address } = useWallet();
  const agentKp = useAgentKey(t.id);
  const ownerTx = useTxRunner();
  const proposeTx = useTxRunner();
  const u = useId();
  const [funding, setFunding] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [persona, setPersona] = useState<'careful' | 'aggressive'>('careful');
  const [asset, setAsset] = useState<'ETH' | 'BTC' | 'XLM'>('ETH');
  const [missionTag, setMissionTag] = useState(0);
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [result, setResult] = useState<{ id: number; status: number; reject: number } | null>(null);

  const isOwner = !!address && address === t.owner;
  const agentPub = agentKp?.publicKey() ?? null;
  const authorised = !!agentPub && t.agents.some((a) => a.address === agentPub && a.active);

  const createKey = async () => {
    const kp = Keypair.random();
    writeKey(t.id, kp.secret());
    setPlan(null);
    setResult(null);
    await fund(kp.publicKey());
  };
  const fund = async (pub: string) => {
    setFunding('busy');
    try {
      const r = await fetch(links.friendbot(pub));
      // Friendbot answers 400 when the account already exists; that is fine.
      setFunding(r.ok || r.status === 400 ? 'done' : 'error');
    } catch {
      setFunding('error');
    }
  };
  const forget = () => {
    if (!window.confirm('Forget this agent key in this browser? If it is still authorised, revoke it first (owner) so nobody can use it.')) return;
    writeKey(t.id, null);
    setPlan(null);
    setResult(null);
  };

  const authorise = (active: boolean) =>
    agentPub &&
    void ownerTx
      .run(`${active ? 'Authorise' : 'Revoke'} agent ${shortAddr(agentPub)}`, (ctx, p) => tc.setAgent(ctx, t.id, agentPub, active, p))
      .then((r) => r && syncAndRefresh());

  const runPlan = async () => {
    if (!agentPub) return;
    setPlanning(true);
    setPlanErr(null);
    setResult(null);
    setPlan(null); // never show a stale plan next to a new run
    try {
      const p = await apiPost<AgentPlan>('/api/agent/plan', { treasury: t.id, agent: agentPub, persona, asset, missionId: missionTag || undefined });
      // Never sign a hash we cannot reproduce: re-hash the explanation in the browser.
      const digest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(p.explanation)))));
      if (digest !== p.reasonHash || (p.input && p.input.reason_hash !== digest)) throw new Error('The explanation hash did not match; nothing will be signed.');
      setPlan(p);
    } catch (e) {
      setPlanErr(actionErrorMessage(e));
    } finally {
      setPlanning(false);
    }
  };

  const submit = async () => {
    if (!plan?.input || !agentKp || !config) return;
    const i = plan.input;
    const recipient = i.recipient.kind === 'stellar' ? recipientFromView({ kind: 'stellar', address: i.recipient.address }) : recipientFromView({ kind: 'remote', domain: i.recipient.domain, bytes32: i.recipient.bytes32 });
    const signer = contract.basicNodeSigner(agentKp, config.passphrase);
    const res = await proposeTx.run(`Agent proposes ${fmtUsdc(i.amount, 7)} USDC`, (ctx, p) =>
      // Signed by the AGENT key (not your wallet): the contract checks it is an authorised agent of this treasury.
      tc.propose({ ...ctx, publicKey: agentKp.publicKey(), signTransaction: signer.signTransaction }, t.id, {
        source_domain: i.source_domain, dest_domain: i.dest_domain, asset: i.asset, amount: BigInt(i.amount), recipient,
        max_fee: BigInt(i.max_fee), mission_id: BigInt(i.mission_id), signal_ref: BigInt(i.signal_ref), reason_hash: fromHex(i.reason_hash),
      }, p),
    );
    if (!res?.result) return;
    const r = { id: Number(res.result.id), status: Number(res.result.status), reject: Number(res.result.reject) };
    setResult(r);
    saveLocalExplanation(i.reason_hash, plan.explanation);
    await apiPost('/api/explanations', { treasury: t.id, id: r.id, explanation: plan.explanation }).catch(() => undefined);
    await syncAndRefresh();
    toast({ tone: r.status === 0 ? 'danger' : 'neutral', title: `Proposal #${r.id} ${r.status === 0 ? 'rejected by the Guardian' : 'submitted'}`, body: r.status === 0 ? 'The on-chain policy refused it. Rejected stays rejected.' : 'Approve or execute it with your wallet on the proposal page.', href: { url: `/proposals/${r.id}?treasury=${t.id}`, label: 'Open proposal' } });
  };

  const stepCls = (done: boolean) => cx('grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold', done ? 'bg-mint text-[#f4f1e8]' : 'bg-sunken text-fg-muted');

  return (
    <div className="space-y-5" data-testid="agent-activation">
      <p className="text-sm leading-relaxed text-fg-muted">
        Give your treasury its own agent. It reads the oracles and the Arena crowd, proposes a strategy with a verifiable explanation, and the on-chain Guardian checks it. Money only
        moves after <strong className="text-navy">you</strong> approve and execute with your wallet. No EXODUS key is involved.
      </p>

      {/* 1. key */}
      <section className="flex gap-3">
        <span className={stepCls(!!agentPub)}>1</span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold text-navy">Agent key (separate from your wallet)</p>
          {agentPub ? (
            <>
              <p className="text-sm text-fg-muted">
                <span className="mono text-navy">{shortAddr(agentPub)}</span> · <ExtLink href={links.stellarAccount(agentPub)}>account ↗</ExtLink>
                {funding === 'busy' && ' · funding with Friendbot…'}
                {funding === 'error' && (
                  <>
                    {' '}
                    · Friendbot failed. <button className="underline" onClick={() => void fund(agentPub)}>Retry</button>
                  </>
                )}
              </p>
              <p className="text-xs text-fg-faint">
                Testnet key kept only in this browser (localStorage). It pays its own fees and can only <em>propose</em>. Never use it as your owner identity.{' '}
                <button className="underline" onClick={forget}>
                  Forget key
                </button>
              </p>
            </>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => void createKey()} disabled={funding === 'busy'}>
              Create agent key
            </Button>
          )}
        </div>
      </section>

      {/* 2. authorise */}
      <section className="flex gap-3">
        <span className={stepCls(authorised)}>2</span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold text-navy">Authorise it on your treasury (owner signs set_agent)</p>
          {!agentPub ? (
            <p className="text-sm text-fg-faint">Create the agent key first.</p>
          ) : authorised ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-ok">
              <Chip tone="ok">Authorised on-chain</Chip>
              {isOwner && (
                <Button size="sm" variant="ghost" onClick={() => authorise(false)} disabled={ownerTx.busy}>
                  Revoke
                </Button>
              )}
            </p>
          ) : isOwner ? (
            <Button size="sm" variant="gold" onClick={() => authorise(true)} disabled={ownerTx.busy || !!ownerTx.blocker} title={ownerTx.blocker ?? undefined}>
              Authorise agent
            </Button>
          ) : (
            <p className="text-sm text-warn">Connect the owner wallet ({shortAddr(t.owner)}). Only the owner can authorise agents.</p>
          )}
          <TxStatusLine tx={ownerTx} />
        </div>
      </section>

      {/* 3. plan */}
      <section className="flex gap-3">
        <span className={stepCls(!!plan)}>3</span>
        <div className="min-w-0 flex-1 space-y-3">
          <p className="font-semibold text-navy">Scout → Strategist → Guardian dry-run</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-semibold text-fg-muted" htmlFor={u + 'p'}>
              Persona
              <select id={u + 'p'} className="field mt-1" value={persona} onChange={(e) => setPersona(e.target.value as 'careful' | 'aggressive')}>
                <option value="careful">Careful (acts only on fresh, agreeing data)</option>
                <option value="aggressive">Aggressive (sizes for upside; Guardian may stop it)</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-fg-muted" htmlFor={u + 'a'}>
              Signal asset
              <select id={u + 'a'} className="field mt-1" value={asset} onChange={(e) => setAsset(e.target.value as 'ETH' | 'BTC' | 'XLM')}>
                <option value="ETH">ETH (Reflector + RedStone)</option>
                <option value="BTC">BTC (Reflector + RedStone)</option>
                <option value="XLM">XLM (Reflector only)</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-fg-muted" htmlFor={u + 'm'}>
              Mission tag
              <select id={u + 'm'} className="field mt-1" value={missionTag} onChange={(e) => setMissionTag(Number(e.target.value))}>
                {MISSION_TAGS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Button size="sm" variant="secondary" loading={planning} disabled={!agentPub || planning} onClick={() => void runPlan()}>
            {planning ? 'Reading oracles and the Arena…' : 'Run the agent'}
          </Button>
          {planErr && (
            <Callout tone="danger" role="alert">
              {planErr}
            </Callout>
          )}
          {plan && <PlanCard plan={plan} />}
        </div>
      </section>

      {/* 4. propose */}
      <section className="flex gap-3">
        <span className={stepCls(!!result)}>4</span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold text-navy">Agent submits the proposal (signed by the agent key)</p>
          {!plan ? (
            <p className="text-sm text-fg-faint">Run the agent first.</p>
          ) : !plan.input ? (
            <p className="text-sm text-fg-muted">Nothing to submit: the agent decided to HOLD.</p>
          ) : !authorised ? (
            <p className="text-sm text-warn">Authorise the agent first (step 2). Otherwise the contract refuses the proposal (NotAgent).</p>
          ) : (
            <Button variant="gold" onClick={() => void submit()} disabled={proposeTx.busy || !!proposeTx.blocker} title={proposeTx.blocker ?? undefined}>
              Submit proposal
            </Button>
          )}
          <TxStatusLine tx={proposeTx} />
          {result && (
            <Callout tone={result.status === 0 ? 'danger' : 'ok'} role="status" title={`Proposal #${result.id}: ${['Rejected by the Guardian', 'Awaiting your approval', 'Approved (within your auto-approve limit)', 'Executed', 'Cancelled', 'Expired'][result.status] ?? result.status}`}>
              {result.status === 0
                ? 'The on-chain policy refused it. Rejected stays rejected; it can never be executed.'
                : 'Nothing has moved yet. Open the proposal to approve (if needed) and execute with your wallet. A CCTP transfer counts as complete only after the Base Sepolia mint is verified.'}{' '}
              <Link className="link" href={`/proposals/${result.id}?treasury=${t.id}`}>
                Open proposal #{result.id} →
              </Link>
            </Callout>
          )}
        </div>
      </section>
    </div>
  );
}

function PlanCard({ plan }: { plan: AgentPlan }) {
  const i = plan.input;
  return (
    <div className="space-y-3 rounded-lg bg-sunken/70 p-4 text-sm" data-testid="agent-plan">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone={plan.strategy === 'HOLD' ? 'neutral' : 'gold'}>{plan.strategy}</Chip>
        <span className="num text-xs text-fg-faint">signal score {plan.score.toFixed(2)}</span>
        {plan.guardian && <Chip tone={plan.guardian.reject === 'None' ? 'ok' : 'danger'}>Guardian dry-run: {plan.guardian.reject === 'None' ? 'passes' : plan.guardian.reject}</Chip>}
        {plan.paused && <Chip tone="danger">Treasury paused</Chip>}
      </div>
      <p className="font-semibold text-navy">{plan.summary}</p>
      <ul className="space-y-1">
        {plan.explanation.factors.map((f) => (
          <li key={f.name} className="flex flex-wrap justify-between gap-2 text-xs">
            <span className="text-fg-muted">{f.name}</span>
            <span className="num text-navy">
              {f.value} · <span className="text-fg-faint">{f.effect}</span>
            </span>
          </li>
        ))}
      </ul>
      {plan.explanation.risks.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-warn">
          {plan.explanation.risks.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {i && (
        <p className="text-xs text-fg-muted">
          Proposal: <span className="num font-semibold text-navy">{fmtUsdc(i.amount, 7)} USDC</span> →{' '}
          {i.recipient.kind === 'remote' ? `Base Sepolia ${shortAddr(i.recipient.address)} via Circle CCTP` : `Stellar ${shortAddr(i.recipient.address)}`}
          {i.mission_id ? ` · mission #${i.mission_id}` : ''}
          {i.signal_ref ? ` · signal: market #${i.signal_ref}` : ''}
          {plan.needsOwnerApproval ? ' · above your approval threshold: needs your approval' : ''}
        </p>
      )}
      {plan.guardian && plan.guardian.reject !== 'None' && <p className="text-xs text-danger">{plan.guardian.text}</p>}
      <p className="mono text-[0.6875rem] break-all text-fg-faint">reason_hash {plan.reasonHash}</p>
    </div>
  );
}
