import { useEffect, useRef, useState } from 'react';
import type { Client, AskResponse, GroundedCitation } from '@anansi/contracts';
import { GhostSession } from './ghostPrompt.ts';
import type { GhostEditKind } from './ghostPrompt.ts';
import { GhostPromptStrip } from './GhostPrompt.tsx';
import { runComparisonDispatch } from './GhostPromptCompare.tsx';
import { reportAskRun } from './larp-mode/telemetryProducers.ts';

function ghostKindFromInputType(inputType: string): GhostEditKind | null {
  switch (inputType) {
    case 'historyUndo':
      return 'undo';
    case 'historyRedo':
      return 'redo';
    case 'insertFromPaste':
    case 'insertFromDrop':
      return 'paste';
    case 'insertReplacementText':
      return 'replace';
    default:
      return inputType.startsWith('delete') ? 'delete' : null;
  }
}

export function AskAnansi({ client, workspaceId }: { client: Client; workspaceId: string }) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AskResponse | null>(null);
  const [showManifest, setShowManifest] = useState(false);
  const [model,setModel]=useState('qwen2.5:0.5b');
  const [embeddingModel,setEmbeddingModel]=useState('all-minilm:22m');
  const [endpoint,setEndpoint]=useState('http://127.0.0.1:11434');
  // Prefill the runtime and model from the workspace's saved
  // local AI setup (Choose your AI), if one was saved. The
  // saved values only replace the defaults: anything the user
  // already typed is left alone. A failed read keeps the
  // defaults, so Ask stays usable without AI setup.
  useEffect(()=>{let live=true;client.openWorkspace(workspaceId).then(details=>{if(!live)return;if(details.settings.localAiEndpoint)setEndpoint(prev=>prev==='http://127.0.0.1:11434'?details.settings.localAiEndpoint!:prev);if(details.settings.localAiModel)setModel(prev=>prev==='qwen2.5:0.5b'?details.settings.localAiModel!:prev);}).catch(()=>{});return ()=>{live=false;};},[client,workspaceId]);
  const [partial,setPartial]=useState('');
  const active=useRef<string|null>(null);
  const cancelled=useRef(false);
  const ghostEngineRef=useRef<GhostSession|null>(null);
  if (ghostEngineRef.current===null) {
    ghostEngineRef.current=GhostSession.create(`ghost-ask-${workspaceId}`,{id:'ask-prompt',isPassword:false});
  }
  const ghostStartRef=useRef(0);
  const ghostPrevRef=useRef('');
  const [,setGhostVersion]=useState(0);
  const bumpGhost=()=>setGhostVersion(value=>value+1);
  function handleGhostChange(next: string, inputType: string) {
    const engine=ghostEngineRef.current;
    if (engine) {
      // Integer milliseconds, matching the Rust engine's u64 model.
      const nowMs=Math.max(0,Math.round(performance.now()-ghostStartRef.current));
      engine.record(ghostPrevRef.current,next,ghostKindFromInputType(inputType),nowMs);
    }
    ghostPrevRef.current=next;
    setPrompt(next);
    bumpGhost();
  }
  useEffect(()=>()=>{cancelled.current=true;const id=active.current;if(id)void client.forgetAsk(workspaceId,id).catch(()=>{});},[client,workspaceId]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;

    setBusy(true);
    setError('');
    setResult(null);
    setShowManifest(false);
    setPartial('');cancelled.current=false;

    const askedAt = performance.now();
    try {
      const opened=await client.startAsk(workspaceId,trimmed,{
        runtimeEndpoint:endpoint.trim(),
        modelTag:model.trim(),
        ...(embeddingModel.trim()?{embeddingModel:embeddingModel.trim()}:{}),
      });
      active.current=opened.id;
      if(cancelled.current){await client.cancelAsk(workspaceId,opened.id);return;}
      for(;;){
        const run=await client.pollAsk(workspaceId,opened.id);
        if(cancelled.current||run.state==='cancelled')break;
        setPartial(run.partialAnswer);
        if(run.state==='completed'){
          if(run.error)throw Error(run.error.message);
          setResult(run.response??null);
          try {
            reportAskRun(trimmed, run.response ?? null, performance.now() - askedAt);
          } catch {
            // Telemetry must never break an Ask run.
          }
          break;
        }
        await new Promise(resolve=>setTimeout(resolve,50));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete Ask ANANSI query.');
    } finally {
      const id=active.current;active.current=null;if(id)await client.forgetAsk(workspaceId,id).catch(()=>{});
      setBusy(false);
    }
  }

  return (
    <div className="ask-anansi-view" aria-label="Ask ANANSI Local Assistant">
      <section className="card" aria-labelledby="ask-anansi-title" aria-busy={busy}>
        <h2 id="ask-anansi-title">Ask ANANSI</h2>
        <p>
          Ask questions grounded strictly in your saved workspace memories, notes, and records.
          Inference runs 100% locally on your machine via loopback runtime (Ollama / LM Studio).
          Zero telemetry, zero cloud data transfer. Ask always uses this local runtime path;
          other provider-backed screens use the AI Providers setup instead.
        </p>

        {ghostEngineRef.current && (
          <GhostPromptStrip
            engine={ghostEngineRef.current}
            onEnable={() => {
              ghostEngineRef.current?.enable();
              ghostStartRef.current = performance.now();
              bumpGhost();
            }}
            onPause={() => {
              ghostEngineRef.current?.pause();
              bumpGhost();
            }}
            onResume={() => {
              ghostEngineRef.current?.resume();
              bumpGhost();
            }}
            onClear={() => {
              ghostEngineRef.current?.clear();
              bumpGhost();
            }}
            onStop={() => {
              ghostEngineRef.current?.stop();
              bumpGhost();
            }}
            onCombinePrompt={setPrompt}
            dispatch={async (promptA, promptB) => {
              const askOnce = async (prompt: string): Promise<string> => {
                const opened = await client.startAsk(workspaceId, prompt, {
                  runtimeEndpoint: endpoint.trim(),
                  modelTag: model.trim(),
                  ...(embeddingModel.trim()
                    ? { embeddingModel: embeddingModel.trim() }
                    : {}),
                });
                for (;;) {
                  const run = await client.pollAsk(workspaceId, opened.id);
                  if (run.state === 'completed') {
                    if (run.error) throw Error(run.error.message);
                    const id = opened.id;
                    await client.forgetAsk(workspaceId, id).catch(() => {});
                    return run.response?.answer ?? run.partialAnswer ?? '';
                  }
                  if (run.state === 'cancelled') {
                    await client.forgetAsk(workspaceId, opened.id).catch(() => {});
                    return '';
                  }
                  await new Promise((resolve) => setTimeout(resolve, 50));
                }
              };
              return runComparisonDispatch(askOnce, promptA, promptB);
            }}
          />
        )}
        <form onSubmit={handleSubmit}>
          <fieldset disabled={busy}>
            <label htmlFor="ask-model">Installed Ollama model</label><input id="ask-model" value={model} onChange={event=>setModel(event.target.value)} required autoComplete="off"/>
            <label htmlFor="ask-embedding-model">Embedding model for semantic grounding</label><input id="ask-embedding-model" value={embeddingModel} onChange={event=>setEmbeddingModel(event.target.value)} autoComplete="off"/>
            <label htmlFor="ask-endpoint">Local inference endpoint</label><input id="ask-endpoint" value={endpoint} onChange={event=>setEndpoint(event.target.value)} required autoComplete="off"/>
            <label htmlFor="ask-prompt">Your Question</label>
            <input
              id="ask-prompt"
              type="text"
              value={prompt}
              onChange={(e) => handleGhostChange(e.target.value,(e.nativeEvent as InputEvent).inputType ?? '')}
              placeholder="e.g. What did we decide about search and offline support?"
              maxLength={500}
              required
              autoComplete="off"
            />
            <div className="actions">
              <button type="submit" disabled={busy || !prompt.trim()}>
                {busy ? 'Grounding & Thinking…' : 'Ask Question'}
              </button>
            </div>
          </fieldset>
        </form>
        {busy&&<button type="button" onClick={()=>{cancelled.current=true;setPartial('');setError('Cancelling local generation…');const id=active.current;if(id)void client.cancelAsk(workspaceId,id).catch(error=>setError(error.message));}}>Cancel generation</button>}
        {busy&&partial&&<section aria-label="Streaming answer"><h3>Generating answer</h3><p>{partial}</p></section>}

        {busy && <p role="status" className="loading-state">Compiling context from workspace and querying local AI…</p>}
        {error && <p role="alert" className="error">{error}</p>}

        {result && (
          <div className="ask-result-section" aria-label="Answer and Citations">
            <div className={`status-banner status-${result.status}`}>
              <span className="badge">{result.status.toUpperCase()}</span>
              {result.status === 'insufficientEvidence' && (
                <span className="status-desc">No relevant memories found in this workspace.</span>
              )}
              {result.status === 'offline' && (
                <span className="status-desc">Local AI runtime is offline. Grounded context compiled below.</span>
              )}
              {result.status === 'answered' && (
                <span className="status-desc">Generated from workspace evidence. Check the cited sources; citations do not guarantee correctness.</span>
              )}
            </div>

            <div className="answer-box" aria-label="Generated Answer">
              <h3>Answer</h3>
              <p className="answer-text">{result.answer}</p>
            </div>

            {result.citations.length > 0 && (
              <div className="citations-box" aria-label="Grounded Citations">
                <h3>Grounded Citations ({result.citations.length})</h3>
                <ol className="citation-list">
                  {result.citations.map((c: GroundedCitation) => (
                    <li key={c.index} className="citation-item">
                      <div className="citation-header">
                        <strong className="citation-title">[{c.index}] {c.title}</strong>
                        <span className="citation-meta">
                          {c.kind} · {c.sectionHeading ?? 'General'}{c.lineNumber ? ` (line ${c.lineNumber})` : ''}
                        </span>
                      </div>
                      {c.snippet && <blockquote className="citation-snippet">{c.snippet}</blockquote>}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="manifest-box" aria-label="Data Disclosure">
              <button
                type="button"
                className="secondary manifest-toggle"
                onClick={() => setShowManifest(!showManifest)}
              >
                {showManifest ? 'Hide What ANANSI Sent' : 'View What ANANSI Sent (Disclosure)'}
              </button>

              {showManifest && (
                <div className="manifest-details">
                  <h4>Context Disclosure Manifest</h4>
                  <ul className="manifest-metrics">
                    <li><strong>Runtime:</strong> {result.manifest.runtimeKind} ({result.manifest.endpoint})</li>
                    <li><strong>Model:</strong> {result.manifest.modelTag}</li>
                    <li><strong>Characters:</strong> {result.manifest.characterCount}</li>
                    <li><strong>Estimated Tokens:</strong> {result.manifest.estimatedTokens}</li>
                    <li><strong>Routing Reason:</strong> {result.manifest.routingReason}</li>
                    <li><strong>Sources:</strong> {result.manifest.sourceMemories.map((s) => s.title).join(', ') || 'None'}</li>
                  </ul>
                  <label htmlFor="compiled-prompt-preview">Compiled Prompt Sent to Local Model:</label>
                  <pre id="compiled-prompt-preview" className="compiled-prompt-text">
                    {result.manifest.compiledPrompt || '(No prompt compiled)'}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
