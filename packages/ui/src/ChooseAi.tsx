import { useState } from 'react';
import type { Client, LocalAiChoice } from '@anansi/contracts';
import { ConnectAiFlow } from './ConnectAiFlow';
import { LocalAiSetup } from './LocalAiSetup';

// "Choose your AI" — the guided first-launch setup, also
// available later from Settings. Three choices: local AI,
// an online provider, or decide later. No choice is required
// to use the workspace, and saving a setup never triggers
// inference, downloads, or installation.

export function ChooseAi({
  client,
  workspaceId,
  reducedMotion,
  savedLocalAi,
  variant,
  disabled,
  onDone,
  onBackToPrivacy,
  onLocalAiChanged,
}: {
  client: Client;
  workspaceId: string;
  reducedMotion: boolean;
  savedLocalAi: LocalAiChoice | null;
  variant: 'onboarding' | 'settings';
  disabled?: boolean;
  onDone: () => void;
  onBackToPrivacy?: () => void;
  onLocalAiChanged?: (choice: LocalAiChoice | null) => void;
}) {
  const [view, setView] = useState<'choices' | 'local' | 'cloud' | 'done'>('choices');
  const [saved, setSaved] = useState<LocalAiChoice | null>(savedLocalAi);
  const [doneMessage, setDoneMessage] = useState('');
  const [notice, setNotice] = useState('');

  function backToChoices() {
    setView('choices');
  }

  if (view === 'local') {
    return (
      <LocalAiSetup
        client={client}
        workspaceId={workspaceId}
        reducedMotion={reducedMotion}
        savedChoice={saved}
        onBack={backToChoices}
        onDone={(choice) => {
          setSaved(choice);
          onLocalAiChanged?.(choice);
          if (choice) {
            setDoneMessage(
              `Local AI saved: ${choice.model} on ${choice.endpoint}. Ask will open with this runtime and model.`,
            );
            setView('done');
          } else {
            setNotice('Saved local AI setup removed. Ask will open with its default local runtime.');
            setView('choices');
          }
        }}
      />
    );
  }

  if (view === 'cloud') {
    return (
      <ConnectAiFlow
        client={client}
        workspaceId={workspaceId}
        mode="wizard"
        start={null}
        onExit={backToChoices}
        onSaved={(providerId) => {
          setDoneMessage(
            `Connected to ${providerId}. Your other providers, models, and budget settings are unchanged.`,
          );
          setView('done');
        }}
      />
    );
  }

  if (view === 'done') {
    return (
      <div>
        <p role="status">{doneMessage}</p>
        <div className="actions">
          <button type="button" onClick={onDone} disabled={disabled}>
            {variant === 'onboarding' ? 'Enter ANANSI' : 'Done'}
          </button>
          <button type="button" className="secondary" onClick={backToChoices}>
            Back to choices
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <p>
        No AI setup is required to use your workspace. Choose one option, or decide later —
        {variant === 'onboarding'
          ? ' you can change this in Settings at any time.'
          : ' your existing connections, models, and budgets are kept.'}
      </p>
      {saved && (
        <p>
          Local AI saved: <strong>{saved.model}</strong> on <code>{saved.endpoint}</code>.
        </p>
      )}
      {notice && (
        <p role="status">{notice}</p>
      )}
      <div>
        <h3>Use AI on this computer</h3>
        <p>
          Run a model on this computer. Your questions stay on this computer, and no account
          or API key is needed.
        </p>
        <button type="button" onClick={() => setView('local')} disabled={disabled}>
          Set up local AI
        </button>
      </div>
      <div>
        <h3>Connect an online AI provider</h3>
        <p>
          Use a provider's models over the internet. Provider API billing is separate from any
          ChatGPT subscription; this setup never asks for a ChatGPT login.
        </p>
        <button type="button" onClick={() => setView('cloud')} disabled={disabled}>
          Connect an online AI provider
        </button>
      </div>
      <div>
        <h3>Decide later</h3>
        <p>
          {variant === 'onboarding'
            ? 'Enter your workspace without AI setup. You can set it up later in Settings.'
            : 'Leave AI setup unchanged.'}
        </p>
        <div className="actions">
          <button type="button" onClick={onDone} disabled={disabled}>
            {variant === 'onboarding' ? 'Skip AI setup and enter ANANSI' : 'Close AI setup'}
          </button>
          {onBackToPrivacy && (
            <button type="button" className="secondary" onClick={onBackToPrivacy} disabled={disabled}>
              Back to privacy
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
