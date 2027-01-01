// Decisions Slice 4 (UNVERIFIED — see unverified/decisions-slice4/README.md).
// Policies + audit sampling (UI layer only; no contract/core entity change,
// no real autonomous execution). Per-work-type modes, blast-radius routing
// that overrides policy, batch approval only for low risk, deterministic
// seeded audit sampling, aggregate health. Deterministic policy decides;
// no model judges.

import type { BlastRadius } from './decisions';

export type PolicyMode = 'autonomous' | 'supervised' | 'approval-required';

export type WorkType =
  | 'memory'
  | 'code-delivery'
  | 'cloud-packet'
  | 'provider-change'
  | 'mcp-tool';

export interface WorkTypePolicy {
  workType: WorkType;
  /** Plain-words label for Simple view. */
  label: string;
  mode: PolicyMode;
}

export const MODE_LABELS: Record<PolicyMode, string> = {
  autonomous: 'Handle on its own',
  supervised: 'Handle it, then show me',
  'approval-required': 'Ask me first',
};

export const MODE_DESCRIPTIONS: Record<PolicyMode, string> = {
  autonomous: 'Low-risk, checked work completes without interrupting you; it is sampled for audit.',
  supervised: 'Work completes, then appears in Decisions for a quick look.',
  'approval-required': 'Nothing happens until you decide on the card.',
};

// Conservative defaults: nothing high-impact defaults to autonomous.
export const DEFAULT_POLICIES: WorkTypePolicy[] = [
  { workType: 'memory', label: 'Remembering things', mode: 'supervised' },
  { workType: 'code-delivery', label: 'Code deliveries', mode: 'approval-required' },
  { workType: 'cloud-packet', label: 'Sending a packet to a cloud model', mode: 'approval-required' },
  { workType: 'provider-change', label: 'Provider or cost changes', mode: 'approval-required' },
  { workType: 'mcp-tool', label: 'Connected-app actions', mode: 'approval-required' },
];

export interface RouteDecision {
  route: PolicyMode;
  /** Plain-words reason, shown in Detailed/Ultra. */
  reason: string;
}

/**
 * Blast-radius routing overrides the per-type mode:
 * high always asks first; medium is at least supervised; autonomous only
 * for low blast radius with a passing verifier verdict; amber never
 * routes autonomous.
 */
export function routeWork(
  policy: WorkTypePolicy,
  blast: BlastRadius,
  verdict: 'pass' | 'amber' | 'none',
): RouteDecision {
  if (blast === 'high') {
    return {
      route: 'approval-required',
      reason: 'High blast radius always asks first, whatever the policy says.',
    };
  }
  if (verdict === 'amber') {
    return {
      route: 'approval-required',
      reason: 'The checker flagged this work, so a person decides.',
    };
  }
  if (blast === 'medium' && policy.mode === 'autonomous') {
    return {
      route: 'supervised',
      reason: 'Medium blast radius is at least supervised, even when the policy allows autonomous.',
    };
  }
  if (policy.mode === 'autonomous' && verdict !== 'pass') {
    return {
      route: 'supervised',
      reason: 'Autonomous needs a passing checker verdict; without one it is shown to you.',
    };
  }
  return {
    route: policy.mode,
    reason: `Policy for ${policy.label.toLowerCase()}: ${MODE_LABELS[policy.mode].toLowerCase()}.`,
  };
}

// --- Batch approval: low risk only ----------------------------------------

export interface BatchCandidate {
  id: string;
  blast: BlastRadius;
  verdict: 'pass' | 'amber' | 'none';
}

export interface BatchResult {
  /** Ids that may be batch-approved: low blast radius + passing verdict. */
  eligible: string[];
  /** Ids blocked from batch approval, each with its reason. */
  blocked: Array<{ id: string; reason: string }>;
}

