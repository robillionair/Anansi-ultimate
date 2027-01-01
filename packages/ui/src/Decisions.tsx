import { useEffect, useState } from 'react';
import type { Client } from '@anansi/contracts';
import type { View } from './Navigation';
import {
  DEMO_DECISIONS,
  proposedMemoryCards,
  type DecisionCard,
  type DecisionChoice,
  type DecisionDetailLevel,
} from './decisions';
import { verifyWorkItem } from './work-items';
import { inspectPacket, previewPacket, verifyProposal } from './cloud-packet';

// Decisions Slice 1 (UNVERIFIED — see unverified/decisions-slice1/README.md).
// Calm one-card queue. Demo decisions are local in-tab state only; wired
// memory cards deep-link to Memory's consent flow. Nothing destructive or
// paid is approved here.

const CONFIRM_PAUSE_MS = 1500;

interface LogEntry {
  cardId: string;
  problem: string;
  choiceLabel: string;
  secondsOnCard: number;
}

export function DecisionsView({
  cards,
  level,
  onLevelChange,
  onNavigate,
  onCountChange,
}: {
  cards: DecisionCard[];
  level: DecisionDetailLevel;
  onLevelChange: (level: DecisionDetailLevel) => void;
  onNavigate: (view: View) => void;
  onCountChange?: (count: number) => void;
}) {
  const [queue, setQueue] = useState<DecisionCard[]>(cards);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [confirming, setConfirming] = useState<DecisionChoice | null>(null);
  const [armed, setArmed] = useState(false);
  const [shownAt, setShownAt] = useState(() => Date.now());

  useEffect(() => setQueue(cards), [cards]);
  useEffect(() => onCountChange?.(queue.length), [queue.length, onCountChange]);
  useEffect(() => {
    if (!confirming) return;
    setArmed(false);
    const timer = setTimeout(() => setArmed(true), CONFIRM_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const card = queue[0];
  const verdict = card?.workItem ? verifyWorkItem(card.workItem) : null;
  const packetVerdict = card?.packet ? inspectPacket(card.packet) : null;
  const packetPreview = card?.packet ? previewPacket(card.packet) : null;
  const proposalVerdict =
    card?.proposal && card?.packet ? verifyProposal(card.proposal, card.packet) : null;
  useEffect(() => setShownAt(Date.now()), [card?.id]);

  function decide(choice: DecisionChoice) {
    if (!card) return;
    if (choice.deepLink) {
      onNavigate(choice.deepLink);
      return;
    }
    setLog((entries) => [...entries, { cardId: card.id, problem: card.problem, choiceLabel: choice.label, secondsOnCard: Math.round((Date.now() - shownAt) / 1000) }]);
    setQueue((rest) => rest.slice(1));
    setConfirming(null);
  }

  function choose(choice: DecisionChoice) {
    if (card && card.blast === 'high' && !choice.deepLink) {
      setConfirming(choice);
      return;
    }
    decide(choice);
  }

  function decideLater() {
    setQueue((rest) => (rest.length > 1 ? [...rest.slice(1), rest[0]] : rest));
    setConfirming(null);
  }

  function undo() {
    const last = log[log.length - 1];
    if (!last) return;
    const original = cards.find((c) => c.id === last.cardId);
    setLog((entries) => entries.slice(0, -1));
    if (original) setQueue((rest) => [original, ...rest]);
  }

  return (
    <section className="decisions" aria-labelledby="decisions-title">
      <div className="decisions-toolbar" role="group" aria-label="Detail level">
        {(['simple', 'detailed', 'ultra'] as DecisionDetailLevel[]).map((option) => (
          <button
            key={option}
            type="button"
            className={level === option ? '' : 'secondary'}
            aria-pressed={level === option}
            onClick={() => onLevelChange(option)}
          >
            {option === 'simple' ? 'Simple' : option === 'detailed' ? 'Detailed' : 'Ultra'}
          </button>
        ))}
      </div>

      {!card ? (
        <section className="card decisions-card">
          <h2 id="decisions-title">All clear</h2>
          <p>Nothing needs you right now. ANANSI will bring the next decision here.</p>
          {log.length > 0 && (
            <div className="actions">
              <button type="button" className="secondary" onClick={undo}>
                Undo last decision
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="card decisions-card" aria-labelledby="decisions-title">
          <p className="decisions-eyebrow">
            ANANSI needs you · {queue.length} waiting
            {card.source === 'demo' && <span className="badge">Demo</span>}
          </p>
          <h2 id="decisions-title">{card.problem}</h2>
          {verdict && (
            <p className={verdict.status === 'pass' ? 'notice' : 'error'} role="status">
              {verdict.status === 'pass' ? '✓ ' : '⚠ '}
              {proposalVerdict ? proposalVerdict.plain : verdict.plain}
            </p>
          )}
          <p>{card.context}</p>
          {card.packet && packetVerdict && packetPreview && !card.proposal && (
            <div className="decisions-packet" aria-label="Packet preview">
              <p
                className={packetVerdict.status === 'clear' ? 'notice' : 'error'}
                role="status"
              >
                {packetVerdict.status === 'clear' ? '✓ ' : '⚠ '}
                {packetVerdict.plain}
              </p>
              <dl>
                <div>
                  <dt>Would go to</dt>
                  <dd>{packetPreview.destination}</dd>
                </div>
                <div>
                  <dt>Why</dt>
                  <dd>{packetPreview.purpose}</dd>
                </div>
                <div>
                  <dt>Expires</dt>
                  <dd>{packetPreview.expiresAt}</dd>
                </div>
              </dl>
              <h3>What would leave</h3>
              <ul>
                {packetPreview.leaves.map((item) => (
                  <li key={item.id}>
                    {item.label}
                    {level !== 'simple' && <> — {item.redactedContent}</>}
                  </li>
                ))}
              </ul>
              <h3>What stays on this computer</h3>
              <ul>
                {packetPreview.stays.map((item) => (
                  <li key={item.id}>
                    {item.label} ({item.reason})
                  </li>
                ))}
              </ul>
              {level !== 'simple' && packetVerdict.findings.length > 0 && (
                <ul aria-label="Packet checker findings">
                  {packetVerdict.findings.map((finding) => (
                    <li key={finding.id}>
                      ⚠ {finding.label} — {finding.detail}
                    </li>
                  ))}
                </ul>
              )}
              {card.packet.synthetic && (
                <p className="help">Synthetic demo packet — no real cloud, nothing is sent.</p>
              )}
            </div>
          )}

          {confirming ? (
            <div className="decisions-confirm" role="alertdialog" aria-label="Just to be sure">
              <h3>Just to be sure</h3>
              <p>
                <strong>{confirming.label}</strong>
              </p>
              <p>Then: {confirming.then}</p>
              <div className="actions">
                <button type="button" disabled={!armed} onClick={() => decide(confirming)}>
                  {armed ? 'Confirm' : 'Take a moment…'}
                </button>
                <button type="button" className="secondary" onClick={() => setConfirming(null)}>
                  Go back
                </button>
              </div>
            </div>
          ) : (
            <div className="decisions-choices">
              {card.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  disabled={Boolean(choice.disabledReason)}
                  className={choice.suggested ? 'decisions-choice suggested' : 'decisions-choice secondary'}
                  onClick={() => choose(choice)}
                >
                  <span className="decisions-choice-label">
                    {choice.label}
                    {choice.suggested && <span className="badge ready">Team suggestion</span>}
                  </span>
                  <span className="decisions-choice-then">Then: {choice.then}</span>
                  {choice.disabledReason && (
                    <span className="decisions-choice-then">⚠ {choice.disabledReason}</span>
                  )}
                </button>
              ))}
              <button type="button" className="text-button" onClick={decideLater}>
                Decide later
              </button>
            </div>
          )}

          <details className="decisions-details" open={level !== 'simple'}>
            <summary>See the details behind this</summary>
            {verdict && level !== 'simple' && (
              <ul aria-label="Verifier checks">
                {(proposalVerdict ? proposalVerdict.checks : verdict.checks).map((check) => (
                  <li key={check.id}>
                    {check.pass ? '✓' : '⚠'} {check.label} — {check.detail}
                  </li>
                ))}
              </ul>
            )}
            <ul>
              {card.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
            {level === 'ultra' && <p className="help">Record: {card.record}</p>}
          </details>

          {queue.length > 1 && (
            <div className="decisions-upcoming">
              <h3>Also waiting</h3>
              <ul>
                {queue.slice(1).map((next) => (
                  <li key={next.id}>{next.problem}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {level !== 'simple' && log.length > 0 && (
        <section className="card decisions-log" aria-label="Decision log">
          <h3>Decision log</h3>
          <ul>
            {log.map((entry, index) => (
              <li key={`${entry.cardId}-${index}`}>
                {entry.problem} — <strong>{entry.choiceLabel}</strong> ({entry.secondsOnCard}s on card)
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="secondary" onClick={undo}>
              Undo last decision
            </button>
          </div>
        </section>
      )}
    </section>
  );
}

export function Decisions({
  client,
  workspaceId,
  onNavigate,
  onCountChange,
}: {
  client: Client;
  workspaceId: string;
  onNavigate: (view: View) => void;
  onCountChange?: (count: number) => void;
}) {
  const [level, setLevel] = useState<DecisionDetailLevel>('simple');
  const [memoryCards, setMemoryCards] = useState<DecisionCard[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    client
      .listMemories(workspaceId, { offset: 0, limit: 100 })
      .then((list) => {
        if (active) setMemoryCards(proposedMemoryCards(list.memories));
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Could not load proposed memories.');
      });
    return () => {
      active = false;
    };
  }, [client, workspaceId]);

  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error} Demo cards are still shown.
        </p>
      )}
      <DecisionsView
        cards={[...memoryCards, ...DEMO_DECISIONS]}
        level={level}
        onLevelChange={setLevel}
        onNavigate={onNavigate}
        onCountChange={onCountChange}
      />
    </>
  );
}
