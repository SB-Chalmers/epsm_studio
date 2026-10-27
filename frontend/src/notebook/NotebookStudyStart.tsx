// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PageHeading } from '../components/UI';
import { useStudio } from '../state/StudioContext';
import type { NotebookIntent } from './model';
import assessIcon from '../../../design/pocket-cad/journey-icons/svg/study-assess.svg';
import compareIcon from '../../../design/pocket-cad/journey-icons/svg/study-compare.svg';
import exploreIcon from '../../../design/pocket-cad/journey-icons/svg/study-explore.svg';
import './notebook.css';
import './notebook-study-start.css';

export function notebookEntry(value: string | null): NotebookIntent | null {
  return value === 'assess' || value === 'compare' || value === 'explore' ? value : null;
}
export const notebookEntryQuery = (entry: NotebookIntent | null) => entry ? `?entry=${entry}` : '';
export const notebookEntryName = (entry: NotebookIntent) => ({ assess: 'Assess', compare: 'Compare', explore: 'Explore' })[entry];
const entryIcons = { assess: assessIcon, compare: compareIcon, explore: exploreIcon };

/** Pick application context before creating any scientific Study document. */
export function NotebookStudyStart() {
  const { account, projects } = useStudio(), location = useLocation(), navigate = useNavigate();
  const entry = notebookEntry(new URLSearchParams(location.search).get('entry'));
  const [selected, setSelected] = useState('');
  const chosen = projects.find(project => project.id === selected);
  useEffect(() => setSelected(''), [account?.id]);
  if (!projects.length) return <Navigate to={`/projects/new${notebookEntryQuery(entry)}`} replace/>;
  return <div className="nb-study-start">
    <Link to="/home" className="nb-back"><ArrowLeft size={14}/>Home</Link>
    <PageHeading eyebrow="NEW STUDY" title="Choose a project" description="Choose where this study belongs, then select a recipe for your question."/>
    {entry && <div className="nb-study-start-context"><img src={entryIcons[entry]} alt=""/><div><span>YOUR STARTING POINT</span><strong>{notebookEntryName(entry)}</strong></div></div>}
    <form onSubmit={event => { event.preventDefault(); if (chosen) navigate(`/projects/${chosen.id}/studies/new${notebookEntryQuery(entry)}`); }}>
      <fieldset className="nb-study-projects"><legend>Existing projects</legend>{projects.map(project => <label key={project.id} className={selected === project.id ? 'is-selected' : ''}>
        <input type="radio" name="study-project" value={project.id} checked={selected === project.id} onChange={() => setSelected(project.id)} aria-label={project.name}/>
        <span><strong>{project.name}</strong><small>{project.description || 'A place for your next research question.'}</small></span>
      </label>)}</fieldset>
      <div className="nb-study-start-actions"><Link className="pc-button" to={`/projects/new${notebookEntryQuery(entry)}`}><Plus size={14}/>Create a new project</Link><button className="pc-button pc-button--primary" disabled={!chosen}>Continue with selected project<ArrowRight size={14}/></button></div>
    </form>
    <p className="nb-caption">A project selection does not create a study. The scientific draft starts when you choose a recipe or preset.</p>
  </div>;
}
