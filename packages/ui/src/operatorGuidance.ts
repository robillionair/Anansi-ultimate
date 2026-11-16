import type { OperatorExplainEntry } from '@anansi/contracts';
import type { ResolvedAi } from './Chat';
import type { View } from './Navigation';

export type GuidanceRequest =
  | { kind: 'model' }
  | { kind: 'navigate'; view: View }
  | { kind: 'explain'; query: string }
  | { kind: 'setup' };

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

/// Exact phrases that open the guided OpenRouter setup flow
/// (operator Checkpoint 2, AC-C2-1). The flow itself asks the
/// cost-preference question explicitly; the phrase only opens it.
/// Deliberately exact: "set up a provider" or "set up AI" do not
/// match, so the matcher never guesses a setup intent.
const SETUP_PHRASES = new Set([
  'help me set up openrouter',
  'set up openrouter',
  'set up openrouter using free models',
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
  if (SETUP_PHRASES.has(normalized)) return { kind: 'setup' };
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

/// The model line for the SELECTED Chat mode, using observed state
/// only. The mode decides the answerer: ANANSI help is answered by
/// ANANSI Mini, My knowledge by the separately saved/detected local
/// model. The knowledge model is never presented as the current help
/// answerer, and Mini is never presented as the knowledge answerer;
/// configured/available and actually-used are kept apart in the
/// wording. `mini` carries the observed Mini status (state + reason);
/// a null status means the setup is still loading. This function only
/// formats what was already observed — it starts nothing and probes
/// nothing.
///
/// OP-W01 correction: the previous version prioritized any saved or
/// detected knowledge model over Mini in every mode, so with ANANSI
/// help selected and Mini available it answered "Using
/// <knowledge model>" — naming a model that was not answering. The
/// unit expectations that encoded that priority were corrected with
/// this change; see operator-guidance.test.ts.
export function describeSetup(
  mode: 'help' | 'knowledge' | 'cloud',
  ai: ResolvedAi | null,
  mini: { state: string; reason?: string | null } | null,
  cloud?: { provider: string; model: string; displayName?: string } | null,
): string {
  const knowledgeNote = ai
    ? ai.source === 'detected'
      ? ` ${ai.model} was detected as an installed model for My knowledge answers; it is not answering here.`
      : ` ${ai.model} is saved for My knowledge answers; it is not answering here.`
    : '';
  if (mode === 'cloud') {
    if (cloud) {
      return `Using ${cloud.displayName ?? cloud.provider} / ${cloud.model} — your messages go to ${cloud.displayName ?? cloud.provider} for this answer.`;
    }
    return 'No cloud model is chosen for Cloud chat yet. Set up OpenRouter to choose one.';
  }
  if (mode === 'knowledge') {
    if (ai) {
      return `Using ${ai.model} — on this computer${ai.source === 'detected' ? ' (detected installed model)' : ''}.`;
    }
    return 'No model is set up for My knowledge answers yet.';
  }
  if (!mini) return 'Your AI setup is still loading. Try again in a moment.';
  if (mini.state === 'ready' || mini.state === 'not-started') {
    return `ANANSI Mini answers help questions here — on this computer, offline.${knowledgeNote}`;
  }
  if (mini.state === 'unavailable') {
    const reason = mini.reason ? `: ${mini.reason}` : '';
    const knowledge = ai ? knowledgeNote : ' No model is set up for My knowledge answers yet.';
    return `ANANSI Mini is unavailable${reason} Guidance answers like this one need no model.${knowledge}`;
  }
  return `ANANSI Mini is not ready (state: ${mini.state}).${knowledgeNote}`;
}

/// Format one catalogue entry as a deterministic guidance answer.
export function formatExplainAnswer(entry: OperatorExplainEntry): string {
  let answer = `${entry.title}: ${entry.purpose}\n\nPrerequisites: ${entry.prerequisites}\n\nWhat happens: ${entry.results}`;
  if (entry.status === 'deferred') answer += '\n\nStatus: not implemented in this version.';
  else if (entry.status === 'setup-required') answer += '\n\nStatus: needs setup first.';
  return answer;
}
