import { useEffect, useRef, useState } from 'react';
import type { AskResponse, Client, ConversationTurn, LocalAiChoice, MiniResponse, MiniStatusResponse, ProviderCatalogEntry, ProviderStatusResponse } from '@anansi/contracts';
import { AnswerView } from './AnswerView';
import { suggestInstalledChoice } from './LocalAiSetup';
import { describeSetup, formatExplainAnswer, matchGuidanceRequest } from './operatorGuidance';
import {
  CLOUD_CHAT_MAX_OUTPUT_TOKENS,
  CLOUD_CHAT_PERMIT_TOKENS,
  buildExpectedTarget,
  cloudRequestMessages,
  resolveCloudTarget,
  type CloudTarget,
} from './cloudChat';
import { containsKeyShapedText } from './credentialGuard';
import { OpenRouterSetup } from './OpenRouterSetup';
import type { View } from './Navigation';

export const CHAT_EMBEDDING_MODEL = 'all-minilm:22m';
const MAX_TURNS = 3;

export type ChatMode = 'help' | 'knowledge' | 'cloud';

export type ResolvedAi = { endpoint: string; model: string; source: 'saved' | 'detected' };

/// Resolve Chat's AI: the saved local choice first, else the suggested
/// detected installed model. Never a hardcoded default: without either,
/// Chat has no AI and shows the setup empty state.
export function resolveChatAi(
  saved: LocalAiChoice | null,
  discovery: Parameters<typeof suggestInstalledChoice>[0] | null,
): ResolvedAi | null {
  if (saved) return { endpoint: saved.endpoint, model: saved.model, source: 'saved' };
  if (!discovery) return null;
  const detected = suggestInstalledChoice(discovery);
  return detected ? { endpoint: detected.endpoint, model: detected.model, source: 'detected' } : null;
}

/// Build the bounded follow-up context for one mode: the last completed
/// answers of that mode only. Help, knowledge, and cloud turns never
/// mix — each mode's context is its own conversation. Stopped, failed,
/// offline, and insufficient-evidence attempts contribute nothing.
/// Deterministic guidance answers are included deliberately: they are
/// visible turns whose text is accurate catalogue/setup wording, so a
/// follow-up Mini answer stays grounded on what the user already saw.
/// Cloud turns contribute their question and answer text only — the
/// provider never sees the other modes' context.
export function followUpContext(messages: ChatMessage[], mode: ChatMode = 'knowledge'): ConversationTurn[] {
  const answered = messages.filter((m) => {
    if (m.kind !== mode || m.state !== 'done') return false;
    if (mode === 'knowledge') return m.result?.status === 'answered';
    if (mode === 'cloud') return m.cloudResult !== null;
    return m.miniResult !== null;
  });
  return answered.slice(-MAX_TURNS).map((m) => ({
    question: m.question,
    answer: mode === 'knowledge' ? m.result!.answer : mode === 'cloud' ? m.cloudResult!.answer : m.miniResult!.answer,
  }));
}

export type CloudResult = {
  answer: string;
  provider: string;
  model: string;
  cost: string;
};

export type ChatMessage = {
  id: number;
  kind: ChatMode;
  question: string;
  state: 'running' | 'done' | 'stopped' | 'failed';
  partial: string;
  result: AskResponse | null;
  miniResult: MiniResponse | null;
  cloudResult: CloudResult | null;
  error: string;
  context: ConversationTurn[];
  savedNote: boolean;
  // Deterministic guidance answers (operator catalogue / observed setup
  // state) carry no model provenance: no Save as note, no Retry.
  deterministic?: boolean;
  guidanceView?: View | null;
};

function explainError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('offline') ||
    lower.includes('did not answer') ||
    lower.includes('econnrefused') ||
    lower.includes('failed to fetch') ||
    lower.includes('network')
  ) {
    return 'Your local AI did not answer. Check that it is running, or open AI setup to choose another model.';
  }
  return 'ANANSI could not finish that answer. You can retry, or check AI setup.';
}

