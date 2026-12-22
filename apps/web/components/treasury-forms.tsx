'use client';

import { saveLocalExplanation } from '@/lib/local-explanations';
import { useId, useState, type ReactNode } from 'react';
import type { PolicyView, RecipientView, TreasuryView } from '@exodus-arena/core/view-types';
import { useExodus } from '@/lib/config';
import { deployTreasury, depositUsdc, isStellarAddress, parseRecipient, recipientFromView, treasury as tc, type PolicyArg } from '@/lib/contracts';
import { domainName, fmtUsdc, links, parseUsdc, shortAddr, stroopsToInput } from '@/lib/format';
import { apiPost } from '@/lib/api';
import { toast } from '@/lib/toast';
import { useTxRunner } from '@/lib/tx';
import { useWallet } from '@/lib/wallet';
import { OwnerGate, TxStatusLine } from './proposals';
import { Icon, RolePlanet } from './glyphs';
import { Addr, Button, Chip, cx, ExtLink } from './ui';

function Field({ label, children, hint, id }: { label: string; children: ReactNode; hint?: string; id: string }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-fg-faint">{hint}</p>}
    </div>
  );
}

function Err({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="flex items-start gap-1.5 rounded-xl bg-danger-dim/70 px-3 py-2 text-sm text-danger" data-testid="form-error">
      <Icon name="cross" size={15} strokeWidth={2.25} className="mt-0.5" />
      <span>{msg}</span>
    </p>
  );
}

function OwnerNote({ isOwner, blocker }: { isOwner: boolean; blocker: string | null }) {
  return <OwnerGate isOwner={isOwner} blocker={blocker} action="sign this change" />;
}

// ---------------------------------------------------------------- policy

type PolicyDraft = { maxPerTx: string; dailyLimit: string; threshold: string; domains: number[]; minInterval: string; maxFee: string; ttl: string };

export function draftFromPolicy(p?: PolicyView): PolicyDraft {
  if (!p) return { maxPerTx: '10', dailyLimit: '50', threshold: '2', domains: [27, 6], minInterval: '0', maxFee: '0', ttl: '86400' };
  return {
    maxPerTx: stroopsToInput(p.maxPerTx),
    dailyLimit: stroopsToInput(p.dailyLimit),
    threshold: stroopsToInput(p.approvalThreshold),
    domains: p.allowedDomains,
    minInterval: String(p.minIntervalSecs),
    maxFee: stroopsToInput(p.maxFee),
    ttl: String(p.proposalTtlSecs),
  };
}

/** Client-side validation mirrors the contract (which validates again). */
export function policyFromDraft(d: PolicyDraft, assets: string[]): PolicyArg {
  const max = parseUsdc(d.maxPerTx);
  const daily = parseUsdc(d.dailyLimit);
  const thr = parseUsdc(d.threshold);
  const fee = parseUsdc(d.maxFee);
  if (max <= BigInt(0)) throw new Error('Max per transaction must be above zero.');
  if (daily < max) throw new Error('Daily limit must be at least the max per transaction.');
  if (thr > max) throw new Error('Approval threshold cannot exceed the max per transaction.');
  if (!/^\d+$/.test(d.minInterval.trim())) throw new Error('Minimum interval must be whole seconds.');
  if (!/^\d+$/.test(d.ttl.trim()) || BigInt(d.ttl.trim()) <= BigInt(0)) throw new Error('Proposal TTL must be whole seconds above zero.');
  if (d.domains.length === 0) throw new Error('Allow at least one destination chain.');
  if (assets.length === 0) throw new Error('No allowed asset (USDC) configured.');
  return {
    max_per_tx: max,
    daily_limit: daily,
    approval_threshold: thr,
    allowed_assets: assets,
    allowed_domains: d.domains,
    min_interval_secs: BigInt(d.minInterval.trim()),
    max_fee: fee,
    proposal_ttl_secs: BigInt(d.ttl.trim()),
  };
}

