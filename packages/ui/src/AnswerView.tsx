import { useState } from 'react';
import type { AskResponse, GroundedCitation } from '@anansi/contracts';

/// Shared rendering of one grounded Ask answer: status banner, answer,
/// citations, and the disclosure manifest. Used verbatim by the Advanced
/// Ask form and by Chat, so both surfaces disclose identical content.
/// Each instance owns its disclosure toggle; `manifestId` keeps the
/// compiled-prompt label unique when several answers share a page.
export function AnswerView({ result, manifestId }: { result: AskResponse; manifestId: string }) {
  const [showManifest, setShowManifest] = useState(false);
  return (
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
            <label htmlFor={manifestId}>Compiled Prompt Sent to Local Model:</label>
            <pre id={manifestId} className="compiled-prompt-text">
              {result.manifest.compiledPrompt || '(No prompt compiled)'}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
