import { useEffect, useState } from 'react';
import type {
  Client,
  ProviderCatalogEntry,
  ProviderStatusResponse,
  RuntimeProvider,
} from '@anansi/contracts';

/**
 * Guided Connect AI flow, shared by the AI Providers view and
 * the "Choose your AI" wizard: choose a provider, confirm the
 * endpoint, set the credential in the native prompt, choose a
 * model, review and save — one provider at a time, without
 * touching the providers or budget already configured.
 *
 * Moved verbatim out of Providers.tsx (state, handlers, labels,
 * control ids, copy) so both hosts run the same flow against
 * the same backend ops. Secrets are never typed here: the host
 * generates a credential REFERENCE; the secret itself lives in
 * the OS keyring (§15). Saving performs no inference.
 *
 * Modes:
 * - 'providers': the host owns the provider picker (its catalog
 *   list). `start` carries the picked entry plus a nonce that
 *   increments on every pick, so re-picking restarts the flow.
 *   Step 0 shows the "pick a provider above" prompt, and
 *   discard/back return to it with the notice preserved.
 * - 'wizard': the flow renders its own step-1 picker. Discard
 *   and the picker's Back button call `onExit` (back to the
 *   wizard's choices); after save, Done calls `onExit`.
 */

/** Mirrors the backend's locality derivation (endpoint validation):
 * loopback hosts are Local, everything else is Cloud. The backend
 * re-derives it and rejects a mismatch — this only pre-fills the
 * form honestly. */
export function deriveLocality(baseUrl: string): 'local' | 'cloud' {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host === 'localhost' || host === '::1' || host === '[::1]' || host.startsWith('127.')) return 'local';
    return 'cloud';
  } catch {
    return 'cloud';
  }
}

export interface ModelRow {
  id: string;
  cost: 'free' | 'paid' | 'unknown';
}

/** The model rows a fresh Connect AI flow starts with: a new model
 * is cost-unknown until verified (M5-D5) — never free by default. */
export function defaultFlowModels(): ModelRow[] {
  return [{ id: '', cost: 'unknown' }];
}

