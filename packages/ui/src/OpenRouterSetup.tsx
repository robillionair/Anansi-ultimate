import { useEffect, useRef, useState } from 'react';
import type { Client, ProviderModelEntry, RuntimeProvider } from '@anansi/contracts';
import {
  CLOUD_TEST_MAX_OUTPUT_TOKENS,
  CLOUD_TEST_PERMIT_TOKENS,
  CLOUD_TEST_PROMPT,
  OPENROUTER_ID,
  buildExpectedTarget,
  costClassFor,
  visibleModels,
  type CostPreference,
} from './cloudChat';
import { pricingLabel } from './pricing';

/// Guided OpenRouter setup (operator Checkpoint 2): a
/// deterministic state machine rendered as fixed steps. Mini
/// never speaks inside this flow and no model text can advance
/// it — every transition is the person's explicit click, or the
/// completion of a backend call the click started.
///
/// States: explain → preference → credential → fetching →
/// choose → review → done. Cancel is reachable from every step
/// and abandons the draft without saving; a stored-but-unsaved
/// key is removed best-effort (the guarded remove refuses if
/// the reference is in use, and the orphan listing in Settings
/// is the fallback). Setup makes no inference calls: the only
/// provider traffic before the test is the models list, and the
/// test itself is a separate explicit action on the same
/// approval-bound stream path Cloud Chat uses.

export type SetupStep = 'explain' | 'preference' | 'credential' | 'fetching' | 'choose' | 'review' | 'done';

