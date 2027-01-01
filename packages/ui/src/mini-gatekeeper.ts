// Mini gatekeeper (UNVERIFIED — see unverified/mini-gatekeeper/README.md).
// Deterministic policy decides; Mini only explains. No model runs here:
// explanation text is templates over verdicts, labelled as stub in UI.

export interface HardwareLike {
  totalRamBytes: number;
  logicalCpuCores: number;
  architecture?: string;
}

export type MiniTier = 'mini' | 'bigger' | 'ultimate' | 'too-small' | 'unknown';

export interface TierRecommendation {
  tier: MiniTier;
  label: string;
  plain: string;
  modelHint: string;
}

const GB = 1024 ** 3;

export function recommendTier(hw: HardwareLike): TierRecommendation {
  if (!hw.totalRamBytes || hw.totalRamBytes <= 0) {
    return {
      tier: 'unknown',
      label: 'ANANSI Mini (safe default)',
      plain:
        "I could not read this computer's memory, so I suggest the smallest model, ANANSI Mini. It runs on almost any new laptop. Nothing is downloaded until you say so.",
      modelHint: 'Qwen2.5-0.5B Q4_K_M (pinned Mini)',
    };
  }
  const ramGb = hw.totalRamBytes / GB;
  const cores = hw.logicalCpuCores || 0;
  if (ramGb < 4) {
    return {
      tier: 'too-small',
      label: 'No local model for now',
      plain: `This computer has about ${ramGb.toFixed(0)} GB of memory, which is too little for a local model to run well. ANANSI still works without one — you can use it as it is, or connect a cloud AI later. Nothing is broken.`,
      modelHint: 'none',
    };
  }
  if (ramGb < 12 || cores < 4) {
    return {
      tier: 'mini',
      label: 'ANANSI Mini',
      plain: `With about ${ramGb.toFixed(0)} GB of memory, ANANSI Mini fits comfortably and leaves room for your other programs. It is small and fast, and it stays on this computer.`,
      modelHint: 'Qwen2.5-0.5B Q4_K_M (pinned Mini)',
    };
  }
  if (ramGb < 28) {
    return {
      tier: 'bigger',
      label: 'ANANSI (bigger local model)',
      plain: `With about ${ramGb.toFixed(0)} GB of memory, this computer can run a bigger local model for better answers, still fully on this computer. Mini remains available if you prefer light and fast.`,
      modelHint: 'mid-size local model (7B class)',
    };
  }
  return {
    tier: 'ultimate',
    label: 'ANANSI Ultimate (largest local model)',
    plain: `With about ${ramGb.toFixed(0)} GB of memory, this computer can run the largest local model ANANSI offers. Everything still stays on this computer unless you allow cloud help.`,
    modelHint: 'large local model (14B class)',
  };
}

export type PermissionKind = 'files' | 'cloud' | 'computer';
export type PermissionState = 'denied' | 'granted';

export interface PermissionGrant {
  kind: PermissionKind;
  state: PermissionState;
}

export const PERMISSION_CARDS: Record<
  PermissionKind,
  { title: string; plain: string; thenGranted: string; thenDenied: string }
> = {
  files: {
    title: 'Can ANANSI read files you choose?',
    plain:
      'Only folders you pick, only when you ask. ANANSI never scans your whole computer on its own.',
    thenGranted: 'Then: ANANSI can read the folders you choose. You can take this back any time.',
    thenDenied: 'Then: ANANSI cannot read your files. You can still paste or attach things yourself.',
  },
  cloud: {
    title: 'Can ANANSI ask a cloud AI for help?',
    plain:
      'Only with a packet you see first (Decisions Slice 3). Private and sealed things never leave. Answers come back as proposals, never actions.',
    thenGranted: 'Then: cloud help is possible, packet by packet, with your approval each time.',
    thenDenied: 'Then: everything stays on this computer. No cloud AI is contacted.',
  },
  computer: {
    title: 'Can ANANSI do things on this computer?',
    plain:
      'Like opening programs or writing a file — only after you approve the exact action on a Decisions card.',
    thenGranted: 'Then: ANANSI can propose actions; each one still needs your approval.',
    thenDenied: 'Then: ANANSI can only talk and suggest. It cannot touch this computer.',
  },
};

export function defaultPermissions(): PermissionGrant[] {
  return (['files', 'cloud', 'computer'] as PermissionKind[]).map((kind) => ({
    kind,
    state: 'denied' as PermissionState,
  }));
}

export function setPermission(
  grants: PermissionGrant[],
  kind: PermissionKind,
  state: PermissionState,
): PermissionGrant[] {
  return grants.map((g) => (g.kind === kind ? { ...g, state } : g));
}

/** Deterministic policy: may this action proceed without asking?
 *  Mini's explanation can never change this answer. */
export function policyAllows(
  grants: PermissionGrant[],
  kind: PermissionKind,
  blast: 'low' | 'medium' | 'high',
): { allowed: boolean; reason: string } {
  const grant = grants.find((g) => g.kind === kind);
  if (!grant || grant.state !== 'granted') {
    return { allowed: false, reason: `Permission for ${kind} is off (default deny).` };
  }
  if (blast === 'high') {
    return { allowed: false, reason: 'High-impact actions always ask first, permission or not.' };
  }
  return { allowed: true, reason: 'Permission granted and impact is not high.' };
}

/** Mini explains a verdict in plain words. Template stub — no model
 *  inference. The verdict itself comes from deterministic checks. */
export function explainVerdict(input: {
  status: 'pass' | 'amber' | 'clear' | 'blocked';
  plain: string;
}): string {
  if (input.status === 'pass' || input.status === 'clear') {
    return `Mini here. I checked this against the rules and it passed: ${input.plain} The rules decided, I just explain them.`;
  }
  return `Mini here. I checked this against the rules and something needs your attention: ${input.plain} I cannot wave this through — the rules decide, and they said ask you.`;
}

export const DEMO_HARDWARE: HardwareLike = {
  totalRamBytes: 16 * GB,
  logicalCpuCores: 8,
  architecture: 'x86_64',
};
