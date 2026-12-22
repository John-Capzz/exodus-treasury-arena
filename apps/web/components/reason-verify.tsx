'use client';

import { useEffect, useState, type ReactNode } from 'react';
import type { ProposalView } from '@exodus-arena/core/view-types';
import { Icon } from './glyphs';
import { Button, Callout, CopyButton, cx, Modal, Spinner } from './ui';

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

function HashBox({ label, value, tone }: { label: string; value: ReactNode; tone?: 'ok' | 'danger' }) {
  return (
    <div className={cx('rounded-lg border px-3.5 py-3', tone === 'ok' ? 'border-ok/25 bg-ok-dim/50' : tone === 'danger' ? 'border-danger/25 bg-danger-dim/50' : 'border-line bg-ivory')}>
      <dt className="text-xs font-semibold text-fg-faint">{label}</dt>
      <dd className="mono mt-1 text-xs leading-relaxed break-all text-navy">{value}</dd>
    </div>
  );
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
  const tone = hash === null ? undefined : match ? 'ok' : 'danger';
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} data-testid="verify-hash">
        <Icon name="audit" size={16} className="text-cobalt" />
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
        <p>
          The agent published this explanation. Its SHA-256 (canonical JSON, sorted keys) must equal the <span className="mono text-navy">reason_hash</span> written into the proposal
          on-chain. The hash below is computed by your browser, not by EXODUS’s server.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-fg-faint">Published explanation (canonical JSON)</p>
              <CopyButton value={json} />
            </div>
            <pre className="inset mono max-h-40 overflow-auto p-3 text-xs break-all whitespace-pre-wrap text-fg-muted">{json}</pre>
          </div>
          <dl className="grid gap-2">
            <HashBox label="On-chain reason_hash" value={p.reasonHash} tone={tone} />
            <HashBox label="SHA-256 computed in your browser" value={hash ?? (err ? '—' : <Spinner className="size-3" />)} tone={tone} />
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
