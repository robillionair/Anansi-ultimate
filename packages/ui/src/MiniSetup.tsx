import { useState } from 'react';
import {
  DEMO_HARDWARE,
  PERMISSION_CARDS,
  defaultPermissions,
  recommendTier,
  setPermission,
  type HardwareLike,
  type PermissionGrant,
  type PermissionKind,
} from './mini-gatekeeper';

// Mini gatekeeper setup conversation (UNVERIFIED). Stub: hardware is a
// labelled demo profile unless a real scan profile is passed in; no
// model is downloaded or run; permissions are in-tab state only.

export function MiniSetup({ hardware = DEMO_HARDWARE }: { hardware?: HardwareLike }) {
  const [step, setStep] = useState(0);
  const [grants, setGrants] = useState<PermissionGrant[]>(defaultPermissions());
  const rec = recommendTier(hardware);
  const kinds: PermissionKind[] = ['files', 'cloud', 'computer'];
  const done = step > kinds.length;

  return (
    <section className="card decisions-card" aria-labelledby="mini-setup-title">
      <p className="decisions-eyebrow">
        ANANSI Mini · setup <span className="badge">Demo hardware</span>
      </p>
      {step === 0 && (
        <>
          <h2 id="mini-setup-title">Hi, I'm Mini. I live on this computer.</h2>
          <p>
            I looked at this computer so I can suggest the right size of local AI for it.
            I read only memory and processor details — never your files.
          </p>
          <p>
            <strong>{rec.label}</strong> — {rec.plain}
          </p>
          <p className="help">
            Model: {rec.modelHint}. Nothing is downloaded or installed by this setup.
          </p>
          <div className="actions">
            <button type="button" onClick={() => setStep(1)}>
              Sounds good, next question
            </button>
          </div>
        </>
      )}
      {step >= 1 && step <= kinds.length && (
        <>
          <h2 id="mini-setup-title">{PERMISSION_CARDS[kinds[step - 1]].title}</h2>
          <p>{PERMISSION_CARDS[kinds[step - 1]].plain}</p>
          <p className="help">
            This starts as <strong>No</strong>. You can change it any time.
          </p>
          <div className="decisions-choices">
            <button
              type="button"
              className="decisions-choice"
              onClick={() => {
                setGrants((g) => setPermission(g, kinds[step - 1], 'granted'));
                setStep(step + 1);
              }}
            >
              <span className="decisions-choice-label">Yes, allow this</span>
              <span className="decisions-choice-then">
                {PERMISSION_CARDS[kinds[step - 1]].thenGranted}
              </span>
            </button>
            <button
              type="button"
              className="decisions-choice secondary"
              onClick={() => {
                setGrants((g) => setPermission(g, kinds[step - 1], 'denied'));
                setStep(step + 1);
              }}
            >
              <span className="decisions-choice-label">No, keep it off</span>
              <span className="decisions-choice-then">
                {PERMISSION_CARDS[kinds[step - 1]].thenDenied}
              </span>
            </button>
          </div>
        </>
      )}
      {done && (
        <>
          <h2 id="mini-setup-title">All set. Here's what you chose.</h2>
          <ul>
            <li>
              Local AI: <strong>{rec.label}</strong>
            </li>
            {grants.map((g) => (
              <li key={g.kind}>
                {PERMISSION_CARDS[g.kind].title.replace(/^Can ANANSI /, '').replace(/\?$/, '')}:{' '}
                <strong>{g.state === 'granted' ? 'Allowed' : 'Off'}</strong>
              </li>
            ))}
          </ul>
          <p>
            I explain things in plain words. The rules — not me — decide what is allowed.
            Anything important still comes to you as a decision card first.
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setStep(0)}>
              Start over
            </button>
          </div>
        </>
      )}
    </section>
  );
}
