import type { OperatorExplainEntry } from '@anansi/contracts';
import type { ResolvedAi } from './Chat';
import type { View } from './Navigation';

export type GuidanceRequest =
  | { kind: 'model' }
  | { kind: 'navigate'; view: View }
  | { kind: 'explain'; query: string };

const MODEL_QUESTIONS = new Set([
  'which model am i using',
  'what model am i using',
  'which ai am i using',
  'what ai am i using',
  'which model is in use',
  'what model is in use',
  'which model are you using',
  'what model are you',
]);

const VIEW_BY_LABEL: Record<string, View> = {
  chat: 'chat',
  'my knowledge': 'knowledge',
  knowledge: 'knowledge',
  create: 'create',
  projects: 'projects',
  settings: 'settings',
  dashboard: 'dashboard',
  'workspace overview': 'dashboard',
  'ask anansi': 'ask',
  ask: 'ask',
  tasks: 'tasks',
  people: 'people',
  search: 'search',
  memory: 'memory',
  notes: 'notes',
  records: 'records',
  documents: 'documents',
  'jobs and export': 'jobs',
  jobs: 'jobs',
  backups: 'backups',
  'back up and recover': 'backups',
  'local models': 'models',
  models: 'models',
  'ai providers': 'providers',
  providers: 'providers',
  'app connections (mcp)': 'mcp',
  'app connections': 'mcp',
  mcp: 'mcp',
  connection: 'connection',
  workspace: 'workspace',
};

function normalize(text: string): string {
  return text.toLowerCase().trim().replace(/[?.!]+$/, '').replace(/\s+/g, ' ');
}

/// Capability terms an explain request must name. An explain prefix
/// alone ("explain in great detail...") is a request for a long model
/// answer, not a capability explanation, and must fall through to
/// Mini. Every catalogue entry id/title is covered by at least one
/// term; the guidance tests cross-check this against the catalogue
/// JSON so a new entry cannot silently miss guidance.
export const CAPABILITY_TERMS: readonly string[] = [
  'chat',
  'ask',
  'ask anansi',
  'knowledge',
  'my knowledge',
  'memory',
  'memories',
  'notes',
  'note',
  'records',
  'documents',
  'document',
  'search',
  'projects',
  'project',
  'tasks',
  'task',
  'people',
  'contacts',
  'create',
  'ideas',
  'idea',
  'forge',
  'product forge',
  'collider',
  'lexi collider',
  'lexi',
  'swarmtank',
  'swarm tank',
  'somnia',
  'mcp',
  'app connections',
  'ai setup',
  'choose ai',
  'jobs',
  'jobs and export',
  'backups',
  'backup',
  'back up',
  'restore',
  'vault',
  'sealed',
  'settings',
  'workspace',
  'connection',
  'dashboard',
  'larp',
  'ghost prompt',
  'ghost',
  'big brain',
  'chatgpt',
  'continue with chatgpt',
  'generated code',
  'code execution',
  'run code',
  'running code',
  'computer scan',
  'whole computer scanning',
  'scan',
  'team workspace',
  'team workspaces',
  'enterprise',
  'ai matrix',
  'models',
  'local models',
  'providers',
  'ai providers',
];

function namesCapability(query: string): boolean {
  const padded = ` ${query.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  return CAPABILITY_TERMS.some((term) => padded.includes(` ${term} `));
}

/// Match the small, exact set of requests Chat answers deterministically,
/// without inference. Anything else returns null and falls through to
/// Mini unchanged. Matching is deliberately exact: no fuzzy guessing,
/// no keyword soup, no model involvement.
export function matchGuidanceRequest(text: string): GuidanceRequest | null {
  const normalized = normalize(text);
  if (MODEL_QUESTIONS.has(normalized)) return { kind: 'model' };
  const navigate = /^(open|go to|show me|take me to) (.+)$/.exec(normalized);
  if (navigate) {
    const view = VIEW_BY_LABEL[navigate[2]];
    if (view) return { kind: 'navigate', view };
    return null;
  }
  const explain = /^(what does|what is|whats|what's|explain|tell me about|how does|how do i use) (.+)$/.exec(normalized);
  if (explain) {
    const query = explain[2].replace(/ (do|work|works)$/, '').trim();
    // The query must name a capability; a bare explain prefix with no
    // capability term is a long-answer request for Mini, not guidance.
    if (query.length >= 2 && namesCapability(query)) return { kind: 'explain', query };
  }
  return null;
}

/// The model line, using the same wording as the Chat header. The caller
/// owns the state; this function only formats what was already observed.
export function describeSetup(ai: ResolvedAi | null, miniState: string | undefined): string {
  if (ai) return `Using ${ai.model} — on this computer${ai.source === 'detected' ? ' (detected installed model)' : ''}.`;
  if (miniState === 'ready' || miniState === 'not-started') return 'Using ANANSI Mini — on this computer, offline.';
  if (miniState === 'unavailable') return 'ANANSI Mini is unavailable, and no other model is set up.';
  return 'Your AI setup is still loading. Try again in a moment.';
}

/// Format one catalogue entry as a deterministic guidance answer.
export function formatExplainAnswer(entry: OperatorExplainEntry): string {
  let answer = `${entry.title}: ${entry.purpose}\n\nPrerequisites: ${entry.prerequisites}\n\nWhat happens: ${entry.results}`;
  if (entry.status === 'deferred') answer += '\n\nStatus: not implemented in this version.';
  else if (entry.status === 'setup-required') answer += '\n\nStatus: needs setup first.';
  return answer;
}
