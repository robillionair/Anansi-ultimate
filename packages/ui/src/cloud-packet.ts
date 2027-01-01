// Decisions Slice 3 (UNVERIFIED — see unverified/decisions-slice3/README.md).
// Cloud task packet / local custody (UI layer only; no contract/core entity
// change, no network call, no credentials, no paid inference). Before
// anything leaves this computer the task is a scoped, inspectable packet;
// a deterministic local checker blocks secrets, personal data and policy
// violations. The cloud answer returns as a proposal only, verified locally
// with the Slice 2 verifier. No model judges at the border: policy decides.

import { verifyWorkItem, type VerifierCheck, type WorkItem } from './work-items';

export type PacketClassification = 'public' | 'standard' | 'private' | 'sealed';

export interface PacketItem {
  id: string;
  label: string;
  content: string;
  classification: PacketClassification;
  /** Only included items may leave; everything else is withheld. */
  included: boolean;
}

export interface CloudPacket {
  id: string;
  /** Destination provider (synthetic in this slice). */
  destination: string;
  purpose: string;
  /** ISO timestamp after which the packet must not be sent. */
  expiresAt: string;
  items: PacketItem[];
  /** True for demo fixtures; real dispatch is a later gated slice. */
  synthetic: boolean;
}

export type PacketFindingSeverity = 'blocked' | 'amber';

export interface PacketFinding {
  id: string;
  severity: PacketFindingSeverity;
  label: string;
  /** Masked detail — never contains the matched raw value. */
  detail: string;
  itemId?: string;
}

export interface PacketVerdict {
  status: 'clear' | 'amber' | 'blocked';
  /** Only a clear packet may be sent. Amber and blocked never send. */
  canSend: boolean;
  findings: PacketFinding[];
  /** Plain-words summary for Simple view. */
  plain: string;
}

export interface PacketPreview {
  destination: string;
  purpose: string;
  expiresAt: string;
  /** Included items, content redacted. */
  leaves: Array<{ id: string; label: string; redactedContent: string }>;
  /** Withheld items with the reason they stay. */
  stays: Array<{ id: string; label: string; reason: string }>;
}

interface PatternRule {
  id: string;
  label: string;
  severity: PacketFindingSeverity;
  pattern: RegExp;
}

// Deterministic pattern rules. Secrets are blocked (red); personal data is
// amber. Both mean: never send until removed. Patterns are a safety net
// alongside scope selection, classification policy and owner inspection.
const RULES: PatternRule[] = [
  { id: 'private-key', label: 'Private key block', severity: 'blocked', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: 'api-key-shape', label: 'API key', severity: 'blocked', pattern: /\b(?:sk|rk|pk)-[A-Za-z0-9_-]{12,}\b/ },
  { id: 'github-token', label: 'GitHub token', severity: 'blocked', pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { id: 'aws-key', label: 'AWS access key', severity: 'blocked', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'bearer-token', label: 'Bearer token', severity: 'blocked', pattern: /\bBearer\s+[A-Za-z0-9._-]{12,}/i },
  { id: 'secret-assignment', label: 'Secret assignment', severity: 'blocked', pattern: /\b(?:api[_-]?key|password|passwd|secret|token)\s*[:=]\s*\S+/i },
  { id: 'email', label: 'Email address', severity: 'amber', pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/ },
  { id: 'iban', label: 'IBAN', severity: 'amber', pattern: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}\b/ },
  { id: 'card-number', label: 'Card number', severity: 'amber', pattern: /\b(?:\d[ -]?){15}\d\b/ },
  { id: 'phone', label: 'Phone number', severity: 'amber', pattern: /\+\d[\d ]{7,}\d/ },
  { id: 'national-id', label: 'National ID shape', severity: 'amber', pattern: /\b\d{3}-\d{2}-\d{4}\b/ },
];

export function redactText(text: string): string {
  let out = text;
  for (const rule of RULES) {
    out = out.replace(new RegExp(rule.pattern.source, 'gi'), `[redacted: ${rule.label.toLowerCase()}]`);
  }
  return out;
}