export function OpenRouterSetup({
  client,
  workspaceId,
  onClose,
  onCloudChat,
}: {
  client: Client;
  workspaceId: string;
  onClose: () => void;
  onCloudChat: (target: { provider: string; model: string }) => void;
}) {
  const [step, setStep] = useState<SetupStep>('explain');
  const [preference, setPreference] = useState<CostPreference>('free');
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [reference, setReference] = useState<string | null>(null);
  const [credentialStored, setCredentialStored] = useState(false);
  const [credentialBusy, setCredentialBusy] = useState(false);
  const [credentialError, setCredentialError] = useState('');
  const [credentialRefused, setCredentialRefused] = useState(false);
  const [models, setModels] = useState<ProviderModelEntry[] | null>(null);
  const [modelsError, setModelsError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedModel, setSavedModel] = useState<ProviderModelEntry | null>(null);
  const [targetWarning, setTargetWarning] = useState(false);
  const [testState, setTestState] = useState<'idle' | 'running' | 'done' | 'failed' | 'stopped'>('idle');
  const [testText, setTestText] = useState('');
  const [testError, setTestError] = useState('');
  const modelsSeq = useRef(0);
  const testEpoch = useRef(0);
  const testRun = useRef<{ runId: string; capability: string } | null>(null);
  // Ref mirror for the unmount cleanup: a stored-but-unsaved key
  // is removed when the flow is abandoned by any path.
  const draftRef = useRef({ reference: null as string | null, stored: false, saved: false, cleaned: false });
  draftRef.current = { reference, stored: credentialStored, saved: savedModel !== null, cleaned: draftRef.current.cleaned };

  // The catalog supplies OpenRouter's official endpoint; it is
  // never hardcoded in this flow.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const catalog = await client.providersCatalog();
        if (!live) return;
        const entry = catalog.providers.find((e) => e.id === OPENROUTER_ID);
        if (entry?.baseUrl) setBaseUrl(entry.baseUrl);
        else setCatalogError('OpenRouter is not in the provider catalog in this version.');
      } catch {
        if (live) setCatalogError('The provider catalog could not be read.');
      }
    })();
    return () => {
      live = false;
    };
  }, [client]);

  // Abandoning the flow (any path) removes a stored-but-unsaved
  // key, once, best-effort. A saved configuration is untouched.
  useEffect(
    () => () => {
      const draft = draftRef.current;
      if (draft.cleaned || !draft.stored || draft.saved || !draft.reference) return;
      draft.cleaned = true;
      const run = testRun.current;
      if (run) void client.providersStreamCancel(workspaceId, run.runId, run.capability).catch(() => {});
      void client.providersCredentialRemove(workspaceId, OPENROUTER_ID, draft.reference).catch(() => {});
    },
    [client, workspaceId],
  );

  async function handleEnterKey() {
    if (credentialBusy) return;
    setCredentialBusy(true);
    setCredentialError('');
    setCredentialRefused(false);
    try {
      // Mint once and reuse the reference across retries: a
      // cancelled prompt must not mint a second orphan.
      let ref = reference;
      if (!ref) {
        const minted = await client.providersCredentialReference(workspaceId, OPENROUTER_ID);
        ref = minted.reference;
        setReference(ref);
      }
      await client.providersCredentialSet(workspaceId, OPENROUTER_ID, ref);
      setCredentialStored(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not store the credential.';
      if (message.includes('Owner authorization')) setCredentialRefused(true);
      else setCredentialError(message);
    } finally {
      setCredentialBusy(false);
    }
  }

  async function fetchModels() {
    if (!baseUrl || !reference) return;
    const seq = ++modelsSeq.current;
    setStep('fetching');
    setModelsError('');
    try {
      const listed = await client.providersModelsList(workspaceId, OPENROUTER_ID, {
        baseUrl,
        credentialReference: reference,
      });
      if (seq !== modelsSeq.current) return;
      setModels(listed.models);
      setSelectedId(null);
      setStep('choose');
    } catch (err) {
      if (seq !== modelsSeq.current) return;
      setModelsError(err instanceof Error ? err.message : 'Could not list models.');
      setStep('choose');
    }
  }

  function handleCancel() {
    const draft = draftRef.current;
    if (!draft.cleaned && draft.stored && !draft.saved && draft.reference) {
      draft.cleaned = true;
      void client.providersCredentialRemove(workspaceId, OPENROUTER_ID, draft.reference).catch(() => {});
    }
    onClose();
  }

  async function handleSave() {
    const chosen = models?.find((m) => m.id === selectedId);
    if (!chosen || !baseUrl || !reference || saveBusy) return;
    setSaveBusy(true);
    setSaveError('');
    const entry: RuntimeProvider = {
      config: {
        provider: OPENROUTER_ID,
        baseUrl,
        credential: { provider: OPENROUTER_ID, reference },
        enabled: true,
        customEndpoint: false,
        allowInsecureCustom: false,
      },
      locality: 'cloud',
      models: [
        {
          id: chosen.id,
          provider: OPENROUTER_ID,
          capabilities: {
            chat: true,
            streaming: true,
            vision: false,
            coding: true,
            deepReasoning: false,
            embeddings: false,
          },
          contextWindow: 8192,
          cost: costClassFor(chosen),
          speed: 'balanced',
        },
      ],
    };
    try {
      await client.providersConfigureAdd(workspaceId, entry);
      setSavedModel(chosen);
      try {
        await client.providersCloudTargetSet(workspaceId, { provider: OPENROUTER_ID, model: chosen.id });
        setTargetWarning(false);
      } catch {
        // The configuration IS saved; only the Cloud Chat target
        // could not be set. Say so, and offer a retry — never
        // report the whole save as failed.
        setTargetWarning(true);
      }
      setStep('done');
    } catch (err) {
      setSaveError(
        (err instanceof Error ? err.message : 'Could not save the configuration.') +
          ' Your previous configuration is unchanged.',
      );
    } finally {
      setSaveBusy(false);
    }
  }

  async function handleRetryTarget() {
    if (!savedModel) return;
    try {
      await client.providersCloudTargetSet(workspaceId, { provider: OPENROUTER_ID, model: savedModel.id });
      setTargetWarning(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not set the Cloud Chat target.');
    }
  }

  async function runTest() {
    if (!savedModel || !baseUrl || testState === 'running') return;
    const myEpoch = ++testEpoch.current;
    const cost = costClassFor(savedModel);
    setTestState('running');
    setTestText('');
    setTestError('');
    try {
      let permitId: string | undefined;
      if (cost !== 'free') {
        // Paid/unknown test: a fresh single-use permit with a
        // stated cap, for this one test only. Setup itself never
        // authorized spend; this click does, for this dispatch.
        const permit = await client.providersAuthorize(
          workspaceId,
          OPENROUTER_ID,
          savedModel.id,
          CLOUD_TEST_PERMIT_TOKENS,
          cost === 'unknown',
        );
        if (testEpoch.current !== myEpoch) return;
        permitId = permit.permitId;
      }
      const started = await client.providersStreamStart(
        workspaceId,
        {
          model: savedModel.id,
          messages: [{ role: 'user', segments: [{ text: CLOUD_TEST_PROMPT, privacy: 'standard' }] }],
          maxOutputTokens: CLOUD_TEST_MAX_OUTPUT_TOKENS,
        },
        {
          mode: 'chooseModel',
          zeroCostLock: cost === 'free',
          chosen: [OPENROUTER_ID, savedModel.id],
          ...(permitId ? { permitId } : {}),
          expectedTarget: buildExpectedTarget({
            provider: OPENROUTER_ID,
            model: savedModel.id,
            displayName: 'OpenRouter',
            endpoint: baseUrl,
            locality: 'cloud',
            cost,
          }),
        },
      );
      if (testEpoch.current !== myEpoch) {
        await client.providersStreamCancel(workspaceId, started.runId, started.capability).catch(() => {});
        return;
      }
      testRun.current = { runId: started.runId, capability: started.capability };
      let text = '';
      for (;;) {
        const poll = await client.providersStreamPoll(workspaceId, started.runId, started.capability);
        if (testEpoch.current !== myEpoch) return;
        for (const ev of poll.events) {
          if (ev.kind === 'token' && ev.text) {
            text += ev.text;
            if (testEpoch.current === myEpoch) setTestText(text);
          } else if (ev.kind === 'error') {
            throw new Error(ev.message ?? `The test failed (${ev.code ?? 'error'}).`);
          }
        }
        if (poll.done) break;
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      if (testEpoch.current === myEpoch) {
        testRun.current = null;
        setTestState('done');
      }
    } catch (err) {
      if (testEpoch.current === myEpoch) {
        testRun.current = null;
        setTestState('failed');
        setTestError(err instanceof Error ? err.message : 'The test message failed.');
      }
    }
  }

  function handleStopTest() {
    testEpoch.current++;
    const run = testRun.current;
    testRun.current = null;
    if (run) void client.providersStreamCancel(workspaceId, run.runId, run.capability).catch(() => {});
    setTestState('stopped');
    setTestText('');
  }

  const { visible, hiddenUnknown } = visibleModels(models ?? [], preference);
  const selected = models?.find((m) => m.id === selectedId) ?? null;

  return (
    <section className="card chat-white" aria-label="Set up OpenRouter">
      <h2>Set up OpenRouter</h2>

      {step === 'explain' && (
        <>
          <p>
            OpenRouter gives ANANSI access to many AI models through one service. You bring your own
            OpenRouter API key, choose a model, and ANANSI uses it for Cloud chat. Your messages go
            to OpenRouter when you use Cloud chat — never for ANANSI help or My knowledge answers.
          </p>
          <p>
            Setup makes no inference calls: it stores your key, lists the models OpenRouter offers
            right now, and saves only the configuration you review and confirm. Provider API billing
            is separate from any ChatGPT subscription; this setup never asks for a ChatGPT login.
          </p>
          {catalogError && <p role="alert" className="error">{catalogError}</p>}
          <div className="actions">
            <button type="button" disabled={!baseUrl} onClick={() => setStep('preference')}>Continue</button>
            <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
          </div>
        </>
      )}

      {step === 'preference' && (
        <>
          <fieldset>
            <legend>Which models may ANANSI use?</legend>
            <label>
              <input type="radio" name="setup-cost" checked={preference === 'free'} onChange={() => setPreference('free')} />
              Free models only
            </label>
            <p className="help">Only models OpenRouter currently reports as free (no charge for input or output) are offered. This is the default, and setup never authorizes spending.</p>
            <label>
              <input type="radio" name="setup-cost" checked={preference === 'paid'} onChange={() => setPreference('paid')} />
              Paid models allowed
            </label>
            <p className="help">Paid and unknown-priced models are offered too. Choosing a paid model here still authorizes no spending — each paid use needs its own explicit approval.</p>
          </fieldset>
          <div className="actions">
            <button type="button" onClick={() => setStep('credential')}>Continue</button>
            <button type="button" className="secondary" onClick={() => setStep('explain')}>Back</button>
            <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
          </div>
        </>
      )}

      {step === 'credential' && (
        <>
          <p>
            Your OpenRouter API key goes straight into your operating system&rsquo;s credential store
            through a secure prompt from the desktop app. It is never typed here, never shown in
            this window, and never sent to a model.
          </p>
          {credentialRefused && (
            <div role="alert">
              <p>Browsers cannot enter API keys. Finish this setup in the ANANSI desktop app, where the secure prompt can open. Nothing has been saved.</p>
              <div className="actions">
                <button type="button" className="secondary" onClick={handleCancel}>Close setup</button>
              </div>
            </div>
          )}
          {!credentialRefused && (
            <>
              {credentialError && <p role="alert" className="error">{credentialError}</p>}
              {credentialStored ? (
                <p role="status">Key stored in your operating system&rsquo;s credential store.</p>
              ) : (
                <p className="help">Choose “Enter API key” and paste the key into the secure prompt that opens. You can cancel the prompt without saving anything.</p>
              )}
              <div className="actions">
                {credentialStored ? (
                  <button type="button" onClick={() => void fetchModels()}>Continue</button>
                ) : (
                  <button type="button" disabled={credentialBusy} onClick={() => void handleEnterKey()}>
                    {credentialBusy ? 'Waiting for the secure prompt…' : reference ? 'Enter API key again' : 'Enter API key'}
                  </button>
                )}
                <button type="button" className="secondary" onClick={() => setStep('preference')}>Back</button>
                <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
              </div>
            </>
          )}
        </>
      )}

      {step === 'fetching' && (
        <>
          <p role="status">Listing the models OpenRouter offers right now…</p>
          <p className="help">This lists models only. It sends no prompt and generates nothing.</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
          </div>
        </>
      )}

      {step === 'choose' && (
        <>
          {modelsError && (
            <div role="alert">
              <p className="error">{modelsError}</p>
              <div className="actions">
                <button type="button" onClick={() => void fetchModels()}>Try again</button>
                <button type="button" className="secondary" onClick={() => setStep('credential')}>Back</button>
                <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
              </div>
            </div>
          )}
          {!modelsError && models !== null && (
            <>
              {models.length === 0 && (
                <p role="status">OpenRouter returned no models. Try again, or check the key in the desktop app.</p>
              )}
              {models.length > 0 && visible.length === 0 && (
                <p role="status">
                  No free models were returned right now.
                  {hiddenUnknown > 0 && ` ${hiddenUnknown} model${hiddenUnknown === 1 ? '' : 's'} with unknown pricing ${hiddenUnknown === 1 ? 'is' : 'are'} hidden.`}
                </p>
              )}
              {visible.length > 0 && (
                <fieldset>
                  <legend>Choose a model</legend>
                  {visible.map((m) => (
                    <label key={m.id}>
                      <input
                        type="radio"
                        name="setup-model"
                        checked={selectedId === m.id}
                        onChange={() => setSelectedId(m.id)}
                      />
                      {m.id} — {pricingLabel(m)}
                      {!m.pricingKnown && preference === 'paid' && ' — treated as paid'}
                    </label>
                  ))}
                </fieldset>
              )}
              {preference === 'free' && hiddenUnknown > 0 && visible.length > 0 && (
                <p className="help">{hiddenUnknown} model{hiddenUnknown === 1 ? ' is' : 's are'} hidden because {hiddenUnknown === 1 ? 'its' : 'their'} pricing is unknown. Switch to paid models to see {hiddenUnknown === 1 ? 'it' : 'them'}.</p>
              )}
              <div className="actions">
                <button type="button" disabled={!selectedId} onClick={() => setStep('review')}>Continue</button>
                {preference === 'free' && (
                  <button type="button" className="secondary" onClick={() => setPreference('paid')}>Show paid models</button>
                )}
                <button type="button" className="secondary" onClick={() => void fetchModels()}>Refresh list</button>
                <button type="button" className="secondary" onClick={() => setStep('preference')}>Back</button>
                <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
              </div>
            </>
          )}
        </>
      )}

      {step === 'review' && selected && baseUrl && (
        <>
          <p>Review this configuration. Nothing is saved until you choose Save.</p>
          <dl>
            <div><dt>Provider</dt><dd>OpenRouter</dd></div>
            <div><dt>Endpoint</dt><dd>{baseUrl}</dd></div>
            <div><dt>Locality</dt><dd>Cloud — your messages go to OpenRouter</dd></div>
            <div><dt>Model</dt><dd>{selected.id}</dd></div>
            <div><dt>Pricing</dt><dd>{pricingLabel(selected)}</dd></div>
            <div><dt>Credential</dt><dd>Stored in your operating system&rsquo;s credential store</dd></div>
            <div><dt>Zero-Cost Lock</dt><dd>{costClassFor(selected) === 'free' ? 'Stays on — this model is free, so no spending is authorized.' : 'Stays on everywhere except a single message you explicitly approve, each with its own bounded permit.'}</dd></div>
            <div><dt>Cloud Chat</dt><dd>Will use OpenRouter / {selected.id}</dd></div>
          </dl>
          <p className="help">Saving preserves your other providers and your budget. Provider API billing is separate from any ChatGPT subscription; this setup never asks for a ChatGPT login.</p>
          {saveError && <p role="alert" className="error">{saveError}</p>}
          <div className="actions">
            <button type="button" disabled={saveBusy} onClick={() => void handleSave()}>
              {saveBusy ? 'Saving…' : 'Save this configuration'}
            </button>
            <button type="button" className="secondary" onClick={() => setStep('choose')}>Back</button>
            <button type="button" className="secondary" onClick={handleCancel}>Cancel</button>
          </div>
        </>
      )}

      {step === 'done' && savedModel && baseUrl && (
        <>
          <p role="status">OpenRouter is set up. Cloud Chat will use OpenRouter / {savedModel.id} ({pricingLabel(savedModel)}).</p>
          {targetWarning && (
            <div role="alert">
              <p className="error">The configuration was saved, but the Cloud Chat target could not be set. Cloud Chat will ask you to choose a target.</p>
              <div className="actions">
                <button type="button" className="secondary" onClick={() => void handleRetryTarget()}>Try setting the target again</button>
              </div>
            </div>
          )}
          <section aria-label="Test message">
            <h3>Test message (optional)</h3>
            <p>
              Send one test message to OpenRouter / {savedModel.id}: “{CLOUD_TEST_PROMPT}”
              {costClassFor(savedModel) !== 'free' &&
                ` This test authorizes up to ${CLOUD_TEST_PERMIT_TOKENS} estimated tokens for this one message only, with the Zero-Cost Lock off for this message only.`}
            </p>
            {testState === 'running' && (
              <>
                {testText ? <p>{testText}</p> : <p role="status">Sending the test message…</p>}
                <div className="actions">
                  <button type="button" className="secondary" onClick={handleStopTest}>Stop test</button>
                </div>
              </>
            )}
            {testState === 'done' && (
              <>
                <p>{testText}</p>
                <p role="status">The test reached OpenRouter / {savedModel.id}.</p>
              </>
            )}
            {testState === 'failed' && (
              <div role="alert">
                <p className="error">{testError}</p>
              </div>
            )}
            {testState === 'stopped' && <p role="status">Test stopped. Nothing from the partial reply was kept.</p>}
            {testState !== 'running' && (
              <div className="actions">
                <button type="button" className="secondary" onClick={() => void runTest()}>
                  {testState === 'idle' ? 'Send test message' : 'Send test message again'}
                </button>
              </div>
            )}
          </section>
          <div className="actions">
            <button type="button" onClick={() => onCloudChat({ provider: OPENROUTER_ID, model: savedModel.id })}>Start Cloud chat</button>
            <button type="button" className="secondary" onClick={onClose}>Back to chat</button>
          </div>
        </>
      )}
    </section>
  );
}