function PolicyFields({ d, set, disabled }: { d: PolicyDraft; set: (d: PolicyDraft) => void; disabled?: boolean }) {
  const u = useId();
  const num = (k: keyof PolicyDraft, label: string, hint?: string) => (
    <Field id={u + k} label={label} hint={hint}>
      <input id={u + k} className="field num" inputMode="decimal" disabled={disabled} value={d[k] as string} onChange={(e) => set({ ...d, [k]: e.target.value })} />
    </Field>
  );
  return (
    <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
      {num('maxPerTx', 'Max per transaction (USDC)')}
      {num('dailyLimit', 'Daily limit (USDC)', 'Resets each UTC day')}
      {num('threshold', 'Owner approval above (USDC)', 'Amounts above this wait for your approval')}
      {num('maxFee', 'Max CCTP fee (USDC)', '0 = Standard transfers only')}
      {num('minInterval', 'Min seconds between executions')}
      {num('ttl', 'Proposal TTL (seconds)')}
      <fieldset className="sm:col-span-2">
        <legend className="label">Allowed destination chains</legend>
        <div className="flex flex-wrap gap-2 text-sm">
          {[27, 6].map((dom) => (
            <label
              key={dom}
              className={cx(
                'flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 font-semibold transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70',
                d.domains.includes(dom) ? (dom === 6 ? 'border-sky/40 bg-sky-soft text-sky-ink' : 'border-cobalt/30 bg-cobalt-soft text-cobalt') : 'border-edge bg-paper text-fg-muted',
              )}
            >
              <input
                type="checkbox"
                disabled={disabled}
                checked={d.domains.includes(dom)}
                onChange={(e) => set({ ...d, domains: e.target.checked ? [...d.domains, dom] : d.domains.filter((x) => x !== dom) })}
                className="size-4 accent-[#1f4d3d]"
              />
              {domainName(dom)} <span className="num text-xs font-medium opacity-70">domain {dom}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function PolicyForm({ t, isOwner }: { t: TreasuryView; isOwner: boolean }) {
  const [d, setD] = useState<PolicyDraft>(() => draftFromPolicy(t.policy));
  const [err, setErr] = useState<string | null>(null);
  const tx = useTxRunner();
  const submit = () => {
    setErr(null);
    let policy: PolicyArg;
    try {
      policy = policyFromDraft(d, t.policy.allowedAssets.length ? t.policy.allowedAssets : [t.usdc]);
    } catch (e) {
      return setErr((e as Error).message);
    }
    void tx.run('Update treasury policy', (ctx, p) => tc.setPolicy(ctx, t.id, policy, p));
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <PolicyFields d={d} set={setD} disabled={!isOwner} />
      <p className="text-xs text-fg-faint">
        Allowed asset: {t.policy.allowedAssets.map((a) => (a === t.usdc ? 'USDC' : shortAddr(a))).join(', ') || 'USDC'} (unchanged). The contract validates again and bumps the
        policy version.
      </p>
      <Err msg={err} />
      <OwnerNote isOwner={isOwner} blocker={tx.blocker} />
      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" variant="gold" disabled={!isOwner || tx.busy || !!tx.blocker}>
          Sign policy update
        </Button>
        <Button variant="ghost" onClick={() => setD(draftFromPolicy(t.policy))}>
          Reset to current
        </Button>
      </div>
      <TxStatusLine tx={tx} />
    </form>
  );
}

// ---------------------------------------------------------------- recipients

function RecipientToggle({ t, r, isOwner }: { t: TreasuryView; r: RecipientView; isOwner: boolean }) {
  const tx = useTxRunner();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant={r.allowed ? 'danger' : 'ok'}
        disabled={!isOwner || tx.busy || !!tx.blocker}
        onClick={() => void tx.run(`${r.allowed ? 'Remove' : 'Allow'} recipient ${shortAddr(r.address)}`, (ctx, p) => tc.setRecipient(ctx, t.id, recipientFromView(r), !r.allowed, p))}
      >
        {r.allowed ? 'Remove' : 'Allow'}
      </Button>
      <TxStatusLine tx={tx} />
    </div>
  );
}

export function RecipientsPanel({ t, isOwner, evmAddress }: { t: TreasuryView; isOwner: boolean; evmAddress?: string | null }) {
  const [input, setInput] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const tx = useTxRunner();
  const id = useId();
  const add = () => {
    setErr(null);
    try {
      const r = parseRecipient(input);
      if (r.tag === 'Remote' && !t.policy.allowedDomains.includes(6)) setErr('Note: Base Sepolia is not an allowed chain in the current policy, so proposals to it will still be rejected.');
      void tx.run(`Allow recipient ${shortAddr(input.trim())}`, (ctx, p) => tc.setRecipient(ctx, t.id, r, true, p));
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="space-y-4">
      {t.recipients.length === 0 ? (
        <p className="rounded-lg bg-sunken/70 px-4 py-4 text-sm text-fg-faint">No recipients on the allowlist. Proposals to any destination will be rejected by the Guardian.</p>
      ) : (
        <ul className="divide-y divide-line">
          {t.recipients.map((r) => (
            <li key={r.kind + r.address} className="flex items-start justify-between gap-3 py-3">
              <div className="flex min-w-0 gap-3">
                <span aria-hidden className={cx('mt-0.5 grid size-8 shrink-0 place-items-center rounded-full', r.kind === 'remote' ? 'bg-sky-soft text-sky-ink' : 'bg-cobalt-soft text-cobalt')}>
                  <Icon name={r.kind === 'remote' ? 'target' : 'vault'} size={16} />
                </span>
                <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <Addr value={r.address} n={6} href={r.kind === 'remote' ? links.baseAddress(r.address) : links.stellarAddress(r.address)} />
                  <Chip tone={r.kind === 'remote' ? 'base' : 'neutral'}>{r.kind === 'remote' ? r.chain : 'Stellar'}</Chip>
                  {r.allowed ? <Chip tone="ok">allowed</Chip> : <Chip tone="muted">removed</Chip>}
                </p>
                {r.label && <p className="mt-0.5 text-xs text-fg-faint">{r.label}</p>}
                </div>
              </div>
              <RecipientToggle t={t} r={r} isOwner={isOwner} />
            </li>
          ))}
        </ul>
      )}
      <form
        className="space-y-2.5 border-t border-line pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label htmlFor={id} className="label">
          Add recipient (Stellar G…/C… or Base Sepolia 0x…)
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id={id} className="field mono" value={input} onChange={(e) => setInput(e.target.value)} placeholder="G… / C… / 0x…" disabled={!isOwner} />
          <Button type="submit" variant="gold" disabled={!isOwner || tx.busy || !!tx.blocker || !input.trim()}>
            Allow
          </Button>
        </div>
        {evmAddress && isOwner && (
          <button type="button" className="link text-xs" onClick={() => setInput(evmAddress)}>
            Use connected EVM address {shortAddr(evmAddress)}
          </button>
        )}
        <p className="text-xs text-fg-faint">A 0x address is stored as CCTP domain 6 with the address left-padded to 32 bytes.</p>
        <Err msg={err} />
        <OwnerNote isOwner={isOwner} blocker={tx.blocker} />
        <TxStatusLine tx={tx} />
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- agents

function AgentToggle({ t, address, active, isOwner }: { t: TreasuryView; address: string; active: boolean; isOwner: boolean }) {
  const tx = useTxRunner();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant={active ? 'danger' : 'ok'}
        disabled={!isOwner || tx.busy || !!tx.blocker}
        onClick={() => void tx.run(`${active ? 'Deactivate' : 'Activate'} agent ${shortAddr(address)}`, (ctx, p) => tc.setAgent(ctx, t.id, address, !active, p))}
      >
        {active ? 'Deactivate' : 'Activate'}
      </Button>
      <TxStatusLine tx={tx} />
    </div>
  );
}

export function AgentsPanel({ t, isOwner }: { t: TreasuryView; isOwner: boolean }) {
  const { address } = useWallet();
  const [input, setInput] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const tx = useTxRunner();
  const id = useId();
  return (
    <div className="space-y-3">
      {t.agents.length === 0 ? (
        <p className="rounded-lg bg-sunken/70 px-4 py-4 text-sm text-fg-faint">No agents authorised. Nobody can propose.</p>
      ) : (
        <ul className="divide-y divide-line">
          {t.agents.map((a) => (
            <li key={a.address} className="flex items-center justify-between gap-3 py-3">
              <p className="flex min-w-0 flex-wrap items-center gap-2.5 text-sm">
                <RolePlanet id="strategist" size={30} />
                <Addr value={a.address} href={links.stellarAccount(a.address)} n={6} />
                {a.active ? <Chip tone="ok">active</Chip> : <Chip tone="muted">inactive</Chip>}
              </p>
              <AgentToggle t={t} address={a.address} active={a.active} isOwner={isOwner} />
            </li>
          ))}
        </ul>
      )}
      <form
        className="space-y-2.5 border-t border-line pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          setErr(null);
          if (!isStellarAddress(input)) return setErr('Enter a valid Stellar address (G… or C…).');
          void tx.run(`Authorise agent ${shortAddr(input.trim())}`, (ctx, p) => tc.setAgent(ctx, t.id, input.trim(), true, p));
        }}
      >
        <label htmlFor={id} className="label">
          Authorise an agent address
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id={id} className="field mono" value={input} onChange={(e) => setInput(e.target.value)} placeholder="G…" disabled={!isOwner} />
          <Button type="submit" variant="gold" disabled={!isOwner || tx.busy || !!tx.blocker || !input.trim()}>
            Authorise
          </Button>
        </div>
        {isOwner && address && !t.agents.some((a) => a.address === address) && (
          <button type="button" className="link text-xs" onClick={() => setInput(address)}>
            Use my wallet {shortAddr(address)} (to test proposals yourself)
          </button>
        )}
        <Err msg={err} />
        <OwnerNote isOwner={isOwner} blocker={tx.blocker} />
        <TxStatusLine tx={tx} />
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- funds

export function WithdrawForm({ t, isOwner }: { t: TreasuryView; isOwner: boolean }) {
  const { address } = useWallet();
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const tx = useTxRunner();
  const u = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        const dest = (to || address || '').trim();
        if (!isStellarAddress(dest)) return setErr('Enter a valid Stellar destination (G… or C…).');
        let amt: bigint;
        try {
          amt = parseUsdc(amount);
        } catch (er) {
          return setErr((er as Error).message);
        }
        if (amt <= BigInt(0)) return setErr('Amount must be above zero.');
        void tx.run(`Withdraw ${fmtUsdc(amt, 7)} USDC`, (ctx, p) => tc.withdraw(ctx, t.id, dest, amt, p));
      }}
    >
      <Field id={u + 'to'} label="Destination (defaults to your wallet)">
        <input id={u + 'to'} className="field mono" value={to} placeholder={address ?? 'G…'} onChange={(e) => setTo(e.target.value)} disabled={!isOwner} />
      </Field>
      <Field id={u + 'a'} label={`Amount (USDC) · balance ${fmtUsdc(t.balance, 7)}`}>
        <input id={u + 'a'} className="field num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!isOwner} />
      </Field>
      <p className="text-xs text-fg-faint">Withdrawal works even while paused, so the owner never loses control of funds.</p>
      <Err msg={err} />
      <OwnerNote isOwner={isOwner} blocker={tx.blocker} />
      <Button type="submit" variant="primary" disabled={!isOwner || tx.busy || !!tx.blocker}>
        Sign withdrawal
      </Button>
      <TxStatusLine tx={tx} />
    </form>
  );
}

export function DepositForm({ t }: { t: TreasuryView }) {
  const { address } = useWallet();
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const tx = useTxRunner();
  const u = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        let amt: bigint;
        try {
          amt = parseUsdc(amount);
        } catch (er) {
          return setErr((er as Error).message);
        }
        if (amt <= BigInt(0)) return setErr('Amount must be above zero.');
        void tx.run(`Deposit ${fmtUsdc(amt, 7)} USDC`, (ctx, p) => depositUsdc(ctx, t.id, amt, p));
      }}
    >
      <Field id={u} label="Amount (USDC)" hint="A SEP-41 transfer from your wallet to the treasury contract. Anyone may deposit.">
        <input id={u} className="field num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <p className="text-xs text-fg-faint">
        Need test USDC? Get it free from <ExtLink href="https://faucet.circle.com">faucet.circle.com</ExtLink> (Stellar testnet; requires a USDC trustline).
      </p>
      <Err msg={err} />
      {tx.blocker && <p className="text-xs text-warn">{tx.blocker}</p>}
      <Button type="submit" variant="primary" disabled={!address || tx.busy || !!tx.blocker}>
        Sign deposit
      </Button>
      <TxStatusLine tx={tx} />
    </form>
  );
}

