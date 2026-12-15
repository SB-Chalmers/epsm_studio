// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Plus, Trash2 } from 'lucide-react';
import type { ProjectPageProps } from '../domain/types';
import { EmptyState, Loading, Notice, PageHeading, formatDate } from '../components/UI';
import { findRecipe } from './recipes';
import type { SavedStudy } from './store';
import { studyStore } from './studyStore';
import './study.css';

/** The studies saved in one project. Each one opens in the study notebook. */
export function ProjectStudiesPage({ project }: ProjectPageProps) {
  const [studies, setStudies] = useState<SavedStudy[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setStudies(await studyStore.list(project.id)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Your studies could not be loaded.'); setStudies([]); }
  }, [project.id]);
  useEffect(() => { void load(); }, [load]);

  async function remove(study: SavedStudy) {
    if (!window.confirm(`Delete "${study.document.metadata.name || 'Untitled study'}"? This can't be undone.`)) return;
    try { await studyStore.remove(project.id, study.id); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'The study could not be deleted.'); }
  }

  const start = <Link className="pc-button pc-button--primary" to={`/studies/new?project=${project.id}`}><Plus size={16}/>Start a study</Link>;
  return <>
    <PageHeading eyebrow="STUDIES" title="Your studies" description="Each study ends with a study bundle you can download." actions={studies?.length ? start : undefined}/>
    {error && <Notice tone="danger" onRetry={() => void load()}>{error}</Notice>}
    {studies === null ? <Loading label="Loading your studies…"/>
      : studies.length ? <div className="pc-table-wrap"><table className="pc-table">
        <caption className="visually-hidden">Studies in {project.name}</caption>
        <thead><tr><th>Study</th><th>Kind</th><th>Updated</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
        <tbody>{studies.map(study => {
          const name = study.document.metadata.name || 'Untitled study';
          return <tr key={study.id}>
            <th scope="row"><Link className="record-link" to={`/projects/${project.id}/studies/${study.id}`}>{name}</Link><small className="cell-detail">{study.document.protocol.question}</small></th>
            <td>{findRecipe(study.recipeId)?.title ?? '—'}</td>
            <td>{formatDate(study.updatedAt)}</td>
            <td className="study-row-actions">
              <Link to={`/projects/${project.id}/studies/${study.id}`} aria-label={`Open ${name}`}><ArrowUpRight size={17}/></Link>
              <button type="button" className="icon-button" aria-label={`Delete ${name}`} onClick={() => void remove(study)}><Trash2 size={16}/></button>
            </td>
          </tr>;
        })}</tbody>
      </table></div>
      : <EmptyState title="No studies yet" action={start}>Start a study to turn your question into a study bundle.</EmptyState>}
  </>;
}
