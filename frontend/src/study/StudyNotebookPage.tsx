// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Download, Play, RotateCcw, Square } from 'lucide-react';
import { EmptyState, Notice, PageHeading } from '../components/UI';
import { downloadStudyBundle, studyBundleFilename } from './bundle';
import { engineChoices, setEngine, studyEngines } from './engines';
import { findRecipe } from './recipes';
import { studioClient } from '../data/client';
import { ACTIVE, describeRun, runClient, type Run, type RunCase } from '../data/runs';
import type { Building, Point } from '../domain/types';
import { buildingChoice, setSubject, studySubjectIds, syncSubjects } from './subjects';
import type { SavedStudy } from './store';
import { studyStore } from './studyStore';
import { describeLocation, setWeather, studyWeather, syncWeather, weatherYears } from './weather';
import './study.css';

export interface StudyStep {
  id: string;
  title: string;
  instruction: string;
}

/** The steps of a study, in the order a student works through them. */
export const studySteps: StudyStep[] = [
  { id: 'question', title: 'Your question', instruction: 'Name your study and write the question you want it to answer.' },
  { id: 'buildings', title: 'Buildings', instruction: 'Pick the buildings your study covers. Each one is studied on its own.' },
  { id: 'weather', title: 'Weather', instruction: 'Choose the year of measured weather your study uses. Studio takes it from the nearest SMHI weather stations to your project.' },
  { id: 'engines', title: 'Simulation engines', instruction: 'Choose which simulation engines calculate your study. Pick at least one. If you pick both, every case is calculated in each, so you can compare them.' },
  { id: 'download', title: 'Download', instruction: 'Download your study bundle. It is one file that you can hand in or run later.' },
  { id: 'results', title: 'Run and results', instruction: 'Run your study on the Studio server. Results appear here, one row per building, version and engine.' },
];

