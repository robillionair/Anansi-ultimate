import { useEffect, useRef, useState } from 'react';
import type { AskResponse, Client, ConversationTurn, LocalAiChoice } from '@anansi/contracts';
import { AnswerView } from './AnswerView';
import { suggestInstalledChoice } from './LocalAiSetup';
import type { View } from './Navigation';

export const CHAT_EMBEDDING_MODEL = 'all-minilm:22m';
const MAX_TURNS = 3;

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

/// Build the bounded follow-up context: the last completed answers only.
/// Stopped, failed, offline, and insufficient-evidence attempts contribute
/// nothing — only real answers are conversation content.
export function followUpContext(messages: ChatMessage[]): ConversationTurn[] {
  const answered = messages.filter(
    (m) => m.state === 'done' && m.result?.status === 'answered',
  );
  return answered.slice(-MAX_TURNS).map((m) => ({ question: m.question, answer: m.result!.answer }));
}

export type ChatMessage = {
  id: number;
  question: string;
  state: 'running' | 'done' | 'stopped' | 'failed';
  partial: string;
  result: AskResponse | null;
  error: string;
  context: ConversationTurn[];
  savedNote: boolean;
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
  const [ai, setAi] = useState<ResolvedAi | null>(null);
  const [resolving, setResolving] = useState(true);
  const [emptyDismissed, setEmptyDismissed] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [notice, setNotice] = useState('');
  const [savingId, setSavingId] = useState<number | null>(null);
  const nextId = useRef(1);
  const epoch = useRef(0);
  const active = useRef<string | null>(null);
  const cancelled = useRef(false);

  // Resolve the AI once on mount: the saved choice needs no probing; only
  // when nothing is saved do we inspect installed runtimes/models.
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

  // Leaving Chat cancels backend work; the timeline itself is tab memory
  // only and is discarded with the component (see the policy below).
  useEffect(
    () => () => {
      cancelled.current = true;
      const id = active.current;
      if (id) void client.forgetAsk(workspaceId, id).catch(() => {});
    },
    [client, workspaceId],
  );

  function patchMessage(id: number, patch: Partial<ChatMessage>) {
    setMessages((old) => old.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  async function runQuestion(question: string, context: ConversationTurn[], id: number) {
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
      active.current = opened.id;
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
      if (active.current === runId) active.current = null;
      if (runId) await client.forgetAsk(workspaceId, runId).catch(() => {});
      if (epoch.current === myEpoch) setBusy(false);
    }
  }

  function submitDraft() {
    const trimmed = draft.trim();
    if (!trimmed || busy || !ai) return;
    const context = followUpContext(messages);
    const id = nextId.current++;
    setMessages((old) => [
      ...old,
      { id, question: trimmed, state: 'running', partial: '', result: null, error: '', context, savedNote: false },
    ]);
    setDraft('');
    void runQuestion(trimmed, context, id);
  }

  function handleSend(event: React.FormEvent) {
    event.preventDefault();
    submitDraft();
  }

  function handleStop() {
    cancelled.current = true;
    epoch.current++;
    const id = active.current;
    if (id) void client.cancelAsk(workspaceId, id).catch(() => {});
    setMessages((old) => old.map((m) => (m.state === 'running' ? { ...m, state: 'stopped', partial: '' } : m)));
    setStatusText('Answer stopped.');
    setBusy(false);
  }

  function handleRetry(message: ChatMessage) {
    const id = nextId.current++;
    setMessages((old) => [
      ...old,
      { id, question: message.question, state: 'running', partial: '', result: null, error: '', context: message.context, savedNote: false },
    ]);
    void runQuestion(message.question, message.context, id);
  }

  function handleNewConversation() {
    if (busy) handleStop();
    epoch.current++;
    setMessages([]);
    setNotice('');
    setStatusText('New conversation started. The previous one was discarded.');
  }

  async function handleSaveNote(message: ChatMessage) {
    if (!message.result || savingId !== null) return;
    setSavingId(message.id);
    setNotice('');
    try {
      const title = message.question.length > 120 ? message.question.slice(0, 117) + '…' : message.question;
      const sources = message.result.citations.map((c) => c.title).join(', ');
      const body =
        message.result.answer + (sources ? `\n\nSources: ${sources}` : '');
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

  const noAi = !resolving && !ai;
  return (
    <div className="chat-view" aria-label="Chat">
      <section className="card" aria-labelledby="chat-title">
        <h2 id="chat-title">Chat</h2>
        <p>
          Ask questions about what you have saved. Answers use only your
          workspace evidence, and every answer shows its sources.
        </p>
        <p role="status" aria-live="polite" className="help">
          {resolving
            ? 'Checking for a local AI model…'
            : ai
              ? <>Using <strong>{ai.model}</strong> — on this computer{ai.source === 'detected' ? ' (detected installed model)' : ''}. <button type="button" className="text-button" onClick={() => onNavigate('settings')}>Change AI setup</button></>
              : 'No local AI model is available for Chat.'}
        </p>
        {notice && <p role="status" className="notice">{notice}</p>}
        <p role="status" aria-live="polite" className="help">{statusText}</p>

        {noAi && !emptyDismissed && (
          <div className="chat-empty" role="status">
            <p>
              Chat needs a local AI model to answer from your knowledge. A
              cloud provider you connected powers Create tasks, but Chat
              answers from a model on this computer.
            </p>
            <div className="actions">
              <button type="button" onClick={() => onNavigate('settings')}>Set up AI</button>
              <button type="button" className="secondary" onClick={() => setEmptyDismissed(true)}>Decide later</button>
            </div>
            <p>You can still use the rest of ANANSI. Chat stays available here once a local model is set up.</p>
          </div>
        )}
        {noAi && emptyDismissed && (
          <p className="help">Chat needs a local AI model. <button type="button" className="text-button" onClick={() => onNavigate('settings')}>Set up AI</button></p>
        )}

        <ol className="chat-timeline" aria-label="Conversation">
          {messages.map((message) => (
            <li key={message.id} className="chat-turn">
              <p className="chat-question"><strong>You:</strong> {message.question}</p>
              {message.state === 'running' && (
                <section aria-label="Streaming answer">
                  <h3>Generating answer</h3>
                  {message.partial ? <p>{message.partial}</p> : <p role="status">Compiling context from your workspace and asking the local AI…</p>}
                </section>
              )}
              {message.state === 'done' && message.result && (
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
                  <p className="error">{explainError(message.error)}</p>
                  <p className="help">Details: {message.error}</p>
                  <div className="actions">
                    <button type="button" className="secondary" disabled={busy} onClick={() => handleRetry(message)}>Retry</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
        {!messages.length && !noAi && (
          <p className="help">No messages yet. Ask about something you saved — for example, a decision in your notes.</p>
        )}

        <form onSubmit={handleSend}>
          <label htmlFor="chat-composer">Your message</label>
          <textarea
            id="chat-composer"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submitDraft();
              }
            }}
            rows={3}
            maxLength={500}
            disabled={busy || noAi}
            placeholder="Ask about your saved knowledge…"
            autoComplete="off"
          />
          <p className="help">{draft.length}/500 characters. Enter sends, Shift+Enter adds a new line.</p>
          <div className="actions">
            <button type="submit" disabled={busy || noAi || !draft.trim()}>Send</button>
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
            future answers. Chat never creates knowledge on its own.
          </p>
        </details>
      </section>
    </div>
  );
}