export function inspectPacket(packet: CloudPacket, now: Date = new Date()): PacketVerdict {
  const findings: PacketFinding[] = [];
  const included = packet.items.filter((item) => item.included);

  if (!packet.destination.trim()) {
    findings.push({ id: 'no-destination', severity: 'blocked', label: 'No destination', detail: 'Packet has no destination provider.' });
  }
  if (!packet.purpose.trim()) {
    findings.push({ id: 'no-purpose', severity: 'blocked', label: 'No purpose', detail: 'Packet does not say why it would leave.' });
  }
  const expiry = Date.parse(packet.expiresAt);
  if (Number.isNaN(expiry)) {
    findings.push({ id: 'no-expiry', severity: 'blocked', label: 'No expiry', detail: 'Packet expiry is missing or unreadable.' });
  } else if (expiry <= now.getTime()) {
    findings.push({ id: 'expired', severity: 'blocked', label: 'Packet expired', detail: `Expired at ${packet.expiresAt}; rebuild it instead of sending.` });
  }
  if (included.length === 0) {
    findings.push({ id: 'empty', severity: 'blocked', label: 'Nothing included', detail: 'Packet includes no items; there is nothing to send.' });
  }

  for (const item of included) {
    if (item.classification === 'private' || item.classification === 'sealed') {
      findings.push({
        id: `classification-${item.id}`,
        severity: 'blocked',
        label: `${item.classification === 'sealed' ? 'Sealed' : 'Private'} item included`,
        detail: `"${item.label}" is ${item.classification} and must stay on this computer.`,
        itemId: item.id,
      });
    }
    for (const rule of RULES) {
      if (rule.pattern.test(item.content)) {
        findings.push({
          id: `${rule.id}-${item.id}`,
          severity: rule.severity,
          label: rule.label,
          detail: `${rule.label} found in "${item.label}" — value withheld from this report. Remove it and rebuild the packet.`,
          itemId: item.id,
        });
      }
    }
  }

  const blocked = findings.some((f) => f.severity === 'blocked');
  const status = blocked ? 'blocked' : findings.length > 0 ? 'amber' : 'clear';
  return {
    status,
    canSend: status === 'clear',
    findings,
    plain:
      status === 'clear'
        ? 'Checked: nothing secret or personal found. Only the listed items would leave.'
        : status === 'blocked'
          ? `Blocked: ${findings.filter((f) => f.severity === 'blocked').map((f) => f.label.toLowerCase()).join(', ')}. This packet must not be sent.`
          : `Held: ${findings.map((f) => f.label.toLowerCase()).join(', ')} found. Remove it before anything leaves.`,
  };
}

export function previewPacket(packet: CloudPacket): PacketPreview {
  return {
    destination: packet.destination,
    purpose: packet.purpose,
    expiresAt: packet.expiresAt,
    leaves: packet.items
      .filter((item) => item.included)
      .map((item) => ({ id: item.id, label: item.label, redactedContent: redactText(item.content) })),
    stays: packet.items
      .filter((item) => !item.included)
      .map((item) => ({
        id: item.id,
        label: item.label,
        reason:
          item.classification === 'sealed'
            ? 'sealed — never leaves'
            : item.classification === 'private'
              ? 'private — stays on this computer'
              : 'not selected for this task',
      })),
  };
}

// --- Proposal-only return -------------------------------------------------

export interface CloudProposal {
  id: string;
  packetId: string;
  summary: string;
  /** The returned work, as a Slice 2 Work Item awaiting a decision. */
  workItem: WorkItem;
  synthetic: boolean;
}

export interface ProposalVerdict {
  status: 'pass' | 'amber';
  checks: VerifierCheck[];
  plain: string;
}

