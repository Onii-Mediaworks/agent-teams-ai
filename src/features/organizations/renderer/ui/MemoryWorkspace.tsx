import { useEffect, useRef, useState } from 'react';

import { Button } from '@renderer/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@renderer/components/ui/dialog';
import { Input } from '@renderer/components/ui/input';
import { Textarea } from '@renderer/components/ui/textarea';

import type {
  KnowledgeResult,
  WorkspaceRecord,
  WorkspaceScope,
} from '@features/scoped-memory/contracts';

const WorkspacePanel = ({ team, scope }: { team: string; scope: WorkspaceScope }) => {
  const api = window.electronAPI.organizations;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [rows, setRows] = useState<WorkspaceRecord[]>([]);
  const [versions, setVersions] = useState<WorkspaceRecord[]>([]);
  const [body, setBody] = useState('');
  const [message, setMessage] = useState('');
  const [knowledge, setKnowledge] = useState<KnowledgeResult | null>(null);
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const current = versions[0];
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let keep = true;
    setRows([]);
    setKnowledge(null);
    void api
      .memoryWorkspace?.(team, { scope, action: 'search', query, kind })
      .then((result) => {
        if (keep) setRows(result);
      })
      .catch((error: Error) => {
        if (keep) setMessage(error.message);
      });
    return () => {
      keep = false;
    };
  }, [api, team, scope, query, kind, refresh]);
  const run = async (work: () => Promise<void>) => {
    setMessage('');
    setPending(true);
    try {
      await work();
    } catch (error) {
      if (active.current) setMessage(error instanceof Error ? error.message : 'Request failed.');
    } finally {
      if (active.current) setPending(false);
    }
  };
  return (
    <div className="space-y-3">
      <Input
        aria-label="Search memory"
        placeholder="Search memory or corporate knowledge"
        value={query}
        disabled={pending}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="flex flex-wrap gap-1">
        {['', 'note', 'decision', 'evidence', 'handoff'].map((value) => (
          <Button
            key={value}
            size="sm"
            variant={kind === value ? 'default' : 'outline'}
            onClick={() => setKind(value)}
          >
            {value || 'All types'}
          </Button>
        ))}
      </div>
      <div className="max-h-40 overflow-auto">
        {rows.length === 0
          ? 'No matching memory records.'
          : rows.map((row) => (
              <Button
                key={row.id}
                disabled={pending}
                variant="ghost"
                className="block max-w-full truncate"
                onClick={() =>
                  void run(async () => {
                    const history = await api.memoryWorkspace!(team, {
                      scope,
                      action: 'history',
                      id: row.id,
                    });
                    setVersions(history);
                    setBody(history[0].body);
                  })
                }
              >
                {row.kind} · {row.body.slice(0, 100)}
              </Button>
            ))}
      </div>
      {current && (
        <section className="space-y-2">
          <p>
            {current.provenance} · Version {current.version} · {current.author} · {current.updated}
          </p>
          <Textarea
            aria-label="Memory text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <Button
            disabled={pending || !body.trim() || body === current.body}
            onClick={() =>
              void run(async () => {
                const saved = await api.memoryWorkspace!(team, {
                  scope,
                  action: 'save',
                  id: current.id,
                  version: current.version,
                  body,
                });
                setVersions([saved[0], ...versions]);
                setRefresh((x) => x + 1);
                setMessage('Saved version ' + saved[0].version);
              })
            }
          >
            {scope === 'global' ? 'Save to global memory' : 'Save changes'}
          </Button>
          {(['organization', 'global'] as const)
            .filter((target) => scope !== 'global' && target !== scope)
            .map((target) => (
              <Button
                key={target}
                disabled={pending || body !== current.body}
                variant="outline"
                onClick={() =>
                  void run(async () => {
                    await api.memoryWorkspace!(team, {
                      scope,
                      action: 'share',
                      target,
                      id: current.id,
                      version: current.version,
                    });
                    setMessage('Shared version ' + current.version + ' to ' + target + ' memory.');
                  })
                }
              >
                Share saved version to {target}
              </Button>
            ))}
          {versions.length > 1 && (
            <details>
              <summary>Version history</summary>
              {versions.slice(1).map((v) => (
                <p key={v.version}>
                  Version {v.version} · {v.author} · {v.updated}
                  <br />
                  {v.body}
                </p>
              ))}
            </details>
          )}
        </section>
      )}
      {scope !== 'global' && (
        <section>
          <Button
            variant="outline"
            disabled={pending || !query.trim()}
            onClick={() =>
              void run(async () => {
                setKnowledge(null);
                setKnowledge(await api.knowledgeLookup!(team, { scope, action: 'search', query }));
              })
            }
          >
            Search corporate knowledge
          </Button>
          {knowledge &&
            (!knowledge.connected ? (
              <p>No corporate knowledge connector is configured.</p>
            ) : (
              <>
                {knowledge.citations.length === 0 && !knowledge.document && (
                  <p>No accessible sources found.</p>
                )}
                {knowledge.citations.map((hit) => (
                  <div key={hit.id}>
                    <a href={hit.url} target="_blank" rel="noreferrer">
                      {hit.title}
                    </a>{' '}
                    <Button
                      disabled={pending}
                      onClick={() =>
                        void run(async () => {
                          setKnowledge(null);
                          setKnowledge(
                            await api.knowledgeLookup!(team, { scope, action: 'read', id: hit.id })
                          );
                        })
                      }
                    >
                      Read source
                    </Button>
                  </div>
                ))}
                {knowledge.document && (
                  <article>
                    <a href={knowledge.document.url} target="_blank" rel="noreferrer">
                      {knowledge.document.title}
                    </a>
                    <p className="whitespace-pre-wrap">{knowledge.document.text}</p>
                  </article>
                )}
              </>
            ))}
        </section>
      )}
      <p role="status">{message}</p>
    </div>
  );
};
export const MemoryWorkspace = ({ team }: { team: string }) => {
  const [scope, setScope] = useState<WorkspaceScope>('team');
  if (!window.electronAPI?.organizations?.memoryWorkspace) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Open memory workspace</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-auto">
        <DialogHeader>
          <DialogTitle>Memory workspace</DialogTitle>
          <DialogDescription>{team}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          {(['team', 'organization', 'global'] as const).map((s) => (
            <Button
              size="sm"
              key={s}
              onClick={() => setScope(s)}
              variant={scope === s ? 'default' : 'outline'}
            >
              {s}
            </Button>
          ))}
        </div>
        <WorkspacePanel key={scope + team} team={team} scope={scope} />
      </DialogContent>
    </Dialog>
  );
};