export function StudyNotebookPage() {
  const { id: projectId = '', studyId = '', step = '' } = useParams();
  const navigate = useNavigate();
  const [study, setStudy] = useState<SavedStudy | null>(null);
  const [buildings, setBuildings] = useState<Building[] | null>(null);
  const [location, setLocation] = useState<Point | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setStudy(null); setBuildings(null); setLocation(null); setError('');
    async function open() {
      const found = await studyStore.get(projectId, studyId);
      const project = await studioClient.getProject(projectId).catch(() => null);
      if (!live) return;
      const current = project?.buildings ?? [];
      setBuildings(current);
      setLocation(project?.location ?? null);
      const synced = syncWeather(syncSubjects(found.document, current), project?.location);
      setStudy(synced === found.document ? found : await studyStore.save({ ...found, document: synced }));
    }
    open().catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'The study could not be opened.'); });
    return () => { live = false; };
  }, [projectId, studyId]);

  const index = studySteps.findIndex(item => item.id === step);
  if (index < 0) return <Navigate to={`/projects/${projectId}/studies/${studyId}/${studySteps[0].id}`} replace/>;
  if (error) return <EmptyState title="Study not found" action={<Link className="pc-button" to={`/projects/${projectId}`}>Back to the project</Link>}>{error}</EmptyState>;
  if (!study) return <p role="status">Opening your study…</p>;

  const current = studySteps[index];
  const next = studySteps[index + 1];
  const previous = studySteps[index - 1];
  const base = `/projects/${projectId}/studies/${studyId}`;
  const recipe = findRecipe(study.recipeId);
  async function update(change: (document: SavedStudy['document']) => SavedStudy['document']) {
    if (!study) return;
    const changed = { ...study, document: change(study.document) };
    setStudy(changed);
    try { setStudy(await studyStore.save(changed)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Your change could not be saved.'); }
  }

  return <div className="study-notebook">
    <Link className="text-link" to={`/projects/${projectId}`}><ArrowLeft size={14}/>Back to the project</Link>
    <PageHeading eyebrow={recipe?.title.toUpperCase() ?? 'STUDY'} title={study.document.metadata.name || 'Untitled study'}/>
    <div className="study-layout">
      <nav aria-label="Study steps">
        <ol className="study-steps">
          {studySteps.map((item, position) => <li key={item.id}>
            <Link to={`${base}/${item.id}`} aria-current={item.id === current.id ? 'step' : undefined}><span>{position + 1}</span>{item.title}</Link>
          </li>)}
        </ol>
      </nav>
      <section className="study-step" aria-labelledby="study-step-title">
        <p className="eyebrow">STEP {index + 1} OF {studySteps.length}</p>
        <h2 id="study-step-title">{current.title}</h2>
        <p className="study-instruction">{current.instruction}</p>
        {current.id === 'question' && <QuestionStep study={study} onChange={update}/>}
        {current.id === 'buildings' && <BuildingsStep study={study} buildings={buildings ?? []} projectId={projectId} onChange={update}/>}
        {current.id === 'weather' && <WeatherStep study={study} location={location} projectId={projectId} onChange={update}/>}
        {current.id === 'engines' && <EnginesStep study={study} onChange={update}/>}
        {current.id === 'download' && <DownloadStep study={study} buildings={buildings ?? []}/>}
        {current.id === 'results' && <ResultsStep study={study} buildings={buildings ?? []}/>}
        <div className="study-step-actions">
          {previous && <Link className="pc-button" to={`${base}/${previous.id}`}><ArrowLeft size={15}/>Back</Link>}
          {next && <button type="button" className="pc-button pc-button--primary" onClick={() => navigate(`${base}/${next.id}`)}>Continue to {next.title.toLowerCase()}<ArrowRight size={15}/></button>}
        </div>
      </section>
    </div>
  </div>;
}

function QuestionStep({ study, onChange }: { study: SavedStudy; onChange: (change: (document: SavedStudy['document']) => SavedStudy['document']) => Promise<void> }) {
  const [name, setName] = useState(study.document.metadata.name);
  const [question, setQuestion] = useState(study.document.protocol.question);
  const commitName = () => { if (name !== study.document.metadata.name) void onChange(document => ({ ...document, metadata: { ...document.metadata, name } })); };
  const commitQuestion = () => { if (question !== study.document.protocol.question) void onChange(document => ({ ...document, protocol: { ...document.protocol, question } })); };
  return <div className="study-fields">
    <div className="pc-field">
      <label htmlFor="study-name">Study name</label>
      <input id="study-name" className="pc-input" value={name} onChange={event => setName(event.target.value)} onBlur={commitName}/>
      {!name.trim() && <p className="pc-help" role="alert">Give your study a name.</p>}
    </div>
    <div className="pc-field">
      <label htmlFor="study-question">Question</label>
      <textarea id="study-question" className="pc-input" rows={3} value={question} onChange={event => setQuestion(event.target.value)} onBlur={commitQuestion}/>
      <p className="pc-help">One clear question makes the next steps easier.</p>
    </div>
  </div>;
}

function BuildingsStep({ study, buildings, projectId, onChange }: { study: SavedStudy; buildings: Building[]; projectId: string; onChange: (change: (document: SavedStudy['document']) => SavedStudy['document']) => Promise<void> }) {
  const chosen = studySubjectIds(study.document);
  const included = buildings.filter(building => building.included);
  if (!included.length) return <Notice>This project has no buildings to study yet. <Link to={`/projects/${projectId}/buildings`}>Add or include buildings on the Buildings page.</Link></Notice>;
  return <fieldset className="study-options" aria-labelledby="study-step-title">
    {included.map(building => {
      const { problem } = buildingChoice(building);
      return <label key={building.id} className="study-option">
        <input type="checkbox" checked={chosen.includes(building.id)} disabled={Boolean(problem)} onChange={event => void onChange(document => setSubject(document, building, event.target.checked))}/>
        <span><strong>{building.name}</strong><small>{problem ?? `${building.fields.storeys.value} storeys, ${building.fields.height.value} m high`}</small></span>
      </label>;
    })}
    <p className="pc-help">To change a building, use the <Link to={`/projects/${projectId}/buildings`}>Buildings page</Link>. Your study picks up the change.</p>
  </fieldset>;
}

function WeatherStep({ study, location, projectId, onChange }: { study: SavedStudy; location: Point | null; projectId: string; onChange: (change: (document: SavedStudy['document']) => SavedStudy['document']) => Promise<void> }) {
  const chosen = studyWeather(study.document);
  if (!location) return <Notice>This project has no location yet. <Link to={`/projects/${projectId}`}>Set it on the project first.</Link></Notice>;
  return <div className="study-fields">
    <div className="pc-field">
      <label htmlFor="study-weather-year">Weather year</label>
      <select id="study-weather-year" className="pc-input" value={chosen?.year ?? ''} onChange={event => void onChange(document => setWeather(document, Number(event.target.value), location))}>
        <option value="" disabled>Choose a year</option>
        {weatherYears().map(year => <option key={year} value={year}>{year}</option>)}
      </select>
      <p className="pc-help">Measured hourly weather for the whole year, near {describeLocation(location)}. A recent year shows how the buildings do in today's climate.</p>
    </div>
    {!chosen && <p className="pc-help" role="alert">Choose a year. A study can't run without weather.</p>}
  </div>;
}

function EnginesStep({ study, onChange }: { study: SavedStudy; onChange: (change: (document: SavedStudy['document']) => SavedStudy['document']) => Promise<void> }) {
  const chosen = studyEngines(study.document);
  return <fieldset className="study-options" aria-labelledby="study-step-title">
    {engineChoices.map(engine => {
      const on = chosen.includes(engine.id);
      const last = on && chosen.length === 1;
      return <label key={engine.id} className="study-option">
        <input type="checkbox" checked={on} disabled={last} onChange={event => void onChange(document => setEngine(document, engine.id, event.target.checked))}/>
        <span><strong>{engine.title}</strong><small>{engine.description}</small></span>
      </label>;
    })}
    <p className="pc-help">A study needs at least one engine.</p>
  </fieldset>;
}

function DownloadStep({ study, buildings }: { study: SavedStudy; buildings: Building[] }) {
  const [error, setError] = useState('');
  const download = () => {
    try { downloadStudyBundle(study.document); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'The study could not be downloaded.'); }
  };
  return <div className="study-fields">
    <dl className="study-summary">
      <div><dt>Name</dt><dd>{study.document.metadata.name || '—'}</dd></div>
      <div><dt>Question</dt><dd>{study.document.protocol.question || '—'}</dd></div>
      <div><dt>Buildings</dt><dd>{studySubjectIds(study.document).map(id => buildings.find(building => building.id === id)?.name ?? id).join(', ') || 'None yet'}</dd></div>
      <div><dt>Weather</dt><dd>{(() => { const weather = studyWeather(study.document); return weather ? `SMHI measured weather, ${weather.year}` : 'None yet'; })()}</dd></div>
      <div><dt>Simulation engines</dt><dd>{studyEngines(study.document).map(id => engineChoices.find(engine => engine.id === id)!.title).join(', ')}</dd></div>
      <div><dt>File</dt><dd>{studyBundleFilename(study.document)}</dd></div>
    </dl>
    {error && <Notice tone="danger">{error}</Notice>}
    <div><button type="button" className="pc-button pc-button--primary" onClick={download}><Download size={15}/>Download study bundle</button></div>
    <p className="pc-help">The file opens in the EPSM Python packages.{runClient ? ' You can also run it here in the next step.' : ''}</p>
  </div>;
}

const engineTitle = (id: string) => engineChoices.find(engine => engine.id === id)?.title ?? id;
const versionTitle = (id: string) => (!id || id === 'baseline' ? 'As it is' : id);
const kwh = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

function ResultsStep({ study, buildings }: { study: SavedStudy; buildings: Building[] }) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [cases, setCases] = useState<RunCase[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = runs?.[0] ?? null;
  const active = latest ? ACTIVE.includes(latest.status) : false;

  useEffect(() => {
    if (!runClient) return;
    const client = runClient;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const found = await client.list(study.projectId, study.id);
        if (!live) return;
        setRuns(found);
        setCases(found[0] ? await client.cases(found[0].id) : []);
        if (live && found[0] && ACTIVE.includes(found[0].status)) timer = setTimeout(() => void load(), 3000);
      } catch (e) { if (live) setError(e instanceof Error ? e.message : 'The runs could not be loaded.'); }
    }
    void load();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [study.projectId, study.id, latest?.id, latest?.status]);

  if (!runClient) return <Notice>Running studies needs the Studio server, and this is the browser demo. Download the study bundle and run it with the EPSM Python packages.</Notice>;
  const client = runClient;
  async function act(action: () => Promise<Run>) {
    setBusy(true);
    try { const run = await action(); setRuns(current => [run, ...(current ?? []).filter(item => item.id !== run.id)]); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'That did not work. Try again.'); }
    finally { setBusy(false); }
  }
  const buildingName = (id: string) => buildings.find(building => building.id === id)?.name ?? id;
  return <div className="study-fields">
    <div className="study-run">
      {latest ? <p role="status">{describeRun(latest)}</p> : <p>This study has not run yet.</p>}
      <div className="study-run-actions">
        {!active && <button type="button" className="pc-button pc-button--primary" disabled={busy || runs === null} onClick={() => void act(() => client.start(study.projectId, study.id))}><Play size={15}/>{latest ? 'Run again' : 'Run study'}</button>}
        {active && latest && !latest.cancelRequested && <button type="button" className="pc-button" disabled={busy} onClick={() => void act(() => client.cancel(latest.id))}><Square size={15}/>Cancel run</button>}
        {latest && (latest.status === 'failed' || latest.status === 'cancelled') && <button type="button" className="pc-button" disabled={busy} onClick={() => void act(() => client.retry(latest.id))}><RotateCcw size={15}/>Retry unfinished cases</button>}
      </div>
    </div>
    {error && <Notice tone="danger">{error}</Notice>}
    {cases.length > 0 && latest && <>
      <p className="pc-help">Results of the latest run. Energy is delivered energy per year, for heating and fans.</p>
      <div className="pc-table-wrap"><table className="pc-table study-results">
        <thead><tr><th scope="col">Building</th><th scope="col">Version</th><th scope="col">Engine</th><th scope="col">Delivered energy (kWh/year)</th></tr></thead>
        <tbody>{cases.map(item => <tr key={item.index}>
          <td data-label="Building">{buildingName(item.buildingId)}</td>
          <td data-label="Version">{versionTitle(item.scenarioId)}</td>
          <td data-label="Engine">{engineTitle(item.engine)}</td>
          <td data-label="kWh/year">{item.status === 'succeeded' ? (item.annualDeliveredEnergyKwh === null ? 'Incomplete: not a full, accepted year' : kwh.format(item.annualDeliveredEnergyKwh)) : item.status === 'failed' ? `Failed: ${item.error || 'no reason given'}` : 'Not run yet'}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="study-run-actions">
        <a className="pc-button" href={client.csvUrl(latest.id)} download><Download size={15}/>Download results (CSV)</a>
        {cases.some(item => item.hasFiles) && <a className="pc-button" href={client.filesUrl(latest.id)} download><Download size={15}/>Download result files</a>}
      </div>
    </>}
    {latest && Object.keys(latest.versions).length > 0 && <p className="pc-help">Calculated with {Object.entries(latest.versions).map(([name, version]) => `${name} ${version}`).join(', ')}.</p>}
  </div>;
}
