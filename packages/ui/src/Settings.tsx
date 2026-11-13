import { useEffect, useState } from 'react';
import type { Client, Intent, LocalAiChoice, WorkspaceDetails } from '@anansi/contracts';
import { IntentChoice, PrivacyReview } from './Onboarding';
import { ChooseAi } from './ChooseAi';
export function Settings({client,workspace,busy,onSave}:{client:Client;workspace:WorkspaceDetails;busy:boolean;onSave:(reducedMotion:boolean,intent:Intent)=>void}) {
  const [intent,setIntent]=useState(workspace.settings.intent);
  const [showSetup,setShowSetup]=useState(false);
  const [savedLocalAi,setSavedLocalAi]=useState<LocalAiChoice | null>(() =>
    workspace.settings.localAiEndpoint && workspace.settings.localAiModel
      ? { endpoint: workspace.settings.localAiEndpoint, model: workspace.settings.localAiModel }
      : null);
  useEffect(()=>setIntent(workspace.settings.intent),[workspace.settings.intent]);
  useEffect(()=>{
    setSavedLocalAi(
      workspace.settings.localAiEndpoint && workspace.settings.localAiModel
        ? { endpoint: workspace.settings.localAiEndpoint, model: workspace.settings.localAiModel }
        : null);
  },[workspace.settings.localAiEndpoint, workspace.settings.localAiModel]);
  return <section className="card" aria-labelledby="settings-title"><h2 id="settings-title">Workspace settings</h2><p>Preferences for <strong>{workspace.workspace.name}</strong>. Changes stay on this computer.</p>
    <form onSubmit={event=>{event.preventDefault();onSave(workspace.settings.reducedMotion,intent);}}><IntentChoice value={intent} onChange={setIntent}/><p>This is a starting point, not a permanent mode. All available workspace actions stay accessible.</p><button disabled={busy||intent===workspace.settings.intent} type="submit">Save starting point</button></form>
    <form onSubmit={event=>{event.preventDefault();onSave(!workspace.settings.reducedMotion,workspace.settings.intent);}}><h3>Motion</h3><p>Reduced motion: <strong>{workspace.settings.reducedMotion?'On':'Off'}</strong></p><p>Suppress animations and smooth scrolling while this workspace is open. Your system’s reduced-motion preference is also respected.</p><button disabled={busy} type="submit">{workspace.settings.reducedMotion?'Turn reduced motion off':'Turn reduced motion on'}</button></form>
    <h3>AI setup</h3>
    {showSetup
      ? <ChooseAi client={client} workspaceId={workspace.workspace.id} reducedMotion={workspace.settings.reducedMotion} savedLocalAi={savedLocalAi} variant="settings" disabled={busy} onDone={()=>setShowSetup(false)} onLocalAiChanged={setSavedLocalAi} />
      : <><p>{savedLocalAi ? <>Local AI saved: <strong>{savedLocalAi.model}</strong> on <code>{savedLocalAi.endpoint}</code>. Ask opens with this runtime and model.</> : 'No local AI setup saved. Ask opens with its default local runtime.'}</p><p>Use AI setup to run a model on this computer, connect an online AI provider, or remove a saved local setup. Existing providers, models, and budgets are kept.</p><button disabled={busy} onClick={()=>setShowSetup(true)}>Change AI setup</button></>}
    <details><summary>Review privacy limits</summary><PrivacyReview/></details>
  </section>;
}
