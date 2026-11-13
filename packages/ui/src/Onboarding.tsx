import { useEffect, useRef, useState } from 'react';
import type { Client, Intent, WorkspaceDetails } from '@anansi/contracts';
import { ChooseAi } from './ChooseAi';

export const intents: {id:Intent;label:string;description:string}[] = [
  {id:'second_memory',label:'Build my second memory',description:'Start with a place for your knowledge. Save and reopen local memories.'},
  {id:'invent_product',label:'Invent a product',description:'Open a project to generate ideas, discover opportunities and compare concepts.'},
  {id:'build_application',label:'Build an application',description:'Use Product Forge in a project to generate, revise and export source for review. Generated code does not run here.'},
  {id:'connect_ai',label:'Connect AI models',description:'Use Local Models or AI Providers after entering your workspace. Setup is optional.'},
  {id:'explore',label:'Explore ANANSI',description:'Get to know your local workspace and settings.'},
];
export function IntentChoice({value,onChange}:{value:Intent;onChange:(intent:Intent)=>void}) {
  return <fieldset><legend>What would you like to do?</legend><div className="intent-options">{intents.map(intent=><label className="intent-option" key={intent.id}><input type="radio" name="intent" value={intent.id} checked={value===intent.id} onChange={()=>onChange(intent.id)}/><span><strong>{intent.label}</strong><small>{intent.description}</small></span></label>)}</div></fieldset>;
}
export function PrivacyReview() {
  return <div className="privacy-review"><h3>Your privacy, plainly</h3><ul>
    <li>Workspace names and preferences stay on this computer. Onboarding makes no AI or cloud requests. Optional AI tasks send their inputs and selected context to the selected provider.</li>
    <li>The browser uses your paired local service. Pairing is kept in this tab’s memory and is forgotten on reload.</li>
    <li>Local file permissions protect access; this is not an encrypted vault. Application lock and disk encryption are different.</li>
    <li>Private, Standard and Public memory labels do not grant sharing consent or encrypt files. The Sealed vault requires separate native setup and authorization; ordinary workspace data remains plaintext. Plaintext workspace backups require separate consent.</li>
    <li>Continuing does not authorize future cloud sharing, model downloads or recording of drafts. Those require separate choices.</li>
  </ul></div>;
}
export function Onboarding({client,workspace,intent,busy,onFinish}:{client:Client;workspace:WorkspaceDetails;intent:Intent;busy:boolean;onFinish:()=>void}) {
  const [reviewed,setReviewed]=useState(false);
  const [step,setStep]=useState<'privacy'|'ai'>('privacy');
  const title=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{title.current?.focus();},[step]);
  const choice=intents.find(choice=>choice.id===intent)!;
  const savedLocalAi = workspace.settings.localAiEndpoint && workspace.settings.localAiModel
    ? { endpoint: workspace.settings.localAiEndpoint, model: workspace.settings.localAiModel }
    : null;
  return <section className="card" aria-labelledby="onboarding-title" aria-busy={busy}><p className="eyebrow">{step==='privacy'?'STEP 3 OF 4':'STEP 4 OF 4'}</p><h2 id="onboarding-title" ref={title} tabIndex={-1}>{step==='privacy'?'Review your privacy':'Choose AI setup'}</h2>
    <p><strong>{workspace.workspace.name}</strong> is stored locally. Your starting point: {choice.label}. You can change it in Settings.</p>
    {busy&&<p>Saving your workspace preferences…</p>}
    {step==='privacy'?<><PrivacyReview/><label className="check-label"><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)}/>I have reviewed these privacy limits</label><button disabled={!reviewed||busy} onClick={()=>setStep('ai')}>Continue to AI setup</button></>:<>
      <ChooseAi client={client} workspaceId={workspace.workspace.id} reducedMotion={workspace.settings.reducedMotion} savedLocalAi={savedLocalAi} variant="onboarding" disabled={busy} onDone={onFinish} onBackToPrivacy={()=>setStep('privacy')} />
    </>}
  </section>;
}
