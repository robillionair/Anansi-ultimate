import { Jobs } from './Jobs';
import { Backups } from './Backups';
import { Mcp } from './Mcp.tsx';
import { Notes } from './Notes';
import { Memory } from './Memory';
import { Search } from './Search';
import { Projects } from './Projects';
import { Tasks } from './Tasks';
import { People } from './People';
import { KnowledgeRecords } from './KnowledgeRecords';
import { Documents } from './Documents.tsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Client, Intent, WorkspaceDetails, WorkspaceList } from '@anansi/contracts';
import { Navigation, listedIn, modeHome, type UiMode, type View } from './Navigation';
import { Chat } from './Chat';
import { Knowledge } from './Knowledge';
import { Create, type CreateSection } from './Create';
import { IntentChoice, Onboarding, intents } from './Onboarding';
import { Settings } from './Settings';
import { Vault } from './Vault';
import { LocalModels } from './LocalModels';
import { MiniSetup } from './MiniSetup.tsx';
import { AskAnansi } from './AskAnansi';
import { Dashboard } from './Dashboard.tsx';
import { LarpToggle } from './larp-mode/LarpToggle.tsx';
import { LarpHud } from './larp-mode/LarpHud.tsx';
import { useLarpModeStore,setLarpMode } from './larp-mode/store.ts';
import {isLarpDemoBuild,loadLarpDemo} from './larp-mode/demoMode.ts';
import {reportMemorySnapshot} from './larp-mode/telemetryProducers.ts';
import { Providers } from './Providers';
import { Decisions } from './Decisions.tsx';
import { DEMO_DECISIONS, proposedMemoryCards } from './decisions.ts';

