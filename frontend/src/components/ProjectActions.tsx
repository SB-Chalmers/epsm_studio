// SPDX-License-Identifier: MIT
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { studioClient, studioDrafts } from '../data/client';
import { selectedBuildings, type Project } from '../domain/types';
import { EntityActions } from './EntityActions';
import { studyDisplayTitle } from '../domain/studyJourney';
import { EntityDialog } from './EntityDialog';
import { formatDate } from './UI';
import './project-study-actions.css';

interface ProjectActionsProps { project: Project; onRefresh: () => Promise<void>; onDeleted?: () => Promise<void>; }
type Mode = 'preview' | 'edit' | 'delete' | null;

export function ProjectActions({ project, onRefresh, onDeleted }: ProjectActionsProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [revision, setRevision] = useState(project.revision);
  const results = [...project.baselines, ...project.studies].reduce((count, item) => count + item.results.length, 0);
  const close = () => { if (!busy) { setMode(null); setError(''); } };
  function open(next: Mode) {
    setError(''); setMode(next);
    if (next === 'edit') { setName(project.name); setDescription(project.description); setRevision(project.revision); }
  }
  async function perform(operation: () => Promise<void>) {
    setBusy(true); setError('');
    try { await operation(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  async function duplicate() {
    await perform(async () => {
      const copy = await studioClient.duplicateProject(project.id);
      await onRefresh(); setMode(null); navigate(`/projects/${copy.id}`);
    });
  }
  async function save() {
    if (!name.trim()) { setError('Enter a project name.'); return; }
    await perform(async () => {
      await studioClient.updateProject(project.id, { name: name.trim(), description: description.trim() }, revision);
      await onRefresh(); setMode(null);
    });
  }
  async function remove() {
    await perform(async () => {
      await studioClient.deleteProject(project.id);
      // Finish behind any pending editor writes before leaving the deleted workspace.
      for (const key of [`buildings:${project.id}`, `add-buildings:${project.id}`, `baseline:${project.id}`, `study-new:${project.id}`, ...project.studies.map(study => `study-editor:${project.id}:${study.id}`)]) await studioDrafts.remove(key);
      setMode(null);
      if (location.pathname === `/projects/${project.id}` || location.pathname.startsWith(`/projects/${project.id}/`)) navigate('/projects', { replace: true });
      await (onDeleted ?? onRefresh)();
    });
  }
  return <div className="entity-controller">
    <EntityActions label={`project ${project.name}`} onPreview={() => open('preview')} onEdit={() => open('edit')} onDuplicate={() => void duplicate()} onDelete={() => open('delete')} disabled={busy} />
    {error && mode === null && <p className="pc-error" role="alert">{error}</p>}
    {mode && <EntityDialog open title={`${mode === 'preview' ? 'Preview' : mode === 'edit' ? 'Edit' : 'Delete'} project · ${project.name}`} onClose={close} wide={mode === 'preview'}>
      {error && <p className="pc-notice pc-status--danger" role="alert">{error}</p>}
      {mode === 'preview' && <div className="pc-stack">
        <div><h3>{project.name}</h3>{project.description && <p className="pc-muted">{project.description}</p>}</div>
        <dl className="entity-summary"><div><dt>Buildings</dt><dd>{selectedBuildings(project).length} simulation targets</dd></div><div><dt>Context</dt><dd>{project.contextBuildings.length} buildings</dd></div><div><dt>Saved inputs</dt><dd>Revision {project.revision}</dd></div><div><dt>Studies</dt><dd>{project.journeyStudies?.length ?? 0}</dd></div><div><dt>Site</dt><dd>{!project.buildings.length ? 'Buildings not configured' : project.route === 'map' ? 'Selected from map' : project.siteType === 'actual' ? 'Custom building at an actual site' : 'Custom building at a hypothetical site'}</dd></div></dl>
        <div className="pc-table-wrap"><table className="pc-table"><caption>Project studies</caption><thead><tr><th>Study</th><th>Status</th><th>Revision</th></tr></thead><tbody>{(project.journeyStudies ?? []).map(study => <tr key={study.id}><td><Link to={`/projects/${project.id}/studies/${study.id}/${study.matchedRunId ? 'results' : 'setup'}`} onClick={close}>{studyDisplayTitle(study)}</Link></td><td>{study.matchedRunId ? 'Verified example' : 'Unexecuted draft'}</td><td>Draft {study.revision}</td></tr>)}</tbody></table>{!project.journeyStudies?.length && <p className="pc-help">No studies yet.</p>}</div>
        <div className="pc-row"><Link className="pc-button pc-button--primary" to={`/projects/${project.id}`} onClick={close}>Open project</Link><Link className="pc-button" to={`/projects/${project.id}/buildings`} onClick={close}>Review buildings</Link><Link className="pc-button" to={`/projects/${project.id}/studies/new`} onClick={close}>Create study</Link></div>
      </div>}
      {mode === 'edit' && <form className="pc-stack" onSubmit={event => { event.preventDefault(); void save(); }}>
        <label className="pc-field">Project name<input className="pc-input" value={name} onChange={event => setName(event.target.value)} required maxLength={120} disabled={busy} autoFocus /></label>
        <label className="pc-field">Description<textarea className="pc-input" rows={4} value={description} onChange={event => setDescription(event.target.value)} disabled={busy} /></label>
        <p className="pc-help">Save these details in this browser’s private workspace.</p>
        <div className="pc-row"><button className="pc-button pc-button--primary" type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save project details'}</button><button className="pc-button" type="button" onClick={close} disabled={busy}>Cancel</button></div>
      </form>}
      {mode === 'delete' && <div className="pc-stack"><p>Delete <strong>{project.name}</strong>?</p><p>This removes its buildings, {project.studies.length + (project.journeyStudies?.length ?? 0)} studies, {project.baselines.length} baseline runs, {results} saved case results and recoverable browser drafts.</p><div className="pc-row"><button className="pc-button entity-confirm-delete" onClick={() => void remove()} disabled={busy}>{busy ? 'Deleting…' : 'Delete project'}</button><button className="pc-button" onClick={close} disabled={busy}>Keep project</button></div></div>}
    </EntityDialog>}
  </div>;
}

export function ProjectCard({ project, onRefresh, headingLevel = 2 }: ProjectActionsProps & { headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return <article className="project-tile entity-project-card">
    <div className="project-tile-art"><Building2 size={40} strokeWidth={1} /><span className="pc-badge">{!project.buildings.length ? 'New project' : project.route === 'map' ? 'Map selection' : project.siteType === 'actual' ? 'Actual site' : 'Custom building'}</span></div>
    <div className="entity-project-body"><Heading><Link className="entity-project-title" to={`/projects/${project.id}`}>{project.name}</Link></Heading><p>{project.description || 'Ready for a new question.'}</p><div className="tile-meta"><span>{selectedBuildings(project).length} buildings</span><span>{project.journeyStudies?.length ?? 0} studies</span><span>{formatDate(project.updatedAt)}</span></div></div>
    <footer className="entity-card-footer"><ProjectActions project={project} onRefresh={onRefresh} /></footer>
  </article>;
}
