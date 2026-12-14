// SPDX-License-Identifier: MIT
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useStudio } from '../state/StudioContext';
import { EmptyState, Notice, PageHeading } from '../components/UI';
import { isStudyIntent, recipesFor, studyIntents, type StudyRecipe } from './recipes';
import { intentIcons } from './intentIcons';
import { studyStore } from './studyStore';
import './study.css';

/**
 * Starting a study takes one choice of kind (Assess, Compare or Explore) and
 * one choice of recipe. The project is asked for only when there is more than one.
 */
export function StartStudyPage() {
  const { projects } = useStudio();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const intentParam = params.get('intent');
  const intent = isStudyIntent(intentParam) ? studyIntents.find(item => item.id === intentParam)! : null;
  const requestedProject = params.get('project');
  const [projectId, setProjectId] = useState(projects.some(project => project.id === requestedProject) ? requestedProject! : projects[0]?.id ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!projects.length) {
    return <EmptyState title="Create a project first" action={<Link className="pc-button pc-button--primary" to="/projects/new">Create a project</Link>}>A study belongs to a project. Create one, then come back here to start your study.</EmptyState>;
  }

  async function start(recipe: StudyRecipe) {
    setBusy(true); setError('');
    try {
      const study = await studyStore.create(projectId, recipe.id);
      navigate(`/projects/${projectId}/studies/${study.id}/question`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The study could not be created.');
      setBusy(false);
    }
  }

  if (!intent) {
    return <>
      <PageHeading eyebrow="NEW STUDY" title="What do you want to find out?" description="Pick one. You can change the details of your study later."/>
      <ul className="study-choices">
        {studyIntents.map(item => <li key={item.id}>
          <Link className="study-choice study-choice--icon" to={`/studies/new?intent=${item.id}${requestedProject ? `&project=${requestedProject}` : ''}`}>
            <img src={intentIcons[item.id]} alt=""/><strong>{item.title}</strong><span>{item.description}</span><ArrowRight size={16} aria-hidden="true"/>
          </Link>
        </li>)}
      </ul>
    </>;
  }

  return <>
    <Link className="text-link" to={`/studies/new${requestedProject ? `?project=${requestedProject}` : ''}`}><ArrowLeft size={14}/>Back</Link>
    <PageHeading eyebrow={`NEW STUDY · ${intent.title.toUpperCase()}`} title="Choose how to set up your study" description={intent.description}/>
    {projects.length > 1 && <div className="pc-field study-project">
      <label htmlFor="study-project">Project</label>
      <select id="study-project" className="pc-input" value={projectId} onChange={event => setProjectId(event.target.value)}>
        {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select>
    </div>}
    {error && <Notice tone="danger">{error}</Notice>}
    <ul className="study-choices">
      {recipesFor(intent.id).map(recipe => <li key={recipe.id}>
        <button type="button" className="study-choice" disabled={busy} onClick={() => void start(recipe)}>
          <strong>{recipe.title}</strong><span>{recipe.description}</span><ArrowRight size={16} aria-hidden="true"/>
        </button>
      </li>)}
    </ul>
  </>;
}