export function Workspace({client,native,connection,connected,busy:connecting}:{client:Client|null;native:boolean;connection:ReactNode;connected:boolean;busy:boolean}) {
  const [view,setView]=useState<View>('workspace');
  const [list,setList]=useState<WorkspaceList['workspaces']>([]);
  const [workspace,setWorkspace]=useState<WorkspaceDetails|null>(null);
  const [intent,setIntent]=useState<Intent>('explore');
  const [choosing,setChoosing]=useState(false);
  const [name,setName]=useState('');
  const [selected,setSelected]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const title=useRef<HTMLHeadingElement>(null);
  const [focusRevision,setFocusRevision]=useState(0);
  const [decisionsCount,setDecisionsCount]=useState(DEMO_DECISIONS.length);
  const [projectFocus,setProjectFocus]=useState<{projectId:string;section:'walk'|'collider'|CreateSection}|null>(null);
  function navigate(next:View,preserveFocus=false){if(!preserveFocus)setProjectFocus(null);setView(next);setNotice('');setError('');setFocusRevision(value=>value+1);}
  function openProjectFocus(projectId:string,section:'walk'|'collider'|CreateSection){setProjectFocus({projectId,section});navigate('projects',true);}
  const prevReady=useRef(false);
  const ready=workspace?.settings.onboardingComplete??false;
  const mode:UiMode=workspace?.settings.uiMode==='advanced'?'advanced':'normal';
  useEffect(()=>{if(!prevReady.current&&ready&&view==='workspace')navigate(modeHome(mode));prevReady.current=ready;},[ready,view,mode]);
  useEffect(()=>{title.current?.focus();},[focusRevision]);
  useEffect(()=>{if(!client||!workspace||!ready)return;let active=true;client.listMemories(workspace.workspace.id,{offset:0,limit:100}).then(list=>{if(active)setDecisionsCount(DEMO_DECISIONS.length+proposedMemoryCards(list.memories).length);}).catch(()=>{});return()=>{active=false;};},[client,workspace?.workspace.id,ready,view]);
  async function refresh(){if(client)setList((await client.listWorkspaces()).workspaces);}
  async function run(action:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await action();}catch(error){setError(error instanceof Error?error.message:'Workspace unavailable. Retry the operation.');}finally{setBusy(false);}}
  useEffect(()=>{setWorkspace(null);setList([]);setSelected('');setChoosing(false);setError('');setNotice('');if(client)void run(refresh);},[client]);
  useEffect(()=>{
    if(!client||!isLarpDemoBuild())return;
    let active=true;
    void loadLarpDemo(client).then(({opened,memories})=>{
      if(!active)return;
      reportMemorySnapshot(memories);setWorkspace(opened);setSelected(opened.workspace.id);setIntent(opened.settings.intent);setView('memory');setError('');setLarpMode(true);
    }).catch(error=>{if(active)setError(error instanceof Error?error.message:'Demo startup failed.');});
    return()=>{active=false;};
  },[client]);
  async function refreshLarpMemory(){if(client&&workspace){const snapshot=await client.listMemories(workspace.workspace.id,{offset:0,kind:view==='notes'?'note':'memory'});reportMemorySnapshot(snapshot.memories);}}
  useEffect(()=>{document.documentElement.dataset.reducedMotion=String(workspace?.settings.reducedMotion??false);return()=>{delete document.documentElement.dataset.reducedMotion;};},[workspace?.settings.reducedMotion]);
  const larpOn=useLarpModeStore();
  const heading=view==='decisions'?'Decisions':view==='chat'?'Chat':view==='knowledge'?'My knowledge':view==='create'?'Create':view==='dashboard'?'Dashboard':view==='providers'?'AI providers':view==='mcp'?'App connections':view==='ask'?'Ask ANANSI':view==='models'?'Local AI models':view==='search'?'Search your workspace':view==='backups'?'Your backups':view==='jobs'?'Your jobs and exports':view==='notes'?'Your notes':view==='memory'?'Your memories':view==='documents'?'Your documents':view==='projects'?'Your projects':view==='tasks'?'Your tasks':view==='people'?'Your contacts':view==='records'?'Knowledge records':view==='connection'?'Your local connection':view==='settings'?'Make it yours':ready?workspace!.workspace.name:'Welcome to ANANSI';
  return <div className="shell"><a className="skip-link" href="#main">Skip to main content</a><aside><a className="brand" href="#main"><span className="mark">A</span> ANANSI<span className="edition">ULTIMATE</span></a><Navigation view={view} hasWorkspace={ready} mode={mode} onNavigate={navigate} decisionsCount={decisionsCount}/><p className="edition-label">{native?'Windows desktop':'Browser edition'}<br/>Development preview</p></aside>
    <main id="main" tabIndex={-1}><header><span className="eyebrow">YOUR PRIVATE STARTING POINT</span><span className="larp-header-group"><span className={'badge '+(connected?'ready':'')} role="status">{connecting?'Checking…':connected?'Connected':'Not connected'}</span><button type="button" className="connection-button" onClick={()=>navigate('connection')}>Connection details</button><LarpToggle/></span></header><h1 ref={title} tabIndex={-1}>{heading}</h1><p className="intro">{view==='connection'?'Check your connection or pair this browser with your computer.':view==='decisions'?'One calm decision at a time. ANANSI brings the problem, you make the call.':view==='dashboard'?'Your workspace at a glance — a few meaningful actions, nothing more.':ready?'Your workspace is ready. Save memories, explore ideas or prepare source for review in a project.':'Your memory, ideas, AI, and products—all in one private workspace.'}</p>
    {view==='connection'||!client?<>{!client&&view!=='connection'&&<p>Connect locally to create or reopen a workspace. No cloud account is needed.</p>}{view==='connection'&&client&&!ready&&<div className="actions"><button type="button" className="secondary" onClick={()=>navigate('workspace')}>Back to workspace setup</button></div>}{connection}</>:<>
      {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
      {view==='decisions'&&workspace&&ready?<Decisions key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} onNavigate={navigate} onCountChange={setDecisionsCount}/>:
       view==='chat'&&workspace&&ready?<Chat key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} onNavigate={navigate}/>:
       view==='knowledge'&&workspace&&ready?<Knowledge key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} workspaceName={workspace.workspace.name} onNavigate={navigate}/>:
       view==='create'&&workspace&&ready?<Create key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} onNavigate={navigate} onOpenProject={openProjectFocus}/>:
       view==='ask'&&workspace&&ready?<AskAnansi key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='dashboard'&&workspace&&ready?<Dashboard key={workspace.workspace.id} client={client} workspace={workspace} onNavigate={navigate} onOpenProject={openProjectFocus} onManageWorkspace={()=>navigate('workspace')}/>:
       view==='models'&&client?<><MiniSetup/><LocalModels key="models" client={client}/></>:
       view==='providers'&&workspace&&ready?<Providers key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='mcp'&&workspace&&ready?<Mcp key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='backups'&&workspace&&ready?<Backups key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:view==='jobs'&&workspace&&ready?<Jobs key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} native={native}/>:view==='notes'&&workspace&&ready?<Notes key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='memory'&&workspace&&ready?<Memory key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='search'&&workspace&&ready?<Search key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='projects'&&workspace&&ready?<Projects key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} onNavigateToAsk={()=>navigate('ask')} focusProjectId={projectFocus?.projectId} focusSection={projectFocus?.section} onFocusConsumed={()=>setProjectFocus(null)}/>:
       view==='tasks'&&workspace&&ready?<Tasks key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='people'&&workspace&&ready?<People key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='records'&&workspace&&ready?<KnowledgeRecords key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id}/>:
       view==='documents'&&workspace&&ready?<Documents key={workspace.workspace.id} client={client} workspaceId={workspace.workspace.id} onNavigate={navigate}/>:
       view==='settings'&&workspace&&ready?<Settings client={client} workspace={workspace} busy={busy} mode={mode} onNavigate={navigate} onModeChange={(next)=>void run(async()=>{const updated=await client.updateSettings(workspace.workspace.id,workspace.settings.reducedMotion,{uiMode:next});setWorkspace(updated);if(!listedIn(next,view))navigate(modeHome(next));setNotice(next==='advanced'?'Detailed view on. All tools are listed in the navigation.':'Simple view on. Your work is unchanged.');})} onSave={(motion,intent)=>void run(async()=>{setWorkspace(await client.updateSettings(workspace.workspace.id,motion,{intent}));setNotice('Workspace preferences saved.');})}/>:
       workspace?(ready?<><section className="card" aria-labelledby="workspace-title"><h2 id="workspace-title">Your local workspace</h2><p className="workspace-id">Workspace ID: <code>{workspace.workspace.id}</code></p><p>Starting point: <strong>{intents.find(choice=>choice.id===workspace.settings.intent)!.label}</strong></p><p>Saved: your workspace name, starting point and motion preference. You can manage projects, tasks, contacts, notes and memories. Open Create to develop ideas and prepare reviewable source with a configured provider. Generated code execution is unavailable.</p><div className="actions"><button onClick={()=>navigate('settings')}>Open settings</button><button className="secondary" disabled={busy} onClick={()=>{setWorkspace(null);setChoosing(true);void run(refresh);}}>Close workspace</button></div></section><Vault workspaceId={workspace.workspace.id} client={client} native={native} onRestored={()=>void run(refresh)}/></>:<Onboarding client={client} key={workspace.workspace.id} workspace={workspace} intent={workspace.settings.intent} busy={busy} onFinish={()=>void run(async()=>{const updated=await client.updateSettings(workspace.workspace.id,workspace.settings.reducedMotion,{onboardingComplete:true});setWorkspace(updated);navigate(modeHome(updated.settings.uiMode==='advanced'?'advanced':'normal'));})}/>):<section className="card" aria-labelledby="welcome-title" aria-busy={busy}>
        {!choosing?<><p className="eyebrow">STEP 1 OF 4</p><h2 id="welcome-title">Choose your starting point</h2><IntentChoice value={intent} onChange={setIntent}/><p>You can change this later. Your choice does not start an AI task.</p><button disabled={busy} onClick={()=>{setChoosing(true);setFocusRevision(value=>value+1);}}>Continue to workspace</button></>:<><p className="eyebrow">STEP 2 OF 4</p><h2 id="welcome-title">Create or reopen a workspace</h2><p>Your starting point: {intents.find(choice=>choice.id===intent)!.label}.</p><form onSubmit={event=>{event.preventDefault();void run(async()=>{const created=await client.createWorkspace(name);setWorkspace(created);setName('');const updated=await client.updateSettings(created.workspace.id,false,{intent});setWorkspace(updated);});}}><label htmlFor="workspace-name">New workspace name</label><input id="workspace-name" value={name} onChange={event=>setName(event.target.value)} required maxLength={64} autoComplete="off" aria-describedby="name-help"/><p id="name-help" className="help">Use 1–64 ASCII letters, numbers, spaces, underscores or hyphens. Start with a letter or number.</p><button disabled={busy||!name} type="submit">Create workspace</button></form><button className="text-button" disabled={busy} onClick={()=>setChoosing(false)}>Change starting point</button></>}
        <form onSubmit={event=>{event.preventDefault();void run(async()=>{const opened=await client.openWorkspace(selected);setWorkspace(opened);setIntent(opened.settings.intent);});}}><label htmlFor="workspace-choice">Existing workspace</label><select id="workspace-choice" value={selected} onChange={event=>setSelected(event.target.value)} disabled={busy||!list.length}><option value="">Choose a workspace</option>{list.map(workspace=><option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select>{!list.length&&<p className="help">No local workspaces yet. Create one to get started.</p>}<div className="actions"><button disabled={busy||!selected} type="submit">Open workspace</button><button disabled={busy} type="button" className="secondary" onClick={()=>void run(refresh)}>Refresh workspaces</button></div></form>
      </section>}
    </>}
    <footer><strong>Local foundation · In development</strong><p>Workspace settings, notes, memory lifecycle, projects, tasks, entities and relationships work today. Workspace backups and restore preview are available. Project-scoped ideas, source revision and documented exports are available with a configured provider. Generated products are not executed, built or deployed here. This development preview is not production-certified.</p></footer></main>{larpOn&&<LarpHud client={client??undefined} workspaceId={workspace?.workspace.id} demo={isLarpDemoBuild()} onRefreshMemory={workspace?refreshLarpMemory:undefined}/>}</div>;
}