export function Chat({
  client,
  workspaceId,
  onNavigate,
}: {
  client: Client;
  workspaceId: string;
  onNavigate: (view: View) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<ChatMode>('help');
  const [ai, setAi] = useState<ResolvedAi | null>(null);
  const [resolving, setResolving] = useState(true);
  const [mini, setMini] = useState<MiniStatusResponse | null>(null);
  const [miniResolving, setMiniResolving] = useState(true);
  const [emptyDismissed, setEmptyDismissed] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [notice, setNotice] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [keyWarning, setKeyWarning] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<ProviderStatusResponse | null>(null);
  const [cloudCatalog, setCloudCatalog] = useState<ProviderCatalogEntry[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [showTargetChooser, setShowTargetChooser] = useState(false);
  const [cloudChooseBusy, setCloudChooseBusy] = useState(false);
  const [cloudChooseError, setCloudChooseError] = useState('');
  const nextId = useRef(1);
  const epoch = useRef(0);
  const active = useRef<{ kind: ChatMode; id: string; capability?: string } | null>(null);
  const cancelled = useRef(false);
  const timelineRef = useRef<HTMLOListElement | null>(null);
  const nearBottomRef = useRef(true);

  // Resolve the knowledge-mode AI once on mount: the saved choice needs
  // no probing; only when nothing is saved do we inspect installed
  // runtimes/models.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const details = await client.openWorkspace(workspaceId);
        if (!live) return;
        const saved =
          details.settings.localAiEndpoint && details.settings.localAiModel
            ? { endpoint: details.settings.localAiEndpoint, model: details.settings.localAiModel }
            : null;
        if (saved) {
          setAi(resolveChatAi(saved, null));
          setResolving(false);
          return;
        }
        const scan = await client.aiDiscovery();
        if (!live) return;
        setAi(resolveChatAi(null, scan));
      } catch {
        if (live) setAi(null);
      } finally {
        if (live) setResolving(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [client, workspaceId]);

  // Read the Mini engine status once on mount. This is a read-only check:
  // it never starts the engine or runs inference. Sending a help message
  // is the explicit act that starts Mini.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const status = await client.miniStatus();
        if (live) setMini(status);
      } catch {
        if (live) {
          setMini({
            contractVersion: 1,
            state: 'unavailable',
            model: null,
            catalogueVersion: 1,
            reason: 'ANANSI Mini status could not be read.',
          });
        }
      } finally {
        if (live) setMiniResolving(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [client]);

  async function refreshMiniStatus() {
    setMiniResolving(true);
    try {
      setMini(await client.miniStatus());
    } catch {
      setMini({
        contractVersion: 1,
        state: 'unavailable',
        model: null,
        catalogueVersion: 1,
        reason: 'ANANSI Mini status could not be read.',
      });
    } finally {
      setMiniResolving(false);
    }
  }

  // Cloud Chat target resolution: read live provider status +
  // catalog when entering cloud mode, and refresh after setup.
  // The saved target is validated against live status here and
  // re-validated by the backend binding at dispatch.
  async function refreshCloudStatus() {
    setCloudLoading(true);
    setCloudError('');
    try {
      const [status, catalog] = await Promise.all([client.providersStatus(workspaceId), client.providersCatalog()]);
      setCloudStatus(status);
      setCloudCatalog(catalog.providers);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Cloud Chat setup could not be read.');
    } finally {
      setCloudLoading(false);
    }
  }

  useEffect(() => {
    if (mode !== 'cloud') return;
    let live = true;
    void (async () => {
      setCloudLoading(true);
      setCloudError('');
      try {
        const [status, catalog] = await Promise.all([client.providersStatus(workspaceId), client.providersCatalog()]);
        if (!live) return;
        setCloudStatus(status);
        setCloudCatalog(catalog.providers);
      } catch (err) {
        if (live) setCloudError(err instanceof Error ? err.message : 'Cloud Chat setup could not be read.');
      } finally {
        if (live) setCloudLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [client, workspaceId, mode]);

  const resolvedCloud = cloudStatus ? resolveCloudTarget(cloudStatus, cloudCatalog) : { target: null as CloudTarget | null, reason: '' };

  // Leaving Chat cancels backend work; the timeline itself is tab memory
  // only and is discarded with the component (see the policy below).
  useEffect(
    () => () => {
      cancelled.current = true;
      const run = active.current;
      if (!run) return;
      if (run.kind === 'knowledge') void client.forgetAsk(workspaceId, run.id).catch(() => {});
      else if (run.kind === 'cloud' && run.capability) void client.providersStreamCancel(workspaceId, run.id, run.capability).catch(() => {});
      else void client.miniForget(run.id).catch(() => {});
    },
    [client, workspaceId],
  );

  // Auto-scroll only while the reader is at (or near) the bottom. Reading
  // earlier messages never gets yanked away by a streaming answer.
  useEffect(() => {
    const el = timelineRef.current;
    if (el && nearBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  function handleTimelineScroll() {
    const el = timelineRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    nearBottomRef.current = near;
    setShowJump(!near);
  }

  function jumpToLatest() {
    const el = timelineRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    nearBottomRef.current = true;
    setShowJump(false);
  }

  function patchMessage(id: number, patch: Partial<ChatMessage>) {
    setMessages((old) => old.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  async function runKnowledge(question: string, context: ConversationTurn[], id: number) {
    const current = ai;
    if (!current) return;
    const myEpoch = ++epoch.current;
    cancelled.current = false;
    setBusy(true);
    setNotice('');
    setStatusText('Sending…');
    let runId: string | null = null;
    try {
      const opened = await client.startAsk(workspaceId, question, {
        runtimeEndpoint: current.endpoint,
        modelTag: current.model,
        embeddingModel: CHAT_EMBEDDING_MODEL,
        ...(context.length ? { conversationContext: context } : {}),
      });
      runId = opened.id;
      active.current = { kind: 'knowledge', id: opened.id };
      if (cancelled.current || epoch.current !== myEpoch) {
        await client.cancelAsk(workspaceId, opened.id).catch(() => {});
        return;
      }
      for (;;) {
        const run = await client.pollAsk(workspaceId, opened.id);
        if (cancelled.current || epoch.current !== myEpoch || run.state === 'cancelled') break;
        if (epoch.current === myEpoch) patchMessage(id, { partial: run.partialAnswer });
        if (run.state === 'completed') {
          if (run.error) throw Error(run.error.message);
          if (epoch.current === myEpoch) {
            patchMessage(id, { state: 'done', result: run.response ?? null, partial: '' });
            setStatusText('Answer complete.');
          }
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } catch (err) {
      if (epoch.current === myEpoch && !cancelled.current) {
        const message = err instanceof Error ? err.message : 'Unable to complete the answer.';
        patchMessage(id, { state: 'failed', error: message, partial: '' });
        setStatusText('The answer failed.');
      }
    } finally {
      // Forget this run's own id: a newer run may already own
      // active.current, and must never be forgotten by a stale loop.
      if (active.current?.id === runId) active.current = null;
      if (runId) await client.forgetAsk(workspaceId, runId).catch(() => {});
      if (epoch.current === myEpoch) setBusy(false);
    }
  }

  async function runHelp(question: string, context: ConversationTurn[], id: number) {
    const myEpoch = ++epoch.current;
    cancelled.current = false;
    setBusy(true);
    setNotice('');
    setStatusText('Sending…');
    let runId: string | null = null;
    try {
      const opened = await client.miniStart(question, {
        ...(context.length ? { conversationContext: context } : {}),
      });
      runId = opened.id;
      active.current = { kind: 'help', id: opened.id };
      if (cancelled.current || epoch.current !== myEpoch) {
        await client.miniCancel(opened.id).catch(() => {});
        return;
      }
      for (;;) {
        const run = await client.miniPoll(opened.id);
        if (cancelled.current || epoch.current !== myEpoch || run.state === 'cancelled') break;
        if (epoch.current === myEpoch) patchMessage(id, { partial: run.partialAnswer });
        if (run.state === 'completed') {
          if (run.error) throw Error(run.error.message);
          if (epoch.current === myEpoch) {
            patchMessage(id, { state: 'done', miniResult: run.response ?? null, partial: '' });
            setStatusText('Answer complete.');
          }
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } catch (err) {
      if (epoch.current === myEpoch && !cancelled.current) {
        const message = err instanceof Error ? err.message : 'Unable to complete the answer.';
        patchMessage(id, { state: 'failed', error: message, partial: '' });
        setStatusText('The answer failed.');
      }
    } finally {
      if (active.current?.id === runId) active.current = null;
      if (runId) await client.miniForget(runId).catch(() => {});
      if (epoch.current === myEpoch) setBusy(false);
    }
  }

  // Cloud Chat (Checkpoint 2): one approval-bound stream per
  // turn, through the same path as the setup test message. The
  // target is the validated saved target; the backend binding
  // re-verifies it in the locked phase before any traffic. Free
  // models run under the Zero-Cost Lock with no permit; paid or
  // unknown-cost models need a fresh single-use permit per turn,
  // issued here with the disclosed cap — the send click is the
  // authorization for that one turn.
  async function runCloud(target: CloudTarget, question: string, context: ConversationTurn[], id: number) {
    const myEpoch = ++epoch.current;
    cancelled.current = false;
    setBusy(true);
    setNotice('');
    setStatusText('Sending…');
    let run: { runId: string; capability: string } | null = null;
    try {
      let permitId: string | undefined;
      if (target.cost !== 'free') {
        const permit = await client.providersAuthorize(
          workspaceId,
          target.provider,
          target.model,
          CLOUD_CHAT_PERMIT_TOKENS,
          target.cost === 'unknown',
        );
        if (cancelled.current || epoch.current !== myEpoch) return;
        permitId = permit.permitId;
      }
      const started = await client.providersStreamStart(
        workspaceId,
        {
          model: target.model,
          messages: cloudRequestMessages(question, context),
          maxOutputTokens: CLOUD_CHAT_MAX_OUTPUT_TOKENS,
        },
        {
          mode: 'chooseModel',
          zeroCostLock: target.cost === 'free',
          chosen: [target.provider, target.model],
          ...(permitId ? { permitId } : {}),
          expectedTarget: buildExpectedTarget(target),
        },
      );
      run = { runId: started.runId, capability: started.capability };
      active.current = { kind: 'cloud', id: started.runId, capability: started.capability };
      if (cancelled.current || epoch.current !== myEpoch) {
        await client.providersStreamCancel(workspaceId, started.runId, started.capability).catch(() => {});
        return;
      }
      let text = '';
      for (;;) {
        const poll = await client.providersStreamPoll(workspaceId, started.runId, started.capability);
        if (cancelled.current || epoch.current !== myEpoch) break;
        for (const ev of poll.events) {
          if (ev.kind === 'token' && ev.text) {
            text += ev.text;
            if (epoch.current === myEpoch) patchMessage(id, { partial: text });
          } else if (ev.kind === 'error') {
            throw new Error(ev.message ?? `Cloud chat failed (${ev.code ?? 'error'}).`);
          }
        }
        if (poll.done) {
          if (epoch.current === myEpoch) {
            patchMessage(id, {
              state: 'done',
              cloudResult: { answer: text, provider: target.provider, model: target.model, cost: target.cost },
              partial: '',
            });
            setStatusText('Answer complete.');
          }
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    } catch (err) {
      if (epoch.current === myEpoch && !cancelled.current) {
        const message = err instanceof Error ? err.message : 'Unable to complete the answer.';
        // A failed cloud turn names the bound target: the stream
        // never switches provider, model, endpoint, locality, or
        // cost, so the failure belongs to this target alone.
        patchMessage(id, { state: 'failed', error: `Cloud chat via ${target.displayName} / ${target.model} failed: ${message}`, partial: '' });
        setStatusText('The answer failed.');
      }
    } finally {
      if (run && active.current?.id === run.runId) active.current = null;
      if (epoch.current === myEpoch) setBusy(false);
    }
  }

  // Deterministic guidance (Checkpoint 1): a small exact set of
  // requests is answered from observed state and the operator
  // catalogue, with no inference. A failed catalogue read falls
  // through to Mini so a local hiccup never blocks the user.
  async function runGuidanceExplain(question: string, query: string, id: number) {
    const myEpoch = ++epoch.current;
    cancelled.current = false;
    setBusy(true);
    setNotice('');
    setStatusText('Sending…');
    try {
      const explained = await client.operatorExplain({ query });
      if (cancelled.current || epoch.current !== myEpoch) return;
      const entry = explained.entries[0];
      if (!entry || explained.outcome !== 'completed') {
        patchMessage(id, {
          state: 'done',
          miniResult: {
            contractVersion: 1,
            answer: 'I don\'t know a capability by that name in this version of ANANSI. Try naming a screen, like Documents or Backups.',
            model: 'ANANSI guidance',
            catalogueVersion: explained.catalogueVersion,
          },
          partial: '',
          deterministic: true,
        });
        setStatusText('Answer complete.');
        return;
      }
      patchMessage(id, {
        state: 'done',
        miniResult: {
          contractVersion: 1,
          answer: formatExplainAnswer(entry),
          model: 'ANANSI guidance',
          catalogueVersion: explained.catalogueVersion,
        },
        partial: '',
        deterministic: true,
        guidanceView: (entry.view ?? null) as View | null,
      });
      setStatusText('Answer complete.');
    } catch {
      if (epoch.current === myEpoch && !cancelled.current) {
        // Catalogue read failed: fall through to Mini.
        setMessages((old) => old.filter((m) => m.id !== id));
        const retryId = nextId.current++;
        setMessages((old) => [
          ...old,
          { id: retryId, kind: mode, question, state: 'running', partial: '', result: null, miniResult: null, cloudResult: null, error: '', context: [], savedNote: false },
        ]);
        void runHelp(question, [], retryId);
        return;
      }
    } finally {
      if (epoch.current === myEpoch) setBusy(false);
    }
  }

  function submitDraft() {
    const trimmed = draft.trim();
    if (!trimmed || busy) return;
    // Credential interception (Checkpoint 2, AC-C2-13): a draft
    // that looks like an API key is refused BEFORE any inference.
    // The text is never sent, stored, logged, or echoed — the
    // draft is cleared and no timeline entry is created for it.
    if (containsKeyShapedText(trimmed)) {
      setDraft('');
      setKeyWarning(true);
      setStatusText('That message looked like an API key, so it was not sent.');
      return;
    }
    setKeyWarning(false);
    const guidance = matchGuidanceRequest(trimmed);
    if (guidance?.kind === 'setup') {
      setDraft('');
      setSetupOpen(true);
      return;
    }
    if (guidance?.kind === 'model' && (mode === 'help' || mode === 'cloud')) {
      const id = nextId.current++;
      const cloudSummary = resolvedCloud.target
        ? { provider: resolvedCloud.target.provider, model: resolvedCloud.target.model, displayName: resolvedCloud.target.displayName }
        : null;
      setMessages((old) => [
        ...old,
        {
          id,
          kind: mode,
          question: trimmed,
          state: 'done',
          partial: '',
          result: null,
          miniResult: {
            contractVersion: 1,
            answer: `${describeSetup(mode, ai, mini, cloudSummary)} A workspace is open.`,
            model: 'ANANSI guidance',
            catalogueVersion: mini?.catalogueVersion ?? 1,
          },
          cloudResult: null,
          error: '',
          context: [],
          savedNote: false,
          deterministic: true,
        },
      ]);
      setDraft('');
      setStatusText('Answer complete.');
      return;
    }
    if (mode === 'help') {
      if (guidance?.kind === 'navigate') {
        setDraft('');
        onNavigate(guidance.view);
        return;
      }
      if (guidance?.kind === 'explain') {
        const id = nextId.current++;
        setMessages((old) => [
          ...old,
          { id, kind: mode, question: trimmed, state: 'running', partial: '', result: null, miniResult: null, cloudResult: null, error: '', context: [], savedNote: false },
        ]);
        setDraft('');
        void runGuidanceExplain(trimmed, guidance.query, id);
        return;
      }
    }
    const context = followUpContext(messages, mode);
    const id = nextId.current++;
    setMessages((old) => [
      ...old,
      { id, kind: mode, question: trimmed, state: 'running', partial: '', result: null, miniResult: null, cloudResult: null, error: '', context, savedNote: false },
    ]);
    setDraft('');
    if (mode === 'knowledge') {
      if (!ai) return;
      void runKnowledge(trimmed, context, id);
    } else if (mode === 'cloud') {
      if (!resolvedCloud.target) return;
      void runCloud(resolvedCloud.target, trimmed, context, id);
    } else {
      void runHelp(trimmed, context, id);
    }
  }

  function handleSend(event: React.FormEvent) {
    event.preventDefault();
    submitDraft();
  }

  function handleStop() {
    cancelled.current = true;
    epoch.current++;
    const run = active.current;
    if (run) {
      if (run.kind === 'knowledge') void client.cancelAsk(workspaceId, run.id).catch(() => {});
      else if (run.kind === 'cloud' && run.capability) void client.providersStreamCancel(workspaceId, run.id, run.capability).catch(() => {});
      else void client.miniCancel(run.id).catch(() => {});
    }
    setMessages((old) => old.map((m) => (m.state === 'running' ? { ...m, state: 'stopped', partial: '' } : m)));
    setStatusText('Answer stopped.');
    setBusy(false);
  }

  function handleRetry(message: ChatMessage) {
    const id = nextId.current++;
    setMessages((old) => [
      ...old,
      { id, kind: message.kind, question: message.question, state: 'running', partial: '', result: null, miniResult: null, cloudResult: null, error: '', context: message.context, savedNote: false },
    ]);
    if (message.kind === 'knowledge') void runKnowledge(message.question, message.context, id);
    else if (message.kind === 'cloud') {
      if (resolvedCloud.target) void runCloud(resolvedCloud.target, message.question, message.context, id);
    } else void runHelp(message.question, message.context, id);
  }

  function handleNewConversation() {
    if (busy) handleStop();
    epoch.current++;
    setMessages([]);
    setNotice('');
    setStatusText('New conversation started. The previous one was discarded.');
  }

  async function handleSaveNote(message: ChatMessage) {
    if (savingId !== null) return;
    const answer =
      message.kind === 'knowledge'
        ? message.result?.answer
        : message.kind === 'cloud'
          ? message.cloudResult?.answer
          : message.miniResult?.answer;
    if (!answer) return;
    setSavingId(message.id);
    setNotice('');
    try {
      const title = message.question.length > 120 ? message.question.slice(0, 117) + '…' : message.question;
      const body =
        message.kind === 'knowledge'
          ? answer + (message.result && message.result.citations.length
            ? `\n\nSources: ${message.result.citations.map((c) => c.title).join(', ')}`
            : '')
          : message.kind === 'cloud' && message.cloudResult
            ? answer + `\n\nFrom ${message.cloudResult.provider} / ${message.cloudResult.model} via Cloud chat (not workspace evidence).`
            : answer + '\n\nFrom ANANSI Mini (help answer, not workspace evidence).';
      await client.createMemory(
        workspaceId,
        { title, body, privacy: 'private', confidence: null, eventDate: null, validFrom: null, validUntil: null, sourceReferences: [] },
        'note',
      );
      patchMessage(message.id, { savedNote: true });
      setNotice('Saved to My knowledge as a note.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not save the note.');
    } finally {
      setSavingId(null);
    }
  }

  async function handleChooseTarget(provider: string, model: string) {
    if (cloudChooseBusy) return;
    setCloudChooseBusy(true);
    setCloudChooseError('');
    try {
      await client.providersCloudTargetSet(workspaceId, { provider, model });
      setShowTargetChooser(false);
      await refreshCloudStatus();
    } catch (err) {
      setCloudChooseError(err instanceof Error ? err.message : 'Could not set the Cloud Chat target.');
    } finally {
      setCloudChooseBusy(false);
    }
  }

  const noAi = !resolving && !ai;
  const miniUnavailable = !miniResolving && mini?.state === 'unavailable';
  // OP-W02: in help mode the composer stays usable once the Mini
  // status is known, even when Mini is unavailable — deterministic
  // guidance (navigation, model, capability explanations) needs no
  // inference. General questions still reach the backend, which
  // refuses before any spawn when assets are missing or tampered;
  // the engine-restart path (a stopped engine restarts on send) is
  // preserved because the backend stays the source of truth.
  // Knowledge mode is unchanged: no model means no answers.
  // Cloud mode needs a validated target: no saved target, no
  // configured provider, no stored credential, or a stale saved
  // target all keep the composer disabled with the reason shown.
  const cannotAnswer =
    mode === 'knowledge' ? noAi || resolving : mode === 'cloud' ? cloudLoading || !resolvedCloud.target : miniResolving;

  if (setupOpen) {
    return (
      <div className="chat-view" aria-label="Chat">
        <OpenRouterSetup
          client={client}
          workspaceId={workspaceId}
          onClose={() => setSetupOpen(false)}
          onCloudChat={() => {
            setSetupOpen(false);
            setMode('cloud');
            void refreshCloudStatus();
          }}
        />
      </div>
    );
  }

  return (
    <div className="chat-view" aria-label="Chat">
      <section className="card chat-white" aria-labelledby="chat-title">
        <h2 id="chat-title">Chat</h2>

        <div role="radiogroup" aria-label="What Chat answers from" className="chat-modes">
          <label>
            <input
              type="radio"
              name="chat-mode"
              checked={mode === 'help'}
              onChange={() => setMode('help')}
            />
            ANANSI help
          </label>
          <label>
            <input
              type="radio"
              name="chat-mode"
              checked={mode === 'knowledge'}
              onChange={() => setMode('knowledge')}
            />
            My knowledge
          </label>
          <label>
            <input
              type="radio"
              name="chat-mode"
              checked={mode === 'cloud'}
              onChange={() => setMode('cloud')}
            />
            Cloud chat
          </label>
        </div>
        <p className="help">
          {mode === 'help'
            ? 'Help with ANANSI and general questions, from ANANSI Mini on this computer. Help answers never use your saved knowledge and show no sources.'
            : mode === 'cloud'
              ? 'General questions answered by the cloud model you chose in setup. Your messages go to that provider. Cloud answers never use your saved knowledge and show no sources.'
              : 'Answers from your saved knowledge only, with sources. Ask questions about what you have saved.'}
        </p>
        <p role="status" aria-live="polite" className="help">
          {mode === 'knowledge'
            ? resolving
              ? 'Checking for a local AI model…'
              : ai
                ? <>Using <strong>{ai.model}</strong> — on this computer{ai.source === 'detected' ? ' (detected installed model)' : ''}. <button type="button" className="text-button" onClick={() => onNavigate('settings')}>Change AI setup</button></>
                : 'No local AI model is available for Chat.'
            : mode === 'cloud'
              ? cloudLoading
                ? 'Checking Cloud Chat setup…'
                : resolvedCloud.target
                  ? <>Using <strong>{resolvedCloud.target.displayName} / {resolvedCloud.target.model}</strong> — your messages go to {resolvedCloud.target.displayName}. {resolvedCloud.target.cost !== 'free' ? `Each message authorizes up to ${CLOUD_CHAT_PERMIT_TOKENS.toLocaleString()} estimated tokens, with the Zero-Cost Lock off for that message only.` : 'Free model — the Zero-Cost Lock stays on and no spending is authorized.'} <button type="button" className="text-button" onClick={() => setShowTargetChooser(true)}>Choose a different target</button></>
                  : (resolvedCloud.reason || 'No cloud model is chosen yet.')
              : miniResolving
                ? 'Checking ANANSI Mini…'
                : mini?.state === 'ready'
                  ? 'Using ANANSI Mini — on this computer, offline.'
                  : mini?.state === 'not-started'
                    ? 'ANANSI Mini is ready. Send a message to start it — it runs on this computer, offline.'
                    : (mini?.reason ?? 'ANANSI Mini is unavailable.')}
        </p>
        {keyWarning && (
          <div role="alert" className="chat-empty">
            <p>That message looked like an API key, so it was not sent anywhere. Keys never go in the chat box — they go straight into your operating system&rsquo;s credential store through the setup flow.</p>
            <div className="actions">
              <button type="button" onClick={() => setSetupOpen(true)}>Open OpenRouter setup</button>
              <button type="button" className="secondary" onClick={() => setKeyWarning(false)}>Dismiss</button>
            </div>
          </div>
        )}
        {notice && <p role="status" className="notice">{notice}</p>}
        <p role="status" aria-live="polite" className="help">{statusText}</p>

        {mode === 'help' && miniUnavailable && (
          <div className="chat-empty" role="status">
            <p>{mini?.reason ?? 'ANANSI Mini is unavailable.'}</p>
            <div className="actions">
              <button type="button" onClick={() => void refreshMiniStatus()} disabled={miniResolving}>Check again</button>
              <button type="button" className="secondary" onClick={() => onNavigate('settings')}>Open AI setup</button>
            </div>
            <p>You can still ask what something in ANANSI does, ask which model you are using, or ask to open a screen — those answers come from the built-in guide and need no model. You can also switch to My knowledge above if a local model is set up.</p>
          </div>
        )}
        {mode === 'knowledge' && noAi && !emptyDismissed && (
          <div className="chat-empty" role="status">
            <p>
              Chat needs a local AI model to answer from your knowledge. A
              cloud provider you connected powers Create tasks and Cloud chat,
              but My knowledge answers come from a model on this computer.
            </p>
            <div className="actions">
              <button type="button" onClick={() => onNavigate('settings')}>Set up AI</button>
              <button type="button" className="secondary" onClick={() => setMode('cloud')}>Switch to Cloud chat</button>
              <button type="button" className="secondary" onClick={() => setEmptyDismissed(true)}>Decide later</button>
            </div>
            <p>You can still use the rest of ANANSI. Chat stays available here once a local model is set up.</p>
          </div>
        )}
        {mode === 'knowledge' && noAi && emptyDismissed && (
          <p className="help">Chat needs a local AI model. <button type="button" className="text-button" onClick={() => onNavigate('settings')}>Set up AI</button></p>
        )}
        {mode === 'cloud' && cloudError && (
          <div className="chat-empty" role="alert">
            <p>{cloudError}</p>
            <div className="actions">
              <button type="button" onClick={() => void refreshCloudStatus()} disabled={cloudLoading}>Check again</button>
            </div>
          </div>
        )}
        {mode === 'cloud' && !cloudLoading && !cloudError && !resolvedCloud.target && (
          <div className="chat-empty" role="status">
            <p>{resolvedCloud.reason || 'No cloud model is chosen yet.'}</p>
            <div className="actions">
              <button type="button" onClick={() => setSetupOpen(true)}>Set up OpenRouter</button>
              <button type="button" className="secondary" onClick={() => void refreshCloudStatus()}>Check again</button>
            </div>
            <p>Cloud chat uses a provider you set up with your own API key. Your messages go to that provider; nothing is sent until you choose a model and send a message.</p>
          </div>
        )}
        {mode === 'cloud' && showTargetChooser && cloudStatus && (
          <div className="chat-empty">
            <h3>Choose a Cloud Chat target</h3>
            {cloudChooseError && <p role="alert" className="error">{cloudChooseError}</p>}
            {cloudStatus.providers.filter((p) => p.enabled && p.credentialStored && p.models.length > 0).length === 0 && (
              <p>No configured provider with a stored credential is available. Set up OpenRouter to add one.</p>
            )}
            {cloudStatus.providers
              .filter((p) => p.enabled && p.credentialStored)
              .flatMap((p) => p.models.map((m) => ({ provider: p, model: m })) )
              .map(({ provider, model }) => (
                <div className="actions" key={`${provider.provider}/${model.id}`}>
                  <button
                    type="button"
                    className="secondary"
                    disabled={cloudChooseBusy}
                    onClick={() => void handleChooseTarget(provider.provider, model.id)}
                  >
                    Use {provider.displayName} / {model.id} ({model.cost})
                  </button>
                </div>
              ))}
            <div className="actions">
              <button type="button" className="secondary" onClick={() => setShowTargetChooser(false)}>Cancel</button>
            </div>
          </div>
        )}

        <ol className="chat-timeline" aria-label="Conversation" ref={timelineRef} onScroll={handleTimelineScroll} tabIndex={0}>
          {messages.map((message) => (
            <li key={message.id} className="chat-turn">
              <p className="chat-question"><strong>You:</strong> {message.question}</p>
              {message.state === 'running' && (
                <section aria-label="Streaming answer">
                  <h3>{message.kind === 'help' ? 'ANANSI Mini is answering' : message.kind === 'cloud' ? 'Cloud chat is answering' : 'Generating answer'}</h3>
                  {message.partial ? <p>{message.partial}</p> : <p role="status">{message.kind === 'help' ? 'Asking ANANSI Mini…' : message.kind === 'cloud' ? 'Sending to the cloud provider…' : 'Compiling context from your workspace and asking the local AI…'}</p>}
                </section>
              )}
              {message.state === 'done' && message.kind === 'knowledge' && message.result && (
                <>
                  <AnswerView result={message.result} manifestId={`compiled-prompt-${message.id}`} />
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={message.savedNote || savingId !== null}
                      onClick={() => void handleSaveNote(message)}
                    >
                      {message.savedNote ? 'Saved to My knowledge' : 'Save as note'}
                    </button>
                  </div>
                </>
              )}
              {message.state === 'done' && message.kind === 'help' && message.miniResult && !message.deterministic && (
                <>
                  <section className="chat-mini-answer" aria-label="ANANSI Mini answer">
                    <h3>ANANSI Mini</h3>
                    <p>{message.miniResult.answer}</p>
                    <p className="help">Answered by ANANSI Mini, on this computer. Help answers use the built-in guide and general knowledge — never your saved knowledge, and never with sources.</p>
                  </section>
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={message.savedNote || savingId !== null}
                      onClick={() => void handleSaveNote(message)}
                    >
                      {message.savedNote ? 'Saved to My knowledge' : 'Save as note'}
                    </button>
                  </div>
                </>
              )}
              {message.state === 'done' && message.kind === 'cloud' && message.cloudResult && (
                <>
                  <section className="chat-mini-answer" aria-label="Cloud chat answer">
                    <h3>Cloud chat</h3>
                    <p>{message.cloudResult.answer}</p>
                    <p className="help">Answered by {message.cloudResult.provider} / {message.cloudResult.model}. Your message went to that provider. Cloud answers use no saved knowledge and show no sources.</p>
                  </section>
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={message.savedNote || savingId !== null}
                      onClick={() => void handleSaveNote(message)}
                    >
                      {message.savedNote ? 'Saved to My knowledge' : 'Save as note'}
                    </button>
                  </div>
                </>
              )}
              {message.state === 'done' && message.deterministic && message.miniResult && (
                <section className="chat-mini-answer" aria-label="ANANSI guidance answer">
                  <h3>ANANSI guidance</h3>
                  {message.miniResult.answer.split('\n\n').map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                  <p className="help">Answered directly from ANANSI’s built-in guide and the current setup, without the model. No message was sent anywhere.</p>
                  {message.guidanceView && (
                    <div className="actions">
                      <button type="button" className="secondary" onClick={() => onNavigate(message.guidanceView!)}>Open this screen</button>
                    </div>
                  )}
                </section>
              )}
              {message.state === 'stopped' && (
                <div role="status">
                  <p>Answer stopped before it finished. Nothing from the partial answer was kept.</p>
                  <div className="actions">
                    <button type="button" className="secondary" disabled={busy} onClick={() => handleRetry(message)}>Retry</button>
                  </div>
                </div>
              )}
              {message.state === 'failed' && (
                <div role="alert">
                  <p className="error">{message.kind === 'knowledge' ? explainError(message.error) : message.error}</p>
                  {message.kind === 'knowledge' && <p className="help">Details: {message.error}</p>}
                  <div className="actions">
                    <button type="button" className="secondary" disabled={busy} onClick={() => handleRetry(message)}>Retry</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
        {showJump && (
          <div className="actions">
            <button type="button" className="secondary" onClick={jumpToLatest}>Jump to latest</button>
          </div>
        )}
        {!messages.length && !cannotAnswer && (
          <p className="help">{mode === 'help' ? 'No messages yet. Say hello, or ask how something in ANANSI works.' : mode === 'cloud' ? 'No messages yet. Ask a general question — it goes to the cloud model shown above.' : 'No messages yet. Ask about something you saved — for example, a decision in your notes.'}</p>
        )}

        <form onSubmit={handleSend}>
          <label htmlFor="chat-composer">Your message</label>
          <textarea
            id="chat-composer"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // IME-safe Enter: never send while a composition is in
              // progress (isComposing, or the 229 composition key code).
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submitDraft();
              }
            }}
            rows={3}
            maxLength={500}
            disabled={busy || cannotAnswer}
            placeholder={mode === 'help' ? 'Ask ANANSI Mini for help, or ask a general question…' : mode === 'cloud' ? 'Ask Cloud chat — your message goes to the provider above…' : 'Ask about your saved knowledge…'}
            autoComplete="off"
          />
          <p className="help">{draft.length}/500 characters. Enter sends, Shift+Enter adds a new line.</p>
          <div className="actions">
            <button type="submit" disabled={busy || cannotAnswer || !draft.trim()}>Send</button>
            {busy && (
              <button type="button" className="secondary" onClick={handleStop}>Stop</button>
            )}
            <button type="button" className="secondary" disabled={!messages.length && !busy} onClick={handleNewConversation}>
              Start a new conversation (discards this one)
            </button>
          </div>
        </form>

        <details>
          <summary>How conversations are kept</summary>
          <p>
            Conversations stay in this tab only. They are not saved, not
            included in backups, and not restored after restart, reload, or
            leaving Chat. Closing this tab discards them. To keep an answer,
            use “Save as note” on it: the note is saved in My knowledge,
            backed up with the workspace, and can be used as evidence for
            future answers. Chat never creates knowledge on its own. This
            applies to ANANSI help, My knowledge, and Cloud chat answers.
          </p>
        </details>
      </section>
    </div>
  );
}