export function batchApprove(candidates: BatchCandidate[]): BatchResult {
  const eligible: string[] = [];
  const blocked: BatchResult['blocked'] = [];
  for (const candidate of candidates) {
    if (candidate.blast === 'high') {
      blocked.push({ id: candidate.id, reason: 'High blast radius is never batch-approved.' });
    } else if (candidate.blast === 'medium') {
      blocked.push({ id: candidate.id, reason: 'Medium blast radius needs its own decision.' });
    } else if (candidate.verdict !== 'pass') {
      blocked.push({ id: candidate.id, reason: 'Only checked-and-passing work can be batch-approved.' });
    } else {
      eligible.push(candidate.id);
    }
  }
  return { eligible, blocked };
}

// --- Deterministic seeded audit sampling -----------------------------------

function seedHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 PRNG: small, deterministic, reproducible across runs. */
function mulberry32(state: number): () => number {
  let a = state;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Reproducible audit sample: same seed + same pool = same sample, so an
 * auditor can re-derive exactly what was sampled. Rate is clamped to
 * [0, 1]; a positive rate samples at least one item from a non-empty pool.
 */
export function auditSample(ids: string[], rate: number, seed: string): string[] {
  if (ids.length === 0 || rate <= 0) return [];
  if (rate >= 1) return [...ids];
  const count = Math.max(1, Math.ceil(ids.length * rate));
  const random = mulberry32(seedHash(seed));
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

// --- Aggregate health -------------------------------------------------------

export interface HealthRecord {
  verdict: 'pass' | 'amber';
  mode: PolicyMode;
  /** Seconds the person spent on the card. */
  decisionSeconds: number;
}

export interface AggregateHealth {
  total: number;
  byVerdict: Record<'pass' | 'amber', number>;
  byMode: Record<PolicyMode, number>;
  averageDecisionSeconds: number;
  medianDecisionSeconds: number;
}

export function aggregateHealth(records: HealthRecord[]): AggregateHealth {
  const byVerdict: AggregateHealth['byVerdict'] = { pass: 0, amber: 0 };
  const byMode: AggregateHealth['byMode'] = {
    autonomous: 0,
    supervised: 0,
    'approval-required': 0,
  };
  const seconds: number[] = [];
  for (const record of records) {
    byVerdict[record.verdict] += 1;
    byMode[record.mode] += 1;
    seconds.push(record.decisionSeconds);
  }
  seconds.sort((a, b) => a - b);
  const total = records.length;
  const average = total === 0 ? 0 : seconds.reduce((sum, s) => sum + s, 0) / total;
  const median =
    total === 0 ? 0 : total % 2 === 1 ? seconds[(total - 1) / 2] : (seconds[total / 2 - 1] + seconds[total / 2]) / 2;
  return {
    total,
    byVerdict,
    byMode,
    averageDecisionSeconds: Math.round(average * 10) / 10,
    medianDecisionSeconds: median,
  };
}

// --- Synthetic demo fixtures (labelled Demo/synthetic in the UI) -----------

export const DEMO_AUDIT_POOL: string[] = Array.from(
  { length: 20 },
  (_, i) => `completed-demo-${String(i + 1).padStart(2, '0')}`,
);

export const DEMO_AUDIT_SEED = 'anansi-demo-2027-01-01';
export const DEMO_AUDIT_RATE = 0.25;

export const DEMO_HEALTH_RECORDS: HealthRecord[] = [
  { verdict: 'pass', mode: 'autonomous', decisionSeconds: 0 },
  { verdict: 'pass', mode: 'autonomous', decisionSeconds: 0 },
  { verdict: 'pass', mode: 'supervised', decisionSeconds: 12 },
  { verdict: 'pass', mode: 'supervised', decisionSeconds: 20 },
  { verdict: 'pass', mode: 'approval-required', decisionSeconds: 45 },
  { verdict: 'amber', mode: 'approval-required', decisionSeconds: 90 },
  { verdict: 'pass', mode: 'approval-required', decisionSeconds: 30 },
  { verdict: 'amber', mode: 'supervised', decisionSeconds: 60 },
];
