// Decisions Slice 2 (UNVERIFIED — see unverified/decisions-slice2/README.md).
// Work Item model (UI layer only; no contract/core entity change) and an
// independent deterministic verifier. The producing agent does not grade
// itself: every check below is mechanical and reproducible from the item.

import type { BlastRadius } from './decisions';

export type WorkItemStatus = 'running' | 'awaiting-decision' | 'done' | 'blocked';

export interface WorkEvidence {
  id: string;
  label: string;
  /** Where the evidence can be inspected (path, hash, record id…). */
  ref: string;
}

export interface WorkClaim {
  text: string;
  evidenceIds: string[];
}

export interface WorkItem {
  id: string;
  /** Outcome wanted, in plain words. */
  outcome: string;
  workflow: 'code-delivery' | 'memory' | 'other';
  blast: BlastRadius;
  /** Permissions granted, plain words. */
  permissions: string[];
  budget: { limit: number; spent: number; unit: string };
  status: WorkItemStatus;
  claims: WorkClaim[];
  evidence: WorkEvidence[];
  /** Code-delivery checks (optional per workflow). */
  artifact?: { name: string; declaredHash: string; actualHash: string };
  tests?: { passed: number; total: number; label: string };
  scope?: { declaredFiles: string[]; changedFiles: string[] };
  /** Memory check: provenance/source must be present. */
  provenance?: string;
}

export interface VerifierCheck {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface VerifierVerdict {
  status: 'pass' | 'amber';
  checks: VerifierCheck[];
  /** Plain-words summary for Simple view. */
  plain: string;
}

export function verifyWorkItem(item: WorkItem): VerifierVerdict {
  const checks: VerifierCheck[] = [];
  const evidenceIds = new Set(item.evidence.map((e) => e.id));

  checks.push({
    id: 'outcome',
    label: 'Outcome stated',
    pass: item.outcome.trim().length > 0,
    detail: item.outcome || 'No outcome recorded.',
  });

  const unbacked = item.claims.filter(
    (c) => c.evidenceIds.length === 0 || c.evidenceIds.some((id) => !evidenceIds.has(id)),
  );
  checks.push({
    id: 'claims-evidence',
    label: 'Every claim has evidence',
    pass: unbacked.length === 0,
    detail:
      unbacked.length === 0
        ? `${item.claims.length} claim(s), all linked to evidence.`
        : `Unbacked claim: "${unbacked[0].text}"`,
  });

  if (item.artifact) {
    const match = item.artifact.declaredHash === item.artifact.actualHash;
    checks.push({
      id: 'artifact-hash',
      label: 'Artifact hash matches',
      pass: match,
      detail: match
        ? `${item.artifact.name} hash ${item.artifact.actualHash} matches declared.`
        : `${item.artifact.name}: declared ${item.artifact.declaredHash}, actual ${item.artifact.actualHash}.`,
    });
  }

  if (item.tests) {
    const pass = item.tests.total > 0 && item.tests.passed === item.tests.total;
    checks.push({
      id: 'tests',
      label: 'Test evidence passing',
      pass,
      detail: `${item.tests.label}: ${item.tests.passed}/${item.tests.total}.`,
    });
  }

  if (item.scope) {
    const declared = new Set(item.scope.declaredFiles);
    const outside = item.scope.changedFiles.filter((f) => !declared.has(f));
    checks.push({
      id: 'scope',
      label: 'Changes inside declared scope',
      pass: outside.length === 0,
      detail:
        outside.length === 0
          ? `${item.scope.changedFiles.length} changed file(s), all in scope.`
          : `Out-of-scope change: ${outside[0]}`,
    });
  }

  checks.push({
    id: 'budget',
    label: 'Inside budget',
    pass: item.budget.spent <= item.budget.limit,
    detail: `Spent ${item.budget.spent} of ${item.budget.limit} ${item.budget.unit}.`,
  });

  if (item.workflow === 'memory') {
    const present = Boolean(item.provenance && item.provenance.trim());
    checks.push({
      id: 'provenance',
      label: 'Source recorded',
      pass: present,
      detail: present ? `Provenance: ${item.provenance}` : 'No provenance/source recorded.',
    });
  }

  const failed = checks.filter((c) => !c.pass);
  return {
    status: failed.length === 0 ? 'pass' : 'amber',
    checks,
    plain:
      failed.length === 0
        ? `Checked: all ${checks.length} checks passed.`
        : `Checked: ${failed.length} thing${failed.length === 1 ? '' : 's'} did not pass — ${failed
            .map((c) => c.label.toLowerCase())
            .join(', ')}.`,
  };
}
