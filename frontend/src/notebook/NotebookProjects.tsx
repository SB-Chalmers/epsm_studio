// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { studioClient } from '../data/client';
import type { Project } from '../domain/types';
import { useStudio } from '../state/StudioContext';
import { EntityDialog } from '../components/EntityDialog';
import { EmptyState, Notice, PageHeading, formatDate } from '../components/UI';
import type { NotebookAdapter } from './adapter';
import buildingIcon from '../../../design/pocket-cad/icons/svg/epsm_core.svg';
import './notebook.css';
import '../components/project-study-actions.css';

type ProjectDialog = { mode: 'edit' | 'delete'; project: Project; count: number | null } | null;
const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);

/** Project management uses existing application records and the fresh notebook store. */
export function NotebookProjects() {
  const { account, projects, refresh } = useStudio();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [adapter, setAdapter] = useState<NotebookAdapter | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<ProjectDialog>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [projectRemoved, setProjectRemoved] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    const token = ++generation.current;
    setLoading(true); setCounts({}); setAdapter(null); setError('');
    if (!account) { setLoading(false); return; }
    void (async () => {
      try {
        const client = await studioClient.notebook();
        const values = await Promise.allSettled(projects.map(async project => ({ id: project.id, count: (await client.list(project.id)).length })));
        if (token !== generation.current) return;
        setAdapter(client);
        const next: Record<string, number> = {};
        const failures: string[] = [];
        for (const value of values) {
          if (value.status === 'fulfilled') next[value.value.id] = value.value.count;
          else failures.push(message(value.reason));
        }
        setCounts(next);
        if (failures.length) setError(`Notebook counts could not be loaded. ${failures[0]}`);
      } catch (cause) { if (token === generation.current) setError(message(cause)); }
      finally { if (token === generation.current) setLoading(false); }
    })();
    return () => { if (generation.current === token) generation.current += 1; };
  }, [account?.id, projects, reload]);

  function close() { if (!busy) { setDialog(null); setError(''); } }
  function edit(project: Project) {
    setName(project.name); setDescription(project.description); setError('');
    setDialog({ mode: 'edit', project, count: null });
  }
  async function openDelete(project: Project) {
    setError(''); setProjectRemoved(false);
    setDialog({ mode: 'delete', project, count: null });
    try {
      const client = adapter ?? await studioClient.notebook();
      const count = (await client.list(project.id)).length;
      setDialog(current => current?.mode === 'delete' && current.project.id === project.id ? { ...current, count } : current);
    } catch (cause) { setError(message(cause)); }
  }
  async function perform(operation: () => Promise<void>) {
    setBusy(true); setError('');
    try { await operation(); }
    catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  async function saveDetails() {
    if (dialog?.mode !== 'edit' || !name.trim()) return;
    const current = dialog;
    await perform(async () => {
      await studioClient.updateProject(current.project.id, { name: name.trim(), description: description.trim() }, current.project.revision);
      await refresh(); setDialog(null); setReload(value => value + 1);
    });
  }
  async function duplicate(project: Project) {
    await perform(async () => {
      const copied = await studioClient.duplicateProject(project.id);
      await refresh(); navigate(`/projects/${copied.id}`);
    });
  }
  async function remove() {
    if (dialog?.mode !== 'delete' || dialog.count === null) return;
    const current = dialog;
    await perform(async () => {
      const client = adapter ?? await studioClient.notebook();
      if (!projectRemoved) {
        const freshCount = (await client.list(current.project.id)).length;
        if (freshCount !== current.count) {
          setDialog({ ...current, count: freshCount });
          throw new Error('The notebook count changed. Review the updated count before confirming deletion.');
        }
        await studioClient.deleteProject(current.project.id);
        setProjectRemoved(true);
      }
      await client.reset(current.project.id);
      await refresh(); setDialog(null); setReload(value => value + 1);
    });
  }

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = projects.filter(project => words.every(word => `${project.name} ${project.description}`.toLowerCase().includes(word)));
  return <>
    <PageHeading eyebrow="YOUR WORKSPACE" title="Projects" description="Keep related questions and study notebooks together."
      actions={<Link className="pc-button pc-button--primary" to="/projects/new"><Plus size={15} />New project</Link>} />
    {error && !dialog && <Notice tone="danger">{error}<button className="pc-button" onClick={() => setReload(value => value + 1)}>Retry notebook counts</button></Notice>}
    <div className="filter-bar">
      <label className="search-field pc-field" style={{ minWidth: 0 }}><span>Search projects</span><input className="pc-input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Project name or description" /></label>
      <Search size={17} aria-hidden="true" />
      <span className="muted">{filtered.length} project{filtered.length === 1 ? '' : 's'}</span>
    </div>
    {filtered.length ? <div className="project-grid">{filtered.map(project => <article className="project-tile entity-project-card" aria-label={`Project ${project.name}`} key={project.id}>
      <div className="project-tile-art"><img src={buildingIcon} width={64} height={64} alt="" /><span className="pc-badge">Project notebook</span></div>
      <div className="entity-project-body">
        <h2><Link className="entity-project-title" to={`/projects/${project.id}`}>{project.name}</Link></h2>
        <p>{project.description || 'Ready for a new research question.'}</p>
        <div className="tile-meta"><span>{counts[project.id] === undefined ? loading ? 'Loading notebooks…' : 'Notebook count unavailable' : `${counts[project.id]} notebook ${counts[project.id] === 1 ? 'study' : 'studies'}`}</span><span>{formatDate(project.updatedAt)}</span></div>
      </div>
      <footer className="entity-card-footer pc-row" style={{ flexWrap: 'wrap' }}>
        <Link className="pc-button" to={`/projects/${project.id}`}>Open project<ArrowRight size={13} /></Link>
        <button className="pc-button" onClick={() => edit(project)} disabled={busy} aria-label={`Edit project ${project.name}`}><Pencil size={13} />Edit</button>
        <button className="pc-button" onClick={() => void duplicate(project)} disabled={busy} aria-label={`Duplicate project inputs for ${project.name}`} title="Copy project inputs; notebook studies are not copied"><Copy size={13} />Duplicate inputs</button>
        <button className="pc-button" onClick={() => void openDelete(project)} disabled={busy} aria-label={`Delete project ${project.name}`}><Trash2 size={13} />Delete</button>
      </footer>
    </article>)}</div> : projects.length ? <EmptyState title="No matching projects" action={<button className="pc-button" onClick={() => setQuery('')}>Clear search</button>}>Try another project name or description.</EmptyState> : <EmptyState title="Start a project" action={<Link className="pc-button pc-button--primary" to="/projects/new">New project</Link>}>Create a place for your next research question.</EmptyState>}
    {dialog && <EntityDialog open title={`${dialog.mode === 'edit' ? 'Edit' : 'Delete'} project · ${dialog.project.name}`} onClose={close}>
      {error && <p className="pc-error" role="alert">{error}</p>}
      {dialog.mode === 'edit' ? <form className="pc-stack" onSubmit={event => { event.preventDefault(); void saveDetails(); }}>
        <label className="pc-field">Project name<input className="pc-input" required maxLength={120} autoFocus disabled={busy} value={name} onChange={event => setName(event.target.value)} /></label>
        <label className="pc-field">Description<textarea className="pc-input" rows={4} disabled={busy} value={description} onChange={event => setDescription(event.target.value)} /></label>
        <div className="pc-row"><button className="pc-button pc-button--primary" type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save project details'}</button><button className="pc-button" type="button" disabled={busy} onClick={close}>Cancel</button></div>
      </form> : <div className="pc-stack">
        <p>Delete <strong>{dialog.project.name}</strong>?</p>
        <p>{dialog.count === null ? 'Checking the current notebook count…' : `This removes the project, its inputs, ${dialog.count} notebook ${dialog.count === 1 ? 'study' : 'studies'} and their recoverable drafts.`}</p>
        {projectRemoved && <p className="pc-help">The project has been removed. Retry to finish removing its notebook drafts.</p>}
        <div className="pc-row"><button className="pc-button entity-confirm-delete" onClick={() => void remove()} disabled={busy || dialog.count === null}>{busy ? 'Deleting…' : projectRemoved ? 'Retry notebook cleanup' : 'Delete project and notebooks'}</button><button className="pc-button" disabled={busy} onClick={close}>{projectRemoved ? 'Close' : 'Keep project'}</button></div>
      </div>}
    </EntityDialog>}
  </>;
}
