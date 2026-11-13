import { useEffect, useState } from 'react';
import type { Client, MemoryMetadata } from '@anansi/contracts';
import type { View } from './Navigation';

export type CreateSection = 'ideas' | 'collider' | 'swarm' | 'forge';

export type CreateTask = {
  id: CreateSection;
  title: string;
  explanation: string;
  advancedLabel: string;
};

export const CREATE_TASKS: CreateTask[] = [
  {
    id: 'ideas',
    title: 'Develop an idea',
    explanation: 'Turn a topic into a set of evaluated product concepts for a project.',
    advancedLabel: 'Ideas',
  },
  {
    id: 'collider',
    title: 'Combine ideas',
    explanation: 'Blend concepts, memories, and sources into new combinations and test whether they hold together.',
    advancedLabel: 'LEXI-COLLIDER',
  },
  {
    id: 'swarm',
    title: 'Explore customer reactions',
    explanation: 'See how different kinds of customers might respond to an idea before you build it.',
    advancedLabel: 'SwarmTank',
  },
  {
    id: 'forge',
    title: 'Prepare a prototype',
    explanation: 'Turn an approved concept into a reviewable source package and export. Code is never run here.',
    advancedLabel: 'Product Forge',
  },
];

export function Create({
  client,
  workspaceId,
  onNavigate,
  onOpenProject,
}: {
  client: Client;
  workspaceId: string;
  onNavigate: (view: View) => void;
  onOpenProject: (projectId: string, section: CreateSection) => void;
}) {
  const [task, setTask] = useState<CreateTask | null>(null);
  const [projects, setProjects] = useState<MemoryMetadata[]>([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [newName, setNewName] = useState('');
  const [providerConfigured, setProviderConfigured] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [list, status] = await Promise.all([
          client.listMemories(workspaceId, { kind: 'project' }),
          client.providersStatus(workspaceId),
        ]);
        if (!live) return;
        setProjects(list.memories);
        setProviderConfigured(status.providers.length > 0);
      } catch (err) {
        if (live) {
          setProjects([]);
          setProviderConfigured(null);
          setError(err instanceof Error ? err.message : 'Could not load projects.');
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [client, workspaceId]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function chooseTask(next: CreateTask) {
    setTask(next);
    setError('');
    setNotice('');
  }

  function continueWithProject(projectId: string) {
    if (task) onOpenProject(projectId, task.id);
  }

  return (
    <section className="card" aria-labelledby="create-title" aria-busy={busy}>
      <h2 id="create-title">Create</h2>
      <p>Start with a plain task. Each one opens the matching workspace tool with your project ready.</p>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      <ul className="create-tasks" aria-label="Creation tasks">
        {CREATE_TASKS.map((candidate) => (
          <li key={candidate.id}>
            <button
              type="button"
              className="secondary"
              aria-pressed={task?.id === candidate.id}
              onClick={() => chooseTask(candidate)}
            >
              {candidate.title}
            </button>{' '}
            <span>
              {candidate.explanation} <em>({candidate.advancedLabel})</em>
            </span>
          </li>
        ))}
      </ul>

      {task && (
        <section aria-labelledby="create-project-title">
          <h3 id="create-project-title">{task.title} — choose a project</h3>
          <p>All four tasks work inside a project, so your work stays organized and reviewable.</p>
          {providerConfigured === false && (
            <p role="status" className="notice">
              This task needs a connected AI provider. The workspace tool will
              explain what is missing, and nothing is charged without your
              approval. <button type="button" className="text-button" onClick={() => onNavigate('settings')}>Set up AI</button>
            </p>
          )}
          {providerConfigured === null && !error && (
            <p className="help">Provider status could not be checked. The workspace tool will explain what is needed.</p>
          )}
          {projects.length ? (
            <fieldset>
              <legend>Choose project</legend>
              {projects.map((project) => (
                <label key={project.id} className="check-label">
                  <input
                    type="radio"
                    name="create-project"
                    value={project.id}
                    checked={selectedProject === project.id}
                    onChange={() => setSelectedProject(project.id)}
                  />
                  {project.title}
                </label>
              ))}
              <div className="actions">
                <button type="button" disabled={busy || !selectedProject} onClick={() => continueWithProject(selectedProject)}>
                  Continue with this project
                </button>
              </div>
            </fieldset>
          ) : (
            <p>No projects yet. Create one to continue.</p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const saved = await client.createMemory(
                  workspaceId,
                  { title: newName.trim(), body: '', privacy: 'private', confidence: null, eventDate: null, validFrom: null, validUntil: null, sourceReferences: [] },
                  'project',
                );
                setNotice(`Project “${newName.trim()}” created.`);
                setNewName('');
                continueWithProject(saved.memory.id);
              });
            }}
          >
            <label htmlFor="create-project-name">Or create a project</label>
            <input
              id="create-project-name"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              required
              maxLength={200}
              autoComplete="off"
              placeholder="Project name"
            />
            <div className="actions">
              <button type="submit" disabled={busy || !newName.trim()}>Create project and continue</button>
              <button type="button" className="secondary" onClick={() => setTask(null)}>Back to tasks</button>
            </div>
          </form>
        </section>
      )}
    </section>
  );
}