export function verifyProposal(proposal: CloudProposal, packet: CloudPacket): ProposalVerdict {
  const base = verifyWorkItem(proposal.workItem);
  const checks: VerifierCheck[] = [...base.checks];

  checks.push({
    id: 'proposal-packet',
    label: 'Proposal answers its packet',
    pass: proposal.packetId === packet.id,
    detail:
      proposal.packetId === packet.id
        ? `Returned for packet ${packet.id}.`
        : `Proposal references ${proposal.packetId}, not packet ${packet.id}.`,
  });
  checks.push({
    id: 'proposal-not-executed',
    label: 'Nothing executed on return',
    pass: proposal.workItem.status === 'awaiting-decision',
    detail:
      proposal.workItem.status === 'awaiting-decision'
        ? 'Proposal is waiting for your decision; nothing has run.'
        : `Proposal claims status "${proposal.workItem.status}" — a cloud answer must not execute anything.`,
  });
  checks.push({
    id: 'proposal-permissions',
    label: 'Proposal-only permissions',
    pass: proposal.workItem.permissions.every((p) => /propos|await|decision/i.test(p)),
    detail: `Permissions: ${proposal.workItem.permissions.join('; ') || 'none recorded'}.`,
  });

  const failed = checks.filter((c) => !c.pass);
  return {
    status: failed.length === 0 ? 'pass' : 'amber',
    checks,
    plain:
      failed.length === 0
        ? `Checked locally: all ${checks.length} checks passed. This is a proposal — nothing has run.`
        : `Checked locally: ${failed.length} thing${failed.length === 1 ? '' : 's'} did not pass — ${failed
            .map((c) => c.label.toLowerCase())
            .join(', ')}. Nothing has run.`,
  };
}

// --- Synthetic demo fixtures (labelled Demo/synthetic in the UI) ----------

// Assembled in parts so no secret-shaped literal sits in source; the value
// is an obvious fake used to prove the blocked path.
export const DEMO_FAKE_SECRET = ['sk', 'FAKEDEMO000000000000'].join('-');

const demoExpiry = '2027-12-31T09:00:00.000Z';

export const DEMO_PACKET_CLEAN: CloudPacket = {
  id: 'packet-demo-clean',
  destination: 'Synthetic demo provider (no real cloud)',
  purpose: 'Summarise the public release notes draft',
  expiresAt: demoExpiry,
  synthetic: true,
  items: [
    {
      id: 'item-notes',
      label: 'Release notes draft',
      content: 'Decisions queue: calm cards, verifier checks, packet preview. Draft for review.',
      classification: 'standard',
      included: true,
    },
    {
      id: 'item-question',
      label: 'Question for the model',
      content: 'Suggest a shorter headline for these release notes.',
      classification: 'public',
      included: true,
    },
    {
      id: 'item-journal',
      label: 'Private journal entry',
      content: 'Withheld by selection; content never shown in the packet preview.',
      classification: 'private',
      included: false,
    },
    {
      id: 'item-vault',
      label: 'Sealed record',
      content: 'Withheld; sealed records never leave.',
      classification: 'sealed',
      included: false,
    },
  ],
};

export const DEMO_PACKET_BLOCKED: CloudPacket = {
  ...DEMO_PACKET_CLEAN,
  id: 'packet-demo-blocked',
  purpose: 'Debug a provider connection (demo of the blocked path)',
  items: [
    {
      id: 'item-config',
      label: 'Connection notes',
      content: `The demo key someone pasted by mistake: ${DEMO_FAKE_SECRET}`,
      classification: 'standard',
      included: true,
    },
    DEMO_PACKET_CLEAN.items[2],
    DEMO_PACKET_CLEAN.items[3],
  ],
};

export const DEMO_PROPOSAL: CloudProposal = {
  id: 'proposal-demo-clean',
  packetId: DEMO_PACKET_CLEAN.id,
  summary: 'Suggested headline: "Decisions: calm cards, checked work."',
  synthetic: true,
  workItem: {
    id: 'wi-proposal-demo',
    outcome: 'Accept or reject the suggested release-notes headline',
    workflow: 'other',
    blast: 'low',
    permissions: ['proposal only; awaiting your decision'],
    budget: { limit: 0, spent: 0, unit: 'EUR paid inference' },
    status: 'awaiting-decision',
    claims: [{ text: 'Headline derived only from the packet contents', evidenceIds: ['ev-packet'] }],
    evidence: [{ id: 'ev-packet', label: 'Packet', ref: DEMO_PACKET_CLEAN.id }],
  },
};
