import { useEffect, useState } from 'react';
import type { Client, MemoryMetadata } from '@anansi/contracts';
import type { View } from './Navigation';

type KindSection = {
  kind: string;
  title: string;
  view: View;
  emptyAction: string;
  emptyText: string;
};

const SECTIONS: KindSection[] = [
  { kind: 'document', title: 'Documents', view: 'documents', emptyAction: 'Add a document', emptyText: 'No documents yet. Add a document to make its contents available to Chat answers.' },
  { kind: 'note', title: 'Notes', view: 'notes', emptyAction: 'Write a note', emptyText: 'No notes yet. Write a note to save something Chat can answer from.' },
  { kind: 'memory', title: 'Memories', view: 'memory', emptyAction: 'Write a memory', emptyText: 'No memories yet. Write a memory to save something Chat can answer from.' },
];

const PAGE = 50;

export function Knowledge({
  client,
  workspaceId,
  workspaceName,
  onNavigate,
}: {
  client: Client;
  workspaceId: string;
  workspaceName: string;
  onNavigate: (view: View) => void;
}) {
  const [items, setItems] = useState<Record<string, MemoryMetadata[]>>({});
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    void (async () => {
      setBusy(true);
      setError('');
      try {
        const loaded: Record<string, MemoryMetadata[]> = {};
        const hasMore: Record<string, boolean> = {};
        for (const section of SECTIONS) {
          const result = await client.listMemories(workspaceId, { kind: section.kind, limit: PAGE });
          loaded[section.kind] = result.memories;
          hasMore[section.kind] = result.nextOffset != null;
        }
        if (!live) return;
        setItems(loaded);
        setMore(hasMore);
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : 'Could not load your saved knowledge.');
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [client, workspaceId]);

  return (
    <section className="card" aria-labelledby="knowledge-title" aria-busy={busy}>
      <h2 id="knowledge-title">My knowledge</h2>
      <p>
        Everything you have saved in this workspace: <strong>{workspaceName}</strong>.
        Nothing here is shared with other workspaces.
      </p>
      <p>
        Chat answers draw on saved documents, notes, memories, and records
        across the whole workspace. Sealed records are never sent to an AI.
        Project labels below show where a record belongs; they are kept for
        provenance.
      </p>
      <p>
        Chat does not automatically create knowledge. Only what you save here
        — or explicitly save from Chat — can be used as evidence for future
        answers.
      </p>
      {error && <p role="alert" className="error">{error}</p>}
      {SECTIONS.map((section) => {
        const list = items[section.kind] ?? [];
        const count = more[section.kind] ? `${PAGE}+` : `${list.length}`;
        return (
          <section key={section.kind} aria-labelledby={`knowledge-${section.kind}-title`}>
            <h3 id={`knowledge-${section.kind}-title`}>{section.title} ({count})</h3>
            {list.length ? (
              <ul aria-label={`Saved ${section.title.toLowerCase()}`}>
                {list.slice(0, 5).map((item) => (
                  <li key={item.id}>
                    {item.title} · {item.privacy} · {item.status}
                    {item.projectId ? <> · project <code>{item.projectId}</code></> : null}
                  </li>
                ))}
              </ul>
            ) : (
              !busy && <p>{section.emptyText}</p>
            )}
            <div className="actions">
              <button type="button" onClick={() => onNavigate(section.view)}>
                {list.length ? `Open ${section.title}` : section.emptyAction}
              </button>
            </div>
          </section>
        );
      })}
    </section>
  );
}
