'use client';
/**
 * Browser copy of proposal explanations.
 *
 * On the hosted demo the server's read model lives in per-instance temporary storage, so an
 * explanation published after a wallet-signed proposal may not be visible on a later request.
 * The browser that created the proposal therefore keeps its own copy, keyed by the content hash.
 * It is only ever shown as verified after this browser recomputes sha256(canonical JSON) and finds it
 * equal to the proposal's on-chain reason_hash, which comes from chain state through the API.
 */
import { useEffect, useState } from 'react';
import type { ProposalView, StrategyExplanation } from '@exodus-arena/core/view-types';
import { canonicalJson } from '@/components/treasury-forms';
import { apiPost } from '@/lib/api';

const PREFIX = 'exodus.explanation.';

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Keep a copy of an explanation this browser just committed to on-chain. */
export function saveLocalExplanation(reasonHash: string, explanation: unknown): void {
  try {
    localStorage.setItem(PREFIX + reasonHash.toLowerCase(), canonicalJson(explanation));
  } catch {
    /* storage full or disabled: the server copy is still attempted */
  }
}

export type ProposalWithSource = ProposalView & { explanationSource?: 'server' | 'browser' };

/**
 * Returns the proposal, filling in a missing explanation from this browser's copy only when its hash
 * matches the on-chain reason_hash. Also re-publishes it (best effort) so the server can serve it too.
 */
export function useLocalExplanation(p: ProposalView | undefined, treasury: string | null | undefined): ProposalWithSource | undefined {
  const [local, setLocal] = useState<{ hash: string; explanation: StrategyExplanation } | null>(null);
  const hash = p?.reasonHash?.toLowerCase();
  const need = !!p && !p.explanation && !!hash;
  const id = p?.id;

  useEffect(() => {
    if (!need || !hash) return;
    let cancelled = false;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(PREFIX + hash);
    } catch {
      raw = null;
    }
    if (!raw) return;
    void sha256Hex(raw).then((h) => {
      if (cancelled || h !== hash) return;
      const explanation = JSON.parse(raw!) as StrategyExplanation;
      setLocal({ hash, explanation });
      if (treasury && id !== undefined) void apiPost('/api/explanations', { treasury, id, explanation }).catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [need, hash, treasury, id]);

  if (!p) return undefined;
  if (p.explanation) return { ...p, explanationSource: 'server' };
  if (local && local.hash === hash) return { ...p, explanation: local.explanation, explanationVerified: true, explanationSource: 'browser' };
  return p;
}