export function ConnectAiFlow({
  client,
  workspaceId,
  mode,
  start,
  onExit,
  onSaved,
}: {
  client: Client;
  workspaceId: string;
  mode: 'providers' | 'wizard';
  start: { entry: ProviderCatalogEntry; nonce: number } | null;
  onExit: () => void;
  onSaved: (providerId: string, firstModel: string) => void;
}) {
  const [catalog, setCatalog] = useState<ProviderCatalogEntry[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [connected, setConnected] = useState<ProviderStatusResponse | null>(null);
  // Guided Connect AI flow (steps 2–5; step 1 is the catalog).
  const [flowStep, setFlowStep] = useState(0);
  const [flowProviderId, setFlowProviderId] = useState('');
  const [flowBaseUrl, setFlowBaseUrl] = useState('');
  const [flowCustomEndpoint, setFlowCustomEndpoint] = useState(false);
  const [flowAllowInsecure, setFlowAllowInsecure] = useState(false);
  const [flowReference, setFlowReference] = useState('');
  const [flowCredStored, setFlowCredStored] = useState<boolean | null>(null);
  const [flowModels, setFlowModels] = useState<ModelRow[]>([{ id: '', cost: 'unknown' }]);
  const [flowError, setFlowError] = useState('');
  const [flowNotice, setFlowNotice] = useState('');
  const [flowBusy, setFlowBusy] = useState(false);
  const [flowDone, setFlowDone] = useState(false);

  useEffect(() => {
    let live = true;
    client
      .providersCatalog()
      .then((c) => {
        if (live) setCatalog(c.providers);
      })
      .catch((e) => {
        if (live) setCatalogError(e instanceof Error ? e.message : 'Catalog unavailable.');
      });
    void refreshConnected();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, workspaceId]);

  async function refreshConnected() {
    try {
      // No owner check on this op: a paired browser may see the
      // setup status and is directed to the desktop for keys.
      setConnected(await client.providersStatus(workspaceId));
    } catch {
      setConnected(null);
    }
  }

  // --- Guided Connect AI flow -------------------------------------

  const flowSelectedEntry = catalog.find((c) => c.id === flowProviderId);
  const flowNeedsKey = flowProviderId !== '' && flowProviderId !== 'ollama' && flowProviderId !== 'lmstudio';
  const flowLocality = deriveLocality(flowBaseUrl);

  function startFlow(entry: ProviderCatalogEntry) {
    setFlowProviderId(entry.id);
    setFlowBaseUrl(entry.baseUrl ?? '');
    setFlowCustomEndpoint(false);
    setFlowAllowInsecure(false);
    setFlowReference('');
    setFlowCredStored(null);
    setFlowModels(defaultFlowModels());
    setFlowError('');
    setFlowNotice('');
    setFlowDone(false);
    setFlowStep(2);
  }

  // Providers mode: every catalog pick (re)starts the flow,
  // including re-picking the same provider.
  useEffect(() => {
    if (mode === 'providers' && start) startFlow(start.entry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start?.nonce]);

  function isOwnerRefusal(e: unknown) {
    const message = e instanceof Error ? e.message : '';
    return /owner authorization|Forbidden/i.test(message);
  }

  // Whether the draft's reference is used by a saved connection:
  // such a credential is protected and can never be removed from
  // the draft (the backend refuses it too).
  const flowReferenceIsReferenced =
    flowReference.trim() !== '' &&
    (connected?.providers.some((p) => p.credentialReference === flowReference.trim()) ?? false);

  function resetFlow() {
    setFlowProviderId('');
    setFlowBaseUrl('');
    setFlowCustomEndpoint(false);
    setFlowAllowInsecure(false);
    setFlowReference('');
    setFlowCredStored(null);
    setFlowModels(defaultFlowModels());
    setFlowError('');
    setFlowDone(false);
    setFlowStep(0);
  }

  // Discard the draft (AC-V6/V9): leave setup and, when this
  // draft stored a key no saved connection uses, remove that
  // unused key through the guarded op. If the key became
  // referenced meanwhile (an overlapping setup saved it first)
  // the backend refuses and the key is kept; if this is a paired
  // browser the key stays stored and listed under Unused
  // credentials for the desktop to remove. The draft always
  // resets either way.
  async function handleDiscardDraft() {
    setFlowBusy(true);
    setFlowError('');
    const reference = flowReference.trim();
    const stored = flowCredStored === true && reference !== '';
    try {
      if (stored) {
        try {
          await client.providersCredentialRemove(workspaceId, flowProviderId, reference);
          setFlowNotice('Draft discarded. The unused key was removed from the OS credential store.');
        } catch (e) {
          if (isOwnerRefusal(e)) {
            setFlowNotice(
              'Draft discarded. The key is still stored — remove it in the desktop app, or find it under Unused credentials.',
            );
          } else if (/in use/i.test(e instanceof Error ? e.message : '')) {
            setFlowNotice('Draft discarded. The key is now in use by a saved connection, so it was kept.');
          } else {
            setFlowNotice('Draft discarded. The key could not be removed — find it under Unused credentials.');
          }
        }
      } else {
        setFlowNotice('Draft discarded.');
      }
      await refreshConnected();
    } finally {
      resetFlow();
      setFlowBusy(false);
      if (mode === 'wizard') onExit();
    }
  }

  async function handleGenerateReference() {
    setFlowBusy(true);
    setFlowError('');
    try {
      const issued = await client.providersCredentialReference(workspaceId, flowProviderId);
      setFlowReference(issued.reference);
      setFlowCredStored(false);
      setFlowNotice('Reference created on the host. The key itself is entered in the native prompt, never here.');
    } catch (e) {
      setFlowError(
        isOwnerRefusal(e)
          ? 'This needs the desktop app: browsers cannot create credential references. Ask the host to open AI Providers on the desktop.'
          : e instanceof Error ? e.message : 'Could not create a credential reference.',
      );
    } finally {
      setFlowBusy(false);
    }
  }

  async function handleFlowCredentialSet() {
    setFlowBusy(true);
    setFlowError('');
    setFlowNotice('');
    try {
      await client.providersCredentialSet(workspaceId, flowProviderId, flowReference.trim());
      setFlowCredStored(true);
      setFlowNotice('Stored in the OS credential store under this reference.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Credential setup failed.';
      setFlowError(
        isOwnerRefusal(e)
          ? 'Set this credential in the desktop app — browsers cannot enter API keys.'
          : /cancelled/i.test(message)
            ? 'Credential entry was cancelled. Nothing was changed — try again.'
            : message,
      );
    } finally {
      setFlowBusy(false);
    }
  }

  async function handleFlowCredentialRemove() {
    setFlowBusy(true);
    setFlowError('');
    setFlowNotice('');
    try {
      await client.providersCredentialRemove(workspaceId, flowProviderId, flowReference.trim());
      setFlowCredStored(false);
      setFlowNotice('Credential removed from the OS credential store.');
    } catch (e) {
      setFlowError(
        isOwnerRefusal(e)
          ? 'Remove this credential in the desktop app — browsers cannot manage API keys.'
          : e instanceof Error ? e.message : 'Credential removal failed.',
      );
    } finally {
      setFlowBusy(false);
    }
  }

  async function handleFlowCredentialStatus() {
    setFlowBusy(true);
    setFlowError('');
    try {
      const status = await client.providersCredentialStatus(workspaceId, flowProviderId, flowReference.trim());
      setFlowCredStored(status.present);
    } catch (e) {
      setFlowError(
        isOwnerRefusal(e)
          ? 'Check this credential in the desktop app.'
          : e instanceof Error ? e.message : 'Credential status check failed.',
      );
    } finally {
      setFlowBusy(false);
    }
  }

  function flowProviderEntry(): RuntimeProvider {
    return {
      config: {
        provider: flowProviderId,
        baseUrl: flowBaseUrl.trim(),
        credential: flowReference.trim()
          ? { provider: flowProviderId, reference: flowReference.trim() }
          : null,
        enabled: true,
        customEndpoint: flowCustomEndpoint,
        allowInsecureCustom: flowAllowInsecure,
      },
      locality: flowLocality,
      models: flowModels
        .filter((m) => m.id.trim())
        .map((m) => ({
          id: m.id.trim(),
          provider: flowProviderId,
          capabilities: {
            chat: true,
            streaming: true,
            vision: false,
            coding: true,
            deepReasoning: false,
            embeddings: false,
          },
          contextWindow: 8192,
          cost: m.cost,
          speed: 'balanced' as const,
        })),
    };
  }

  async function handleFlowSave() {
    setFlowBusy(true);
    setFlowError('');
    try {
      const saved = await client.providersConfigureAdd(workspaceId, flowProviderEntry());
      const first = flowModels.find((m) => m.id.trim());
      setFlowDone(true);
      setFlowNotice(
        `Saved ${flowProviderId} (${saved.updated ? 'updated' : 'added'}). ` +
          'Your other providers and budget are unchanged.',
      );
      await refreshConnected();
      onSaved(flowProviderId, first ? first.id.trim() : '');
    } catch (e) {
      setFlowError(
        (e instanceof Error ? e.message : 'Saving failed.') +
          ' Your existing connections are still usable — review the step and try again.',
      );
    } finally {
      setFlowBusy(false);
    }
  }

  function flowCanContinue() {
    if (flowStep === 2) return flowBaseUrl.trim().length > 0;
    if (flowStep === 3) return !flowNeedsKey || flowReference.trim().length > 0;
    if (flowStep === 4) return flowModels.some((m) => m.id.trim());
    return true;
  }

  function handleBackToProviders() {
    // Providers mode: back to the "pick a provider above"
    // prompt. Wizard mode: back to the step-1 picker.
    // Either way the draft resets, as before.
    resetFlow();
  }

  return (
    <>
      {catalogError && <p className="error" role="alert" aria-label="Catalog error">{catalogError}</p>}
      {flowStep === 0 && mode === 'providers' && (
        <p>
          Pick a provider above to start. Connecting adds one provider at a time and never
          replaces the providers or budget you already configured.
        </p>
      )}
      {flowStep === 0 && mode === 'wizard' && (
        <div>
          <h3>Step 1 — Choose a provider</h3>
          <p>
            Pick the online AI provider you want to connect. Provider API billing is separate
            from any ChatGPT subscription, and this setup never asks for a ChatGPT login.
            Connecting adds one provider at a time and never replaces the providers or budget
            you already configured.
          </p>
          <ul className="provider-catalog">
            {catalog.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => startFlow(entry)}
                >
                  {entry.displayName}
                </button>{' '}
                <span>
                  {entry.locality} · {entry.status}
                </span>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="secondary" disabled={flowBusy} onClick={onExit}>Back to choices</button>
          </div>
        </div>
      )}
      {flowStep > 0 && flowSelectedEntry && (
        <>
          <p role="status">
            Step {flowStep} of 5 — {flowSelectedEntry.displayName}
            {flowDone ? ' — connected.' : ''}
          </p>
          {flowStep === 2 && (
            <div>
              <h3>Step 2 — Endpoint</h3>
              <label htmlFor="connect-base-url">Base URL</label>
              <input id="connect-base-url" value={flowBaseUrl} onChange={(e) => setFlowBaseUrl(e.target.value)} required autoComplete="off" spellCheck={false} disabled={flowBusy} />
              <p className="help">
                Locality is derived from the endpoint by the backend: this URL is{' '}
                <strong>{flowLocality}</strong>. A configuration claiming otherwise is rejected.
              </p>
              <details>
                <summary>Advanced settings — custom endpoint</summary>
                <label htmlFor="connect-custom">
                  <input id="connect-custom" type="checkbox" checked={flowCustomEndpoint} onChange={(e) => setFlowCustomEndpoint(e.target.checked)} disabled={flowBusy} />{' '}
                  Custom endpoint (a non-catalog base URL)
                </label>
                <label htmlFor="connect-insecure">
                  <input id="connect-insecure" type="checkbox" checked={flowAllowInsecure} onChange={(e) => setFlowAllowInsecure(e.target.checked)} disabled={flowBusy || !flowCustomEndpoint} />{' '}
                  Allow a plaintext (http) custom endpoint — only for an internal gateway, and never with a credential
                </label>
              </details>
              <div className="actions">
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => handleBackToProviders()}>Back to providers</button>
                <button type="button" disabled={flowBusy || !flowCanContinue()} onClick={() => setFlowStep(flowNeedsKey ? 3 : 4)}>Continue</button>
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => void handleDiscardDraft()}>Discard draft</button>
              </div>
            </div>
          )}
          {flowStep === 3 && (
            <div>
              <h3 id="providers-credential-title">Credential setup</h3>
              <p>
                Approved setup for <strong>{flowProviderId}</strong>. Setting a credential opens
                the trusted native prompt on this computer: the key moves from the prompt into the
                operating system credential store and is never typed into, or sent through, this
                page. In a paired browser this is an owner operation and is refused — set
                credentials in the desktop app.
              </p>
              <label htmlFor="connect-credential">Credential reference (OS keyring account)</label>
              <input id="connect-credential" value={flowReference} readOnly autoComplete="off" spellCheck={false} placeholder="Generate a reference first" />
              <p className="help">
                The reference is generated on the host; ANANSI stores only the reference and
                resolves the secret inside the backend at dispatch time.
              </p>
              <div className="actions">
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => void handleGenerateReference()}>
                  Generate reference
                </button>
                <button type="button" disabled={flowBusy || !flowReference.trim()} onClick={() => void handleFlowCredentialSet()}>
                  Set credential (native prompt)
                </button>
                <button type="button" className="secondary" disabled={flowBusy || !flowReference.trim() || flowReferenceIsReferenced} onClick={() => void handleFlowCredentialRemove()}>
                  Remove credential
                </button>
                <button type="button" className="secondary" disabled={flowBusy || !flowReference.trim()} onClick={() => void handleFlowCredentialStatus()}>
                  Check status
                </button>
              </div>
              {flowReferenceIsReferenced && (
                <p className="help">
                  This credential is in use by a saved connection — removing it would break that
                  connection. Save the connection under a different credential first.
                </p>
              )}
              {flowCredStored !== null && (
                <p role="status">Credential for this reference: {flowCredStored ? 'present in the OS store' : 'not present'}.</p>
              )}
              <div className="actions">
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => setFlowStep(2)}>Back</button>
                <button type="button" disabled={flowBusy || !flowCanContinue()} onClick={() => setFlowStep(4)}>Continue</button>
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => setFlowStep(4)}>Continue without a credential</button>
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => void handleDiscardDraft()}>Discard draft</button>
              </div>
            </div>
          )}
          {flowStep === 4 && (
            <div>
              <h3>Step 4 — Choose a model</h3>
              <p className="help">
                Enter the model id exactly as the provider names it. A new model is cost{' '}
                <strong>unknown</strong> until verified — unknown is treated as paid, so
                Zero-Cost Lock blocks it until it is verified free or a paid permit is issued.
                ANANSI never assumes an unverified model is free.
              </p>
              {flowModels.map((row, i) => (
                <div key={i} className="model-row">
                  <label htmlFor={`connect-model-${i}`}>Model</label>
                  <input
                    id={`connect-model-${i}`}
                    value={row.id}
                    onChange={(e) =>
                      setFlowModels(flowModels.map((m, j) => (j === i ? { ...m, id: e.target.value } : m)))
                    }
                    autoComplete="off"
                    disabled={flowBusy}
                  />
                  <label htmlFor={`connect-model-cost-${i}`}>Cost class</label>
                  <select
                    id={`connect-model-cost-${i}`}
                    value={row.cost}
                    disabled={flowBusy}
                    onChange={(e) =>
                      setFlowModels(
                        flowModels.map((m, j) =>
                          j === i ? { ...m, cost: e.target.value as ModelRow['cost'] } : m,
                        ),
                      )
                    }
                  >
                    <option value="free">free</option>
                    <option value="paid">paid</option>
                    <option value="unknown">unknown</option>
                  </select>
                </div>
              ))}
              <button
                type="button"
                className="secondary"
                disabled={flowBusy}
                onClick={() => setFlowModels([...flowModels, { id: '', cost: 'unknown' }])}
              >
                Add model
              </button>
              <div className="actions">
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => setFlowStep(flowNeedsKey ? 3 : 2)}>Back</button>
                <button type="button" disabled={flowBusy || !flowCanContinue()} onClick={() => setFlowStep(5)}>Review</button>
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => void handleDiscardDraft()}>Discard draft</button>
              </div>
            </div>
          )}
          {flowStep === 5 && (
            <div>
              <h3>Step 5 — Review and save</h3>
              <dl>
                <div><dt>Provider</dt><dd>{flowSelectedEntry.displayName} ({flowProviderId})</dd></div>
                <div><dt>Endpoint</dt><dd>{flowBaseUrl} ({flowLocality})</dd></div>
                <div><dt>Credential</dt><dd>{flowReference.trim() ? `${flowReference.trim()} — ${flowCredStored ? 'stored in the OS store' : 'not stored yet'}` : 'none (keyless)'}</dd></div>
                <div><dt>Models</dt><dd>{flowModels.filter((m) => m.id.trim()).map((m) => `${m.id.trim()} (${m.cost})`).join(', ')}</dd></div>
              </dl>
              <p className="help">
                Saving adds or updates this one provider. Your existing budget and other
                providers are unchanged, and setup makes no inference calls — the connection is
                verified on your first authorized use. Provider API billing is separate from
                any ChatGPT subscription; this setup never asks for a ChatGPT login.
              </p>
              <div className="actions">
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => setFlowStep(4)}>Back</button>
                <button type="button" disabled={flowBusy || flowDone} onClick={() => void handleFlowSave()}>Save connection</button>
                <button type="button" className="secondary" disabled={flowBusy} onClick={() => void handleDiscardDraft()}>Discard draft</button>
                {flowDone && mode === 'providers' && (
                  <button type="button" className="secondary" onClick={() => { setFlowStep(0); setFlowDone(false); }}>
                    Connect another provider
                  </button>
                )}
                {flowDone && mode === 'wizard' && (
                  <button type="button" className="secondary" onClick={onExit}>
                    Done
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
      {flowError && <p className="error" role="alert" aria-label="Connect AI error">{flowError}</p>}
      {flowNotice && <p role="status">{flowNotice}</p>}
    </>
  );
}
