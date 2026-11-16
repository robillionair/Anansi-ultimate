import type {
  CompletionRequest,
  ConversationTurn,
  CostClass,
  ExpectedDispatchTarget,
  ProviderCatalogEntry,
  ProviderModelEntry,
  ProviderStatusResponse,
} from '@anansi/contracts';

/// Shared Cloud Chat helpers (operator Checkpoint 2): the pure
/// pieces the conversational setup flow and Cloud Chat mode both
/// use — model filtering, target resolution, the approval binding,
/// and request building. Nothing here touches the network or the
/// DOM, so the suite can pin the security-relevant decisions
/// (free-only filtering, binding construction, context bounds)
/// without rendering.

export const OPENROUTER_ID = 'openrouter';

export type CostPreference = 'free' | 'paid';

/// The fixed test prompt, shown verbatim before the test runs.
export const CLOUD_TEST_PROMPT = 'Say hello in one short sentence.';
export const CLOUD_TEST_MAX_OUTPUT_TOKENS = 96;
export const CLOUD_CHAT_MAX_OUTPUT_TOKENS = 512;
/// Single-use permit caps (estimated total tokens), disclosed
/// before the authorizing click. The test prompt is tiny; chat
/// context is bounded (see below), so 4,096 covers it with
/// margin. The estimate is chars/4 plus the output bound.
export const CLOUD_TEST_PERMIT_TOKENS = 512;
export const CLOUD_CHAT_PERMIT_TOKENS = 4096;
/// Prior cloud answers are trimmed to this many characters when
/// sent as follow-up context, so the permit cap stays honest.
export const CLOUD_CONTEXT_ANSWER_CHARS = 2000;

/// Models shown for a cost preference. Free-only shows exactly
/// the models the provider reports as free (both prices exactly
/// zero); unknown-priced models are hidden there and counted, so
/// the person knows they exist without being offered them. The
/// paid branch shows everything, with unknown pricing labelled.
export function visibleModels(
  models: ProviderModelEntry[],
  preference: CostPreference,
): { visible: ProviderModelEntry[]; hiddenUnknown: number } {
  if (preference === 'paid') return { visible: models, hiddenUnknown: 0 };
  const visible = models.filter((m) => m.isFree);
  const hiddenUnknown = models.filter((m) => !m.isFree && !m.pricingKnown).length;
  return { visible, hiddenUnknown };
}

/// The cost class a chosen model is saved with, derived from the
/// retrieved pricing — never from the model name. In the free
/// branch only free models are choosable; in the paid branch an
/// unknown-priced model is saved as unknown (treated as paid by
/// every gate, M5-D5).
export function costClassFor(model: ProviderModelEntry): CostClass {
  if (model.isFree) return 'free';
  if (model.pricingKnown) return 'paid';
  return 'unknown';
}

/// A validated Cloud Chat target: everything a binding needs,
/// resolved from live status + catalog at use time.
export type CloudTarget = {
  provider: string;
  model: string;
  displayName: string;
  endpoint: string;
  locality: 'cloud' | 'local';
  cost: CostClass;
};

/// Resolve the saved Cloud Chat target against LIVE status. The
/// saved preference names a provider/model; it counts only when
/// that provider is still configured and enabled, the model is
/// still in its list, and a credential is stored. Anything else
/// returns null with the reason — never a substituted target.
/// Locality comes from the catalog (lowercased to the binding's
/// "cloud"/"local" form); the endpoint and cost come from the
/// live configuration, so a changed config is caught here and
/// again by the backend binding at dispatch.
export function resolveCloudTarget(
  status: ProviderStatusResponse,
  catalog: ProviderCatalogEntry[],
): { target: CloudTarget | null; reason: string } {
  const saved = status.cloudChatTarget;
  if (!saved) return { target: null, reason: 'No Cloud Chat target is chosen yet.' };
  const entry = status.providers.find((p) => p.provider === saved.provider);
  if (!entry) {
    return { target: null, reason: 'The saved Cloud Chat provider is no longer configured.' };
  }
  if (!entry.enabled) {
    return { target: null, reason: 'The saved Cloud Chat provider is disabled.' };
  }
  const model = entry.models.find((m) => m.id === saved.model);
  if (!model) {
    return { target: null, reason: 'The saved Cloud Chat model is no longer configured.' };
  }
  if (!entry.credentialStored) {
    return { target: null, reason: 'The saved Cloud Chat provider has no stored credential.' };
  }
  if (model.cost !== 'free' && model.cost !== 'paid' && model.cost !== 'unknown') {
    return { target: null, reason: 'The saved Cloud Chat model has an unrecognized cost class.' };
  }
  const catalogEntry = catalog.find((e) => e.id === saved.provider);
  const locality = (catalogEntry?.locality ?? entry.locality).toLowerCase();
  if (locality !== 'cloud' && locality !== 'local') {
    return { target: null, reason: 'The saved Cloud Chat provider has an unrecognized locality.' };
  }
  return {
    target: {
      provider: saved.provider,
      model: saved.model,
      displayName: entry.displayName,
      endpoint: entry.baseUrl,
      locality,
      cost: model.cost,
    },
    reason: '',
  };
}

/// The approval binding for a validated target. The backend
/// re-verifies every field against live configuration in the
/// locked phase; this object is the claim, never the proof.
export function buildExpectedTarget(target: CloudTarget): ExpectedDispatchTarget {
  return {
    provider: target.provider,
    model: target.model,
    endpoint: target.endpoint,
    locality: target.locality,
    cost: target.cost,
  };
}

/// Build the messages for one cloud turn: bounded prior turns
/// (answers trimmed) plus the new question. Segments carry
/// 'standard' privacy, exactly as the Providers test dispatch
/// does — user-typed chat text, no memory segments, no sealed
/// material. The provider never sees the other Chat modes'
/// context.
export function cloudRequestMessages(
  question: string,
  context: ConversationTurn[],
): CompletionRequest['messages'] {
  const messages: CompletionRequest['messages'] = [];
  for (const turn of context) {
    messages.push({
      role: 'user',
      segments: [{ text: turn.question, privacy: 'standard' }],
    });
    messages.push({
      role: 'assistant',
      segments: [{ text: turn.answer.slice(0, CLOUD_CONTEXT_ANSWER_CHARS), privacy: 'standard' }],
    });
  }
  messages.push({ role: 'user', segments: [{ text: question, privacy: 'standard' }] });
  return messages;
}
