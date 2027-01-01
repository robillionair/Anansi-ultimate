import type { MemoryMetadata } from '@anansi/contracts';
import type { View } from './Navigation';

// Slice 1 decision cards. See unverified/decisions-slice1/README.md (UNVERIFIED).
// Demo cards are derived from real past deliveries and labelled in the UI.
// Consequential choices deep-link to existing full-friction surfaces; the
// queue itself never executes destructive or paid actions.

export type BlastRadius = 'low' | 'medium' | 'high';
export type DecisionDetailLevel = 'simple' | 'detailed' | 'ultra';

export interface DecisionChoice {
  id: string;
  label: string;
  /** End result in plain words, shown as "Then: …". */
  then: string;
  suggested?: boolean;
  /** When set, choosing navigates to the existing full-friction surface. */
  deepLink?: View;
}

export interface DecisionCard {
  id: string;
  source: 'memory' | 'demo';
  problem: string;
  context: string;
  blast: BlastRadius;
  choices: DecisionChoice[];
  details: string[];
  record: string;
}

export const DEMO_DECISIONS: DecisionCard[] = [
  {
    id: 'demo-zero-cost-lock',
    source: 'demo',
    problem: "Something labelled 'free' could still cost money",
    context:
      'We found a gap in the rule that decides which AI models count as free to use. A model can pass as free while still charging per request. Nothing has been spent and nothing has been changed. We stopped and brought it to you.',
    blast: 'high',
    choices: [
      {
        id: 'fix-free',
        label: 'Fix it, so free really means free',
        then: 'We tighten the rule so any charge of any kind means the model is treated as paid. The fix itself is reviewed before it ships.',
        suggested: true,
        deepLink: 'providers',
      },
      {
        id: 'record-only',
        label: 'Record it and fix it later',
        then: 'The gap stays open for now. Free-only mode could still pick a model that charges per request.',
      },
    ],
    details: [
      'Check: free classification looked at prompt/completion pricing only.',
      'Ignored fields: per-request and other pricing fields.',
      'Evidence: December 2026 proactive finding; no inference was run.',
    ],
    record: 'demo · derived from Zero-Cost Lock finding, 2026-12-17',
  },
  {
    id: 'demo-checkpoint2-rerun',
    source: 'demo',
    problem: 'A repair is ready, but its Windows check has not run yet',
    context:
      'The operator Checkpoint 2 repair passed its Linux checks. The Windows rerun, including the native credential prompt, is still outstanding, so we cannot call it verified on Windows.',
    blast: 'medium',
    choices: [
      {
        id: 'request-rerun',
        label: 'Ask the Windows reviewer to run it',
        then: 'The repair stays unmerged until the Windows verdict comes back.',
        suggested: true,
      },
      {
        id: 'hold',
        label: 'Hold it for now',
        then: 'Nothing changes. The repair waits, clearly marked unverified on Windows.',
      },
    ],
    details: [
      'Linux evidence: UI 404/404, repair spec 7/7 at the delivered tip.',
      'Outstanding: reviewer probe decision, native CredUI click-through.',
    ],
    record: 'demo · operator Checkpoint 2 repair tip 13de29df',
  },
  {
    id: 'demo-mcp-authorize',
    source: 'demo',
    problem: 'Can I write one file through a connected app?',
    context:
      'A connected app (MCP) is asking to write a file. The exact server, tool and parameters are shown on the full authorization card — this queue never approves that in one tap.',
    blast: 'high',
    choices: [
      {
        id: 'open-mcp',
        label: 'Open the full authorization card',
        then: 'You see the exact parameters and destructive warnings before anything runs. Cancelling there dispatches nothing.',
        suggested: true,
        deepLink: 'mcp',
      },
      {
        id: 'not-now',
        label: 'Not now',
        then: 'Nothing runs. The request can be made again later.',
      },
    ],
    details: ['MCP authorizations are synchronous; this demo card only shows the shape.'],
    record: 'demo · MCP authorization example',
  },
  {
    id: 'demo-installer',
    source: 'demo',
    problem: 'The preserved installer is unsigned and not installed',
    context:
      'The current Windows installer is built and integrity-verified, but it is not signed and has not been installed. Your existing app and data are untouched.',
    blast: 'medium',
    choices: [
      {
        id: 'keep-preserved',
        label: 'Keep it preserved as-is',
        then: 'Nothing is installed. Clean-machine and signing checks stay open gates.',
        suggested: true,
      },
      {
        id: 'plan-qualification',
        label: 'Plan the clean-machine check',
        then: 'We prepare a qualification run; installing still needs its own decision.',
      },
    ],
    details: ['Installer: ANANSI Ultimate_0.1.0_x64-setup.exe, NotSigned, not installed.'],
    record: 'demo · preserved installer, gates G2/G5 partial',
  },
];

export function memoryDecisionCard(memory: MemoryMetadata): DecisionCard {
  return {
    id: `memory-${memory.id}`,
    source: 'memory',
    problem: `ANANSI wants to remember: ${memory.title}`,
    context:
      'This record is proposed, not confirmed. Confirming happens in Memory, where you see the full record and tick the consent box yourself — the queue never confirms it for you.',
    blast: 'low',
    choices: [
      {
        id: 'open-memory',
        label: 'Open in Memory to confirm',
        then: 'You review the record and confirm, keep temporarily, or archive it there.',
        suggested: true,
        deepLink: 'memory',
      },
      {
        id: 'leave-proposed',
        label: 'Leave it proposed',
        then: 'Nothing is retained as confirmed. It stays here for later.',
      },
    ],
    details: [
      `Kind: ${memory.kind}. Privacy: ${memory.privacy}. Status: ${memory.status}.`,
      `Provenance: ${memory.provenance}.`,
    ],
    record: `memory ${memory.id} · revision ${memory.version}`,
  };
}

export function proposedMemoryCards(memories: MemoryMetadata[]): DecisionCard[] {
  return memories.filter((m) => m.status === 'proposed').map(memoryDecisionCard);
}
