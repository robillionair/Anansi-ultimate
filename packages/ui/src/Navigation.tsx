export type View = 'workspace'|'dashboard'|'settings'|'connection'|'memory'|'notes'|'projects'|'tasks'|'people'|'records'|'documents'|'jobs'|'backups'|'search'|'models'|'ask'|'providers'|'mcp'|'chat'|'knowledge'|'create'|'decisions';
export type UiMode = 'normal'|'advanced';
export const normalViews: View[] = ['chat','decisions','knowledge','create','projects','settings'];
export const advancedViews: View[] = ['dashboard','decisions','ask','projects','tasks','people','search','memory','notes','records','documents','jobs','backups','models','providers','mcp','settings','connection'];
export function listedIn(mode: UiMode, view: View): boolean {
  return mode === 'normal' ? normalViews.includes(view) : advancedViews.includes(view);
}
export function modeHome(mode: UiMode): View {
  return mode === 'normal' ? 'chat' : 'dashboard';
}
export const plannedGroups = [
  {name:'HOME',items:[]},
  {name:'KNOWLEDGE',items:['Files','Big Brain']},
  {name:'CREATE',items:['My Products']},
  {name:'VALIDATE',items:['SOMNIA','Experiments']},
  {name:'WORK',items:['Team Workspace','Automations']},
  {name:'SYSTEM',items:['AI Matrix','Integrations']},
];
export function Navigation({view,hasWorkspace,mode,onNavigate,decisionsCount=0}:{view:View;hasWorkspace:boolean;mode:UiMode;onNavigate:(view:View)=>void;decisionsCount?:number}) {
  if (mode === 'normal') {
    return <nav aria-label="Main navigation">
      <button disabled={!hasWorkspace} aria-current={view==='chat'?'page':undefined} onClick={()=>onNavigate('chat')}>Chat</button>
      <button disabled={!hasWorkspace} aria-current={view==='decisions'?'page':undefined} onClick={()=>onNavigate('decisions')}>Decisions{decisionsCount>0&&<span className="nav-badge" aria-label={decisionsCount+' decisions waiting'}>{decisionsCount}</span>}</button>
      <button disabled={!hasWorkspace} aria-current={view==='knowledge'?'page':undefined} onClick={()=>onNavigate('knowledge')}>My knowledge</button>
      <button disabled={!hasWorkspace} aria-current={view==='create'?'page':undefined} onClick={()=>onNavigate('create')}>Create</button>
      <button disabled={!hasWorkspace} aria-current={view==='projects'?'page':undefined} onClick={()=>onNavigate('projects')}>Projects</button>
      <button disabled={!hasWorkspace} aria-current={view==='settings'?'page':undefined} onClick={()=>onNavigate('settings')}>Settings</button>
      <details className="planned-tools"><summary>Explore planned tools</summary><p>These tools are not available yet.</p>{plannedGroups.map(group=><section key={group.name} aria-label={group.name+' planned tools'}><h3>{group.name}</h3><ul>{group.items.map(item=><li key={item}>{item} <span>Planned</span></li>)}</ul></section>)}<p>LEXI-COLLIDER will be part of the creative tools. GHOST-PROMPT will be an optional mode in supported editors, with separate consent.</p></details>
    </nav>;
  }
  return <nav aria-label="Main navigation">
    <p className="nav-group">HOME</p>
    <button disabled={!hasWorkspace} aria-current={view==='dashboard'?'page':undefined} onClick={()=>onNavigate('dashboard')}>Dashboard</button>
    <button disabled={!hasWorkspace} aria-current={view==='decisions'?'page':undefined} onClick={()=>onNavigate('decisions')}>Decisions{decisionsCount>0&&<span className="nav-badge" aria-label={decisionsCount+' decisions waiting'}>{decisionsCount}</span>}</button>
    <button disabled={!hasWorkspace} aria-current={view==='ask'?'page':undefined} onClick={()=>onNavigate('ask')}>Ask ANANSI</button>
    <p className="nav-group">WORK</p>
    <button disabled={!hasWorkspace} aria-current={view==='projects'?'page':undefined} onClick={()=>onNavigate('projects')}>Projects</button>
    <button disabled={!hasWorkspace} aria-current={view==='tasks'?'page':undefined} onClick={()=>onNavigate('tasks')}>Tasks</button>
    <button disabled={!hasWorkspace} aria-current={view==='people'?'page':undefined} onClick={()=>onNavigate('people')}>People</button>
    <p className="nav-group">KNOWLEDGE</p>
    <button disabled={!hasWorkspace} aria-current={view==='search'?'page':undefined} onClick={()=>onNavigate('search')}>Search</button>
    <button disabled={!hasWorkspace} aria-current={view==='memory'?'page':undefined} onClick={()=>onNavigate('memory')}>Memory</button>
    <button disabled={!hasWorkspace} aria-current={view==='notes'?'page':undefined} onClick={()=>onNavigate('notes')}>Notes</button>
    <button disabled={!hasWorkspace} aria-current={view==='records'?'page':undefined} onClick={()=>onNavigate('records')}>Records</button>
    <button disabled={!hasWorkspace} aria-current={view==='documents'?'page':undefined} onClick={()=>onNavigate('documents')}>Documents</button>
    <p className="nav-group">SYSTEM</p>
    <button disabled={!hasWorkspace} aria-current={view==='jobs'?'page':undefined} onClick={()=>onNavigate('jobs')}>Jobs and export</button>
    <button disabled={!hasWorkspace} aria-current={view==='backups'?'page':undefined} onClick={()=>onNavigate('backups')}>Backups</button>
    <button disabled={!hasWorkspace} aria-current={view==='models'?'page':undefined} onClick={()=>onNavigate('models')}>Local Models</button>
    <button disabled={!hasWorkspace} aria-current={view==='providers'?'page':undefined} onClick={()=>onNavigate('providers')}>AI Providers</button>
    <button disabled={!hasWorkspace} aria-current={view==='mcp'?'page':undefined} onClick={()=>onNavigate('mcp')}>App connections (MCP)</button>
    <button disabled={!hasWorkspace} aria-current={view==='settings'?'page':undefined} onClick={()=>onNavigate('settings')}>Settings</button>
    <button aria-current={view==='connection'?'page':undefined} onClick={()=>onNavigate('connection')}>Connection</button>
    <details className="planned-tools"><summary>Explore planned tools</summary><p>These tools are not available yet.</p>{plannedGroups.map(group=><section key={group.name} aria-label={group.name+' planned tools'}><h3>{group.name}</h3><ul>{group.items.map(item=><li key={item}>{item} <span>Planned</span></li>)}</ul></section>)}<p>LEXI-COLLIDER will be part of the creative tools. GHOST-PROMPT will be an optional mode in supported editors, with separate consent.</p></details>
  </nav>;
}