// ---------------------------------------------------------------- manual proposal (tester acts as the agent)

/** Current unix time (called from event handlers only). */
function unixNow(): number {
  return Math.floor(Date.now() / 1000);
}

/** Same canonical form as the server (sorted keys), so the browser's sha256 equals the on-chain reason_hash. */
export function canonicalJson(v: unknown): string {
  const sort = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, sort((x as Record<string, unknown>)[k])])) : x;
  return JSON.stringify(sort(v));
}

/**
 * Lets a tester exercise the whole loop on a treasury they own: authorise their own wallet as an agent,
 * propose here, then approve / reject / execute as owner. The Guardian judges it exactly like Vega or Rigel.
 */
export function ManualProposalForm({ t }: { t: TreasuryView }) {
  const { address } = useWallet();
  const { config } = useExodus();
  const tx = useTxRunner();
  const u = useId();
  const allowed = t.recipients.filter((r) => r.allowed);
  const [pick, setPick] = useState(0);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const isAgent = !!address && t.agents.some((a) => a.address === address && a.active);

  const submit = async () => {
    setErr(null);
    const r = allowed[pick];
    if (!r) return setErr('The owner must allow at least one recipient first.');
    let amt: bigint;
    try {
      amt = parseUsdc(amount);
    } catch (er) {
      return setErr((er as Error).message);
    }
    if (amt <= BigInt(0)) return setErr('Amount must be above zero.');
    const why = reason.trim();
    if (why.length < 3 || why.length > 280) return setErr('Write a short reason (3–280 characters). Its hash is stored on-chain.');
    if (!config?.usdcSac || !address) return;
    const explanation = {
      agent: `Manual · ${shortAddr(address)}`, persona: 'manual', strategy: r.kind === 'remote' ? 'REBALANCE_OUT' : 'LOCAL_PAY', summary: why,
      factors: [], risks: [], signals: [], assumes: null, missionId: 0, marketId: 0, createdAt: unixNow(),
    };
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(explanation))));
    const res = await tx.run(`Propose ${fmtUsdc(amt, 7)} USDC`, (ctx, p) =>
      tc.propose(ctx, t.id, {
        source_domain: 27, dest_domain: r.kind === 'remote' ? r.domain : 27, asset: config.usdcSac, amount: amt, recipient: recipientFromView(r),
        max_fee: BigInt(0), mission_id: BigInt(0), signal_ref: BigInt(0), reason_hash: digest,
      }, p),
    );
    const id = res?.result ? Number(res.result.id) : null;
    if (id === null) return;
    // Publish the reasoning; the server stores it only if its hash matches the on-chain reason_hash.
    saveLocalExplanation(Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join(''), explanation);
    await apiPost('/api/explanations', { treasury: t.id, id, explanation }).catch(() => undefined);
    toast({ tone: 'neutral', title: `Proposal #${id} submitted`, body: 'The Guardian has already ruled on-chain. Open it to approve, reject or execute as owner.', href: { url: `/proposals/${id}`, label: 'Open proposal' } });
    setAmount('');
    setReason('');
  };

  return (
    <form
      className="space-y-3"
      data-testid="manual-proposal-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm text-fg-muted">
        Try the whole loop yourself: as owner, authorise your own wallet as an agent (Agents panel), then propose here. The Guardian checks it on-chain exactly like Vega’s or Rigel’s, and you
        approve, reject or execute it as owner. Labelled “manual”: no EXODUS agent produced it.
      </p>
      <Field id={u + 'r'} label="Recipient (allowed by the owner)">
        <select id={u + 'r'} className="field" value={pick} onChange={(e) => setPick(Number(e.target.value))} disabled={!isAgent || allowed.length === 0}>
          {allowed.length === 0 && <option>No allowed recipients yet</option>}
          {allowed.map((r, i) => (
            <option key={r.kind + r.address} value={i}>
              {r.kind === 'remote' ? `${r.chain} · ${shortAddr(r.address)} (CCTP)` : `Stellar · ${shortAddr(r.address)}`}
            </option>
          ))}
        </select>
      </Field>
      <Field id={u + 'a'} label={`Amount (USDC) · cap ${fmtUsdc(t.policy.maxPerTx, 7)} · you approve above ${fmtUsdc(t.policy.approvalThreshold, 7)}`}>
        <input id={u + 'a'} className="field num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!isAgent} />
      </Field>
      <Field id={u + 'w'} label="Reason (sha256 stored on-chain as reason_hash)">
        <input id={u + 'w'} className="field" maxLength={280} value={reason} onChange={(e) => setReason(e.target.value)} disabled={!isAgent} placeholder="e.g. Pay the Base operations wallet for hosting" />
      </Field>
      <Err msg={err} />
      {!isAgent && <p className="text-xs text-fg-faint">{address ? 'Your connected wallet is not an active agent of this treasury.' : 'Connect a wallet that is an active agent of this treasury.'}</p>}
      {isAgent && tx.blocker && <p className="text-xs text-warn">{tx.blocker}</p>}
      <Button type="submit" variant="gold" disabled={!isAgent || tx.busy || !!tx.blocker}>
        Sign proposal
      </Button>
      <TxStatusLine tx={tx} />
    </form>
  );
}

