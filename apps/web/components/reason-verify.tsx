'use client';

import { useEffect, useState } from 'react';
import type { ProposalView } from '@orbit/core/view-types';
import { Button, Callout, CopyButton, Modal, Spinner } from './ui';

/** Same canonicalisation as packages/core (sorted keys, JSON.stringify). */
export function canonicalJson(v: unknown): string {
  const sort = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, sort((x as Record<string, unknown>)[k])])) : x;
  return JSON.stringify(sort(v));
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Lets anyone re-check, in their own browser, that the published explanation hashes to the
 * reason_hash stored in the on-chain proposal.
 */
export function ReasonHashVerifier({ p }: { p: Pick<ProposalView, 'id' | 'reasonHash' | 'explanation' | 'txs'> }) {
  const [open, setOpen] = useState(false);
  const [hash, setHash] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const json = p.explanation ? canonicalJson(p.explanation) : null;

  useEffect(() => {
    if (!open || !json) return;
    let cancelled = false;
    sha256Hex(json).then(
      (h) => !cancelled && setHash(h),
      (e: unknown) => !cancelled && setErr(e instanceof Error ? e.message : 'WebCrypto unavailable in this browser.'),
    );
    return () => {
      cancelled = true;
    };
  }, [open, json]);

  if (!json) return null;
  const match = hash !== null && hash === p.reasonHash.toLowerCase();
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} data-testid="verify-hash">
        Verify in your browser
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Verify proposal #${p.id}’s reason`}
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Done
          </Button>
        }
      >
        <p>The agent published this explanation. Its SHA-256 (canonical JSON, sorted keys) must equal the reason_hash written into the proposal on-chain.</p>
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow">Canonical JSON</p>
            <CopyButton value={json} />
          </div>
          <pre className="inset num max-h-48 overflow-auto p-3 text-xs break-all whitespace-pre-wrap text-fg-muted">{json}</pre>
          <dl className="space-y-1.5 text-xs">
            <div>
              <dt className="text-fg-faint">On-chain reason_hash</dt>
              <dd className="num break-all text-fg">{p.reasonHash}</dd>
            </div>
            <div>
              <dt className="text-fg-faint">SHA-256 computed here</dt>
              <dd className="num break-all text-fg">{hash ?? (err ? '—' : <Spinner className="size-3" />)}</dd>
            </div>
          </dl>
        </div>
        <div className="mt-3">
          {err ? (
            <Callout tone="warn" title="Could not compute">
              {err}
            </Callout>
          ) : hash === null ? null : match ? (
            <Callout tone="ok" title="Match" role="status">
              The explanation is exactly what the agent committed to on-chain.
            </Callout>
          ) : (
            <Callout tone="danger" title="Mismatch" role="alert">
              The published explanation does not hash to the on-chain value. Treat it as untrusted.
            </Callout>
          )}
        </div>
      </Modal>
    </>
  );
}