// ---------------------------------------------------------------- create / add

export function CreateTreasuryForm() {
  const { config, addCustomTreasury } = useExodus();
  const { address } = useWallet();
  const [name, setName] = useState('My EXODUS Treasury');
  const [d, setD] = useState<PolicyDraft>(() => draftFromPolicy());
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const tx = useTxRunner();
  const u = useId();
  const tmm = typeof config?.cctp?.tokenMessengerMinter === 'string' ? config.cctp.tokenMessengerMinter : null;

  const submit = async () => {
    setErr(null);
    if (!config) return setErr('Network configuration not loaded.');
    if (!tmm) return setErr('The API config does not include the CCTP TokenMessengerMinter address (cctp.tokenMessengerMinter).');
    if (!config.treasuryWasmHash) return setErr('The API config does not include the treasury wasm hash.');
    if (!name.trim()) return setErr('Give the treasury a name.');
    let policy: PolicyArg;
    try {
      policy = policyFromDraft(d, [config.usdcSac]);
    } catch (e) {
      return setErr((e as Error).message);
    }
    const res = await tx.run(`Create treasury “${name.trim()}”`, (ctx, p) => deployTreasury(ctx, { name: name.trim(), policy, cctpTmm: tmm }, p));
    if (res?.result && address) {
      setCreated(res.result);
      addCustomTreasury({ id: res.result, name: name.trim(), owner: address });
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Field id={u} label="Treasury name">
        <input id={u} className="field" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <PolicyFields d={d} set={setD} />
      <p className="text-xs text-fg-faint">
        Deploys a new <span className="mono">orbit_treasury</span> instance from the uploaded wasm{' '}
        {config?.treasuryWasmHash && <span className="mono">{shortAddr(config.treasuryWasmHash, 6)}</span>} with you as the owner. USDC is the only allowed asset. Add recipients and
        agents afterwards.
      </p>
      <Err msg={err} />
      {tx.blocker && <p className="text-xs text-warn">{tx.blocker}</p>}
      <Button type="submit" variant="gold" disabled={!address || tx.busy || !!tx.blocker}>
        Deploy treasury
      </Button>
      <TxStatusLine tx={tx} />
      {created && (
        <p role="status" className="text-xs text-ok">
          Treasury created: <ExtLink href={links.stellarContract(created)}>{shortAddr(created, 6)} ↗</ExtLink> — now selected. The deployment is stored in this browser.
        </p>
      )}
    </form>
  );
}

export function AddExistingTreasury() {
  const { addCustomTreasury } = useExodus();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const u = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setErr(null);
        if (!/^C[A-Z2-7]{55}$/.test(id.trim())) return setErr('Enter a contract id (C… 56 characters).');
        addCustomTreasury({ id: id.trim(), name: name.trim() || `Treasury ${shortAddr(id.trim())}`, owner: '' });
        setId('');
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="sm:col-span-2">
          <label htmlFor={u + 'i'} className="label">
            Treasury contract id
          </label>
          <input id={u + 'i'} className="field mono" value={id} onChange={(e) => setId(e.target.value)} placeholder="C…" />
        </div>
        <div>
          <label htmlFor={u + 'n'} className="label">
            Label (optional)
          </label>
          <input id={u + 'n'} className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex items-end">
          <Button type="submit" variant="ghost">
            Add & select
          </Button>
        </div>
      </div>
      <Err msg={err} />
    </form>
  );
}
