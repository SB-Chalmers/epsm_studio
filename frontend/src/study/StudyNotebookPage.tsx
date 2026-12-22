// SPDX-License-Identifier: MIT
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Download, Play, Plus, RotateCcw, Square, X } from 'lucide-react';
import { caseLimitProblem, studyNeeds, VERA_GUIDE_URL, type StudyNeed } from './readiness';
import { useAccount } from '../state/StudioContext';
import { EmptyState, Loading, Notice, NumberField, PageHeading } from '../components/UI';
import { downloadStudyBundle, studyBundleFilename } from './bundle';
import { engineChoices, setEngine, studyEngines, syncEngineSettings } from './engines';
import { findInput, inputMode, inputProblems, MAX_SAMPLES, setInput, setSamples, startingValues, studyInputChoices, studyInputs, studySamples, variantCount, type InputMode, type InputValues, type StudyInput } from './inputs';
import { outputGroups, outputProblems, resultColumns, setOutput, studyOutputNames, studyOutputs, unavailableBecause, type OutputGroup, type Resolution } from './outputs';
import { findRecipe } from './recipes';
import { isPackageStudy, studyRenovation } from './renovation';
import { PackageResults, PackagesStep } from './PackagesStep';
import { studioClient } from '../data/client';
import { ACTIVE, describeRun, runClient, type Run, type RunCase } from '../data/runs';
import { AUTHORING_UNAVAILABLE, constructionClient, type SavedConstruction } from '../data/constructions';
import { BUILDING_PARTS, STATES } from '../data/epsmData';
import { describeBuildingType } from '../domain/catalogueLabels';
import { chosenConstructions, CONSTRUCTION_BINDING, constructionId, describeConstruction, removeConstruction, setConstruction } from './constructions';
import { chosenProgrammes, describeProgramme, OPERATION_BINDING, programmeId, removeProgramme, setProgramme } from './programmes';
import { PROGRAMME_AUTHORING_UNAVAILABLE, programmeClient, type SavedProgramme } from '../data/programmes';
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

const INPUT_STEPS: Record<InputMode, StudyStep> = {
  versions: { id: 'inputs', title: 'Versions', instruction: 'Choose what changes in the versions you compare. Studio runs the building as it is, plus every combination of the values you give.' },
  ranges: { id: 'inputs', title: 'Inputs', instruction: 'Choose the inputs to vary and a range for each. Studio spreads the samples evenly across the ranges.' },
  spread: { id: 'inputs', title: 'Uncertain inputs', instruction: 'Choose the uncertain inputs. Give each one its most likely value, how far it may spread, and the range it must stay in.' },
};

/** The steps of a study, in the order a student works through them. */
export const studySteps: StudyStep[] = [
  { id: 'question', title: 'Your question', instruction: 'Name your study and write the question you want it to answer.' },
  { id: 'buildings', title: 'Buildings', instruction: 'Pick the buildings your study covers. Each one is studied on its own.' },
  { id: 'inputs', title: 'Inputs', instruction: '' },
  { id: 'weather', title: 'Weather', instruction: 'Choose the year of measured weather your study uses. Studio takes it from the nearest SMHI weather stations to your project.' },
  { id: 'engines', title: 'Simulation engines', instruction: 'Choose which simulation engines calculate your study. Pick at least one. If you pick both, every case is calculated in each, so you can compare them.' },
  { id: 'outputs', title: 'Outputs', instruction: 'Choose what your study records for each case. The list comes from the EPSM packages, so it shows only what the engines you picked can calculate.' },
  { id: 'download', title: 'Download', instruction: 'Download your study bundle. It is one file that you can hand in or run later.' },
  { id: 'results', title: 'Run and results', instruction: 'Run your study on the Studio server. Results appear here, one row per building, version and engine.' },
];

const PACKAGES_STEP: StudyStep = { id: 'packages', title: 'Renovation packages', instruction: "Choose the renovation packages to compare. Studio studies each building as it is and with each package, for energy, climate impact and cost." };

/**
 * The steps of one study: the inputs step only appears when the study changes
 * inputs. A package study picks packages instead, and has no outputs step:
 * EPSM's evaluate() always reports energy, climate impact and cost.
 */
export function stepsFor(document: SavedStudy['document']): StudyStep[] {
  if (isPackageStudy(document)) return studySteps.flatMap(item => item.id === 'inputs' ? [PACKAGES_STEP] : item.id === 'outputs' ? [] : [item]);
  const mode = inputMode(document);
  return studySteps.flatMap(item => item.id !== 'inputs' ? [item] : mode ? [INPUT_STEPS[mode]] : []);
}

export function StudyNotebookPage() {
  const { id: projectId = '', studyId = '', step = '' } = useParams();
  const navigate = useNavigate();
  const account = useAccount();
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
      const synced = syncEngineSettings(syncWeather(syncSubjects(found.document, current), project?.location));
      setStudy(synced === found.document ? found : await studyStore.save({ ...found, document: synced }));
    }
    open().catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'The study could not be opened.'); });
    return () => { live = false; };
  }, [projectId, studyId]);

  const steps = study ? stepsFor(study.document) : studySteps;
  const index = steps.findIndex(item => item.id === step);
  // Before the study loads, a package study's own step isn't in the list yet: wait rather than send it to the first step.
  if (index < 0 && (study || step !== PACKAGES_STEP.id)) return <Navigate to={`/projects/${projectId}/studies/${studyId}/${studySteps[0].id}`} replace/>;
  if (error) return <EmptyState title="Study not found" action={<Link className="pc-button" to={`/projects/${projectId}`}>Back to the project</Link>}>{error}</EmptyState>;
  if (!study) return <Loading label="Opening your study…"/>;

  const current = steps[index];
  const next = steps[index + 1];
  const previous = steps[index - 1];
  const base = `/projects/${projectId}/studies/${studyId}`;
  const recipe = findRecipe(study.recipeId);
  const needs = studyNeeds(study.document, { hasLocation: Boolean(location) });
  const tooBig = caseLimitProblem(study.document, account?.caseLimit);
  const stepState = (id: string) => id === 'download' || id === 'results' ? null : needs.some(need => need.step === id) ? 'needs' : 'done';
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
          {steps.map((item, position) => <li key={item.id}>
            <Link to={`${base}/${item.id}`} aria-current={item.id === current.id ? 'step' : undefined} data-state={stepState(item.id) ?? undefined}><span>{position + 1}</span>{item.title}<StepMark state={stepState(item.id)}/></Link>
          </li>)}
        </ol>
        {/* On a phone the list above is hidden: one line with the current step and a menu to jump to any other. */}
        <div className="study-steps-compact">
          <label htmlFor="study-step-select">Step {index + 1} of {steps.length}</label>
          <select id="study-step-select" className="pc-input" value={current.id} onChange={event => navigate(`${base}/${event.target.value}`)}>
            {steps.map((item, position) => <option key={item.id} value={item.id}>{position + 1}. {item.title}{stepState(item.id) === 'needs' ? ' (needs something)' : stepState(item.id) === 'done' ? ' ✓' : ''}</option>)}
          </select>
        </div>
      </nav>
      <section className="study-step" aria-labelledby="study-step-title">
        <p className="eyebrow study-step-count">STEP {index + 1} OF {steps.length}</p>
        <h2 id="study-step-title">{current.title}</h2>
        <p className="study-instruction">{current.instruction}</p>
        {current.id === 'question' && <QuestionStep study={study} onChange={update}/>}
        {current.id === 'buildings' && <BuildingsStep study={study} buildings={buildings ?? []} projectId={projectId} onChange={update}/>}
        {current.id === 'inputs' && <InputsStep study={study} onChange={update}/>}
        {current.id === 'packages' && <PackagesStep document={study.document} onChange={update}/>}
        {current.id === 'weather' && <WeatherStep study={study} location={location} projectId={projectId} onChange={update}/>}
        {current.id === 'engines' && <EnginesStep study={study} onChange={update}/>}
        {current.id === 'outputs' && <OutputsStep study={study} onChange={update}/>}
        {current.id === 'download' && <DownloadStep study={study} buildings={buildings ?? []} needs={<StudyNeeds needs={needs} steps={steps} base={base} purpose="download"/>}/>}
        {current.id === 'results' && <ResultsStep study={study} buildings={buildings ?? []} ready={!needs.length && !tooBig} needs={<><StudyNeeds needs={needs} steps={steps} base={base} purpose="run"/>{tooBig && <Notice tone="warning"><p>{tooBig}</p><p><a href={VERA_GUIDE_URL} target="_blank" rel="noreferrer">How to run a study on Vera</a></p></Notice>}</>}/>}
        <div className="study-step-actions">
          {previous && <Link className="pc-button" to={`${base}/${previous.id}`}><ArrowLeft size={15}/>Back</Link>}
          {next && <button type="button" className="pc-button pc-button--primary" onClick={() => navigate(`${base}/${next.id}`)}>Continue to {next.title.toLowerCase()}<ArrowRight size={15}/></button>}
        </div>
      </section>
    </div>
  </div>;
}

/** A step's mark in the step list: done, or still needing something. */
function StepMark({ state }: { state: 'done' | 'needs' | null }) {
  if (state === 'done') return <span className="step-mark step-mark--done"><Check size={13} aria-hidden="true"/><span className="visually-hidden">(done)</span></span>;
  if (state === 'needs') return <span className="step-mark step-mark--needs"><CircleAlert size={13} aria-hidden="true"/><span className="visually-hidden">(needs something)</span></span>;
  return null;
}

/** What the study still needs before it runs, each with a link to its step. */
export function StudyNeeds({ needs, steps, base, purpose }: { needs: StudyNeed[]; steps: StudyStep[]; base: string; purpose: 'download' | 'run' }) {
  if (!needs.length) return null;
  const title = (id: string) => steps.find(item => item.id === id)?.title ?? id;
  return <Notice tone="warning">
    <p><strong>{purpose === 'run' ? 'This study needs a few things before it can run:' : "This study can't run yet. It still needs:"}</strong></p>
    <ul className="study-needs">{needs.map((need, i) => <li key={i}><Link to={`${base}/${need.step}`}>{title(need.step)}</Link>: {need.text}</li>)}</ul>
    {purpose === 'download' && <p>You can still download it to carry on later.</p>}
  </Notice>;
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
        <span><strong>{engine.title}</strong><small>{engine.description}</small>{engine.leavesOut && <small>{engine.leavesOut}</small>}</span>
      </label>;
    })}
    <p className="pc-help">A study needs at least one engine.</p>
  </fieldset>;
}

type DocumentChange = (change: (document: SavedStudy['document']) => SavedStudy['document']) => Promise<void>;

const RESOLUTION_TITLES: Record<Resolution, string> = { hourly: 'Every hour', annual: 'For the year' };

function OutputsStep({ study, onChange }: { study: SavedStudy; onChange: DocumentChange }) {
  const document = study.document;
  const engines = studyEngines(document);
  const chosen = studyOutputs(document);
  const problems = outputProblems(document);
  const isChosen = (name: string, resolution: Resolution) => chosen.some(item => item.name === name && item.resolution === resolution);
  const recordable = (group: OutputGroup) => group.resolutions.some(resolution => !unavailableBecause(group.name, resolution, engines) || isChosen(group.name, resolution));
  const option = (group: OutputGroup) => {
    const reason = group.resolutions.map(resolution => unavailableBecause(group.name, resolution, engines)).find(Boolean);
    return <div key={group.name} className="study-option study-output" role="group" aria-labelledby={`output-${group.name}`}>
      <span>
        <strong id={`output-${group.name}`}>{group.label}</strong>
        <small>{group.description} In {group.unit === 'C' ? '°C' : group.unit === 'kWh/m2' ? 'kWh/m²' : group.unit}.</small>
        {reason && !recordable(group) && <small>{reason}</small>}
      </span>
      <span className="study-output-resolutions">
        {group.resolutions.map(resolution => {
          const on = isChosen(group.name, resolution);
          const blocked = !on && Boolean(unavailableBecause(group.name, resolution, engines));
          const last = on && chosen.length === 1;
          return <label key={resolution}>
            <input type="checkbox" checked={on} disabled={blocked || last} onChange={event => void onChange(current => setOutput(current, group.name, resolution, event.target.checked))}/>
            {RESOLUTION_TITLES[resolution]}
          </label>;
        })}
      </span>
    </div>;
  };
  const open = outputGroups.filter(recordable);
  const closed = outputGroups.filter(group => !recordable(group));
  return <div className="study-fields">
    {problems.length > 0 && <Notice tone="danger">
      {problems.map(problem => <p key={`${problem.output.name}-${problem.output.resolution}`}>{problem.label} ({RESOLUTION_TITLES[problem.output.resolution].toLowerCase()}): {problem.reason} Untick it, or change the engines.</p>)}
    </Notice>}
    <fieldset className="study-options" aria-labelledby="study-step-title">{open.map(option)}</fieldset>
    <p className="pc-help">A study records at least one output. Every hour keeps the hourly values in the result files; the results table shows the total for the year.</p>
    {closed.length > 0 && <details className="study-unavailable">
      <summary>Not available for this study ({closed.length})</summary>
      <div className="study-options">{closed.map(option)}</div>
    </details>}
  </div>;
}

function InputsStep({ study, onChange }: { study: SavedStudy; onChange: DocumentChange }) {
  const document = study.document;
  const mode = inputMode(document);
  if (!mode) return null;
  const inputs = studyInputs(document);
  const samples = studySamples(document);
  const problems = inputProblems(document);
  const variants = variantCount(document);
  const buildings = studySubjectIds(document).length;
  const cases = variants * Math.max(buildings, 1) * studyEngines(document).length;
  const apply = (binding: string, values: InputValues | null) => void onChange(current => setInput(current, binding, values));
  return <div className="study-fields">
    <fieldset className="study-options" aria-labelledby="study-step-title">
      {studyInputChoices.map(input => {
        const values = inputs.get(input.binding);
        return <div key={input.binding} className="study-option study-input">
          <label>
            <input type="checkbox" checked={Boolean(values)} onChange={event => apply(input.binding, event.target.checked ? startingValues(input, mode) : null)}/>
            <span><strong>{input.title}</strong><small>{input.description} In {input.unit}.</small></span>
          </label>
          {values && <InputValuesFields input={input} values={values} onChange={next => apply(input.binding, next)}/>}
        </div>;
      })}
      {mode === 'versions' && <ConstructionsInput study={study} onChange={onChange}/>}
      {mode === 'versions' && <ProgrammesInput study={study} onChange={onChange}/>}
    </fieldset>
    {samples !== null && <div className="pc-field">
      <label htmlFor="study-samples">Samples</label>
      <NumberField id="study-samples" value={samples} min={1} max={MAX_SAMPLES} step={1} onCommit={value => void onChange(current => setSamples(current, value))}/>
      <p className="pc-help">How many versions of each building Studio samples. More samples give a clearer picture and take longer to run.</p>
    </div>}
    {problems.map(problem => <p key={problem} className="pc-help" role="alert">{problem}</p>)}
    <p className="pc-help" role="status">{describeVariants(mode, variants, buildings, cases)}</p>
  </div>;
}

/** The student's own constructions, made in the Material Database, as versions to compare. */
function ConstructionsInput({ study, onChange }: { study: SavedStudy; onChange: DocumentChange }) {
  const [saved, setSaved] = useState<SavedConstruction[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    if (constructionClient) void constructionClient.list().then(found => { if (live) setSaved(found); }, failure => { if (live) setError(String(failure instanceof Error ? failure.message : failure)); });
    return () => { live = false; };
  }, []);
  const chosen = chosenConstructions(study.document);
  const chosenIds = new Set(chosen.map(constructionId));
  const missing = chosen.filter(choice => !saved?.some(item => item.id === constructionId(choice)));
  return <div className="study-option study-input">
    <span><strong>Your constructions</strong><small>Each one is a version with the constructions of the building type it was copied from, and your change. Pick ones copied from the same building type and age as your buildings.</small></span>
    {!constructionClient && <p className="pc-help">{AUTHORING_UNAVAILABLE}</p>}
    {error && <p className="pc-help" role="alert">{error}</p>}
    {saved?.map(item => <label key={item.id}>
      <input type="checkbox" checked={chosenIds.has(item.id)} onChange={event => void onChange(current => setConstruction(current, item, event.target.checked))}/>
      <span><strong>{item.name}</strong><small>{BUILDING_PARTS[item.part] ?? item.part}, copied from {describeBuildingType(item.archetype) ?? item.archetype}, {STATES[item.state] ?? item.state}. U-value {item.uValue.toFixed(2)} W/(m²·K), was {item.baseUValue.toFixed(2)}.</small></span>
    </label>)}
    {saved && !saved.length && <p className="pc-help">You have no constructions yet. In the <Link to="/materials?tab=construction">Material Database</Link>, open a construction and choose Copy and edit.</p>}
    {saved && missing.map(choice => <div key={constructionId(choice)} className="study-input-value">
      <span>{describeConstruction(choice, saved)}</span>
      <button type="button" className="pc-button" onClick={() => void onChange(current => removeConstruction(current, constructionId(choice)))}><X size={14}/>Remove</button>
    </div>)}
  </div>;
}

/** The student's own operating programmes, made in the Material Database, as versions to compare. */
function ProgrammesInput({ study, onChange }: { study: SavedStudy; onChange: DocumentChange }) {
  const [saved, setSaved] = useState<SavedProgramme[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    if (programmeClient) void programmeClient.list().then(found => { if (live) setSaved(found); }, failure => { if (live) setError(String(failure instanceof Error ? failure.message : failure)); });
    return () => { live = false; };
  }, []);
  const chosen = chosenProgrammes(study.document);
  const chosenIds = new Set(chosen.map(choice => programmeId(choice)));
  const missing = chosen.filter(choice => !saved?.some(item => item.id === programmeId(choice)));
  return <div className="study-option study-input">
    <span><strong>Your programmes</strong><small>Each one is a version where the building is used as your programme says: its people, equipment, lighting, hot water and heating setpoint, hour by hour.</small></span>
    {!programmeClient && <p className="pc-help">{PROGRAMME_AUTHORING_UNAVAILABLE}</p>}
    {error && <p className="pc-help" role="alert">{error}</p>}
    {saved?.map(item => <label key={item.id}>
      <input type="checkbox" checked={chosenIds.has(item.id)} onChange={event => void onChange(current => setProgramme(current, item, event.target.checked))}/>
      <span><strong>{item.name}</strong><small>{item.totals.occupied_hours.toLocaleString('en-GB')} hours with everyone present a year; heat from people and equipment {(item.totals.people_kwh_m2 + item.totals.equipment_kwh_m2).toFixed(1)} kWh/m².</small></span>
    </label>)}
    {saved && !saved.length && <p className="pc-help">You have no programmes yet. In the <Link to="/materials?tab=schedule">Material Database</Link>, open Operating schedules and choose Copy and edit this programme.</p>}
    {saved && missing.map(choice => <div key={programmeId(choice) || 'unknown'} className="study-input-value">
      <span>{describeProgramme(choice, saved)}</span>
      <button type="button" className="pc-button" onClick={() => void onChange(current => removeProgramme(current, programmeId(choice)))}><X size={14}/>Remove</button>
    </div>)}
  </div>;
}

function describeVariants(mode: InputMode, variants: number, buildings: number, cases: number): string {
  const each = mode === 'versions' ? `${variants} ${variants === 1 ? 'version' : 'versions'} of each building, including the building as it is` : `${variants} ${variants === 1 ? 'sample' : 'samples'} of each building`;
  if (!buildings) return `Studio runs ${each}. Pick buildings to see how many cases that makes.`;
  return `Studio runs ${each}: ${cases} ${cases === 1 ? 'case' : 'cases'} in all with the engines you pick.`;
}

function InputValuesFields({ input, values, onChange }: { input: StudyInput; values: InputValues; onChange: (values: InputValues) => void }) {
  const id = `input-${input.binding.replace(/\W+/g, '-')}`;
  const field = (key: string, label: string, value: number, commit: (value: number) => void, min = input.min, max = input.max) => <div className="pc-field" key={key}>
    <label htmlFor={`${id}-${key}`}>{label}</label>
    <NumberField id={`${id}-${key}`} value={value} min={min} max={max} step={input.step} onCommit={commit}/>
  </div>;
  if (values.mode === 'versions') {
    const change = (index: number, value: number) => onChange({ ...values, values: values.values.map((item, position) => position === index ? value : item) });
    return <div className="study-input-values">
      {values.values.map((value, index) => <div key={index} className="study-input-value">
        {field(String(index), `${input.title}, version ${index + 1}`, value, next => change(index, next))}
        {values.values.length > 1 && <button type="button" className="pc-button" aria-label={`Remove ${input.title.toLowerCase()} version ${index + 1}`} onClick={() => onChange({ ...values, values: values.values.filter((_, position) => position !== index) })}><X size={14}/></button>}
      </div>)}
      {values.values.length < 5 && <button type="button" className="pc-button" onClick={() => onChange({ ...values, values: [...values.values, nextValue(input, values.values)] })}><Plus size={14}/>Add a value</button>}
    </div>;
  }
  return <div className="study-input-values">
    {field('min', `${input.title}, lowest`, values.min, min => onChange({ ...values, min }))}
    {field('max', `${input.title}, highest`, values.max, max => onChange({ ...values, max }))}
    {values.mode === 'spread' && field('mean', `${input.title}, most likely`, values.mean, mean => onChange({ ...values, mean }))}
    {values.mode === 'spread' && field('std', `${input.title}, spread (standard deviation)`, values.std, std => onChange({ ...values, std }), 0, input.max - input.min)}
  </div>;
}

/** A value for a new version that isn't in the list yet. */
function nextValue(input: StudyInput, taken: number[]): number {
  for (let value = input.start; value <= input.max; value = Number((value + input.step).toFixed(6))) if (!taken.includes(value)) return value;
  for (let value = input.start; value >= input.min; value = Number((value - input.step).toFixed(6))) if (!taken.includes(value)) return value;
  return input.start;
}


function DownloadStep({ study, buildings, needs }: { study: SavedStudy; buildings: Building[]; needs: ReactNode }) {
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
      {isPackageStudy(study.document)
        ? <div><dt>Renovation packages</dt><dd>{(() => { const settings = studyRenovation(study.document); return `${settings.packages.length} ${settings.packages.length === 1 ? 'package' : 'packages'}, over ${settings.period_years} years at ${tenths.format(settings.discount_rate * 100)} % a year`; })()}</dd></div>
        : <div><dt>Outputs</dt><dd>{resultColumns(studyOutputNames(study.document)).map(column => column.title).join(', ')}</dd></div>}
      <div><dt>File</dt><dd>{studyBundleFilename(study.document)}</dd></div>
    </dl>
    {needs}
    {error && <Notice tone="danger">{error}</Notice>}
    <div><button type="button" className="pc-button pc-button--primary" onClick={download}><Download size={15}/>Download study bundle</button></div>
    <p className="pc-help">The file opens in the EPSM Python packages.{runClient ? ' You can also run it here in the next step.' : ''}</p>
  </div>;
}

const engineTitle = (id: string) => engineChoices.find(engine => engine.id === id)?.title ?? id;
/** A version as the student set it up: "As it is", or what it changes. */
export function versionTitle(item: Pick<RunCase, 'scenarioId' | 'parameters'>, saved: SavedConstruction[], programmes: SavedProgramme[] = []): string {
  if (!item.scenarioId || item.scenarioId === 'baseline') return 'As it is';
  const changes = Object.entries(item.parameters ?? {}).map(([binding, value]) => {
    if (binding === OPERATION_BINDING) {
      const id = typeof value === 'object' && value !== null ? (value as { programme_id?: unknown }).programme_id : undefined;
      return programmes.find(programme => programme.id === id)?.name ?? 'Own programme';
    }
    if (binding === CONSTRUCTION_BINDING) {
      const id = typeof value === 'object' && value !== null ? (value as { version_id?: unknown }).version_id : undefined;
      return saved.find(construction => construction.id === id)?.name ?? 'Own construction';
    }
    const input = findInput(binding);
    if (!input) return `${binding} ${String(value)}`;
    return typeof value === 'number' ? `${input.title} ${tenths.format(value)}${input.unit ? ` ${input.unit}` : ''}` : `${input.title} ${String(value)}`;
  });
  return changes.length ? changes.join(', ') : item.scenarioId;
}
const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const tenths = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

/** One output's value for the year, or why there is none. */
function resultValue(item: RunCase, name: string): string {
  const value = item.values[name];
  if (typeof value === 'number') return (Math.abs(value) >= 100 ? whole : tenths).format(value);
  if (name === 'delivered_energy' && item.missing.length) return `Not available: ${item.missing.join('; ')}`;
  return Object.keys(item.values).length ? 'Not recorded' : 'Not a full year';
}

/** The case's Boverket energy class, or why there is none. */
export function classValue(item: RunCase): string {
  const rated = item.energyClass;
  if (!rated) return 'Not available';
  if ('unavailable' in rated) return `Not available: ${rated.unavailable}`;
  return `${rated.letter} · ${whole.format(rated.etal_kwh_m2)} kWh/m²`;
}

function ResultsStep({ study, buildings, ready = true, needs = null }: { study: SavedStudy; buildings: Building[]; ready?: boolean; needs?: ReactNode }) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [cases, setCases] = useState<RunCase[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState<SavedConstruction[]>([]);
  const [programmes, setProgrammes] = useState<SavedProgramme[]>([]);
  const usesConstructions = cases.some(item => item.parameters && CONSTRUCTION_BINDING in item.parameters);
  const usesProgrammes = cases.some(item => item.parameters && OPERATION_BINDING in item.parameters);
  useEffect(() => {
    let live = true;
    // Names for the versions that use the student's own constructions; without them the table says "Own construction".
    if (usesConstructions && constructionClient) void constructionClient.list().then(found => { if (live) setSaved(found); }, () => undefined);
    return () => { live = false; };
  }, [usesConstructions]);
  useEffect(() => {
    let live = true;
    if (usesProgrammes && programmeClient) void programmeClient.list().then(found => { if (live) setProgrammes(found); }, () => undefined);
    return () => { live = false; };
  }, [usesProgrammes]);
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
        setLoadError('');
        setCases(found[0] ? await client.cases(found[0].id) : []);
        if (live && found[0] && ACTIVE.includes(found[0].status)) timer = setTimeout(() => void load(), 3000);
      } catch (e) { if (live) setLoadError(e instanceof Error ? e.message : 'The runs could not be loaded.'); }
    }
    void load();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [study.projectId, study.id, latest?.id, latest?.status, attempt]);

  if (!runClient) return <>{needs}<Notice>Running studies needs the Studio server, and this is the browser demo. Download the study bundle and run it with the EPSM Python packages.</Notice></>;
  const client = runClient;
  async function act(action: () => Promise<Run>) {
    setBusy(true);
    try { const run = await action(); setRuns(current => [run, ...(current ?? []).filter(item => item.id !== run.id)]); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'That did not work. Try again.'); }
    finally { setBusy(false); }
  }
  const buildingName = (id: string) => buildings.find(building => building.id === id)?.name ?? id;
  const columns = resultColumns(latest?.outputs ?? studyOutputNames(study.document));
  // The column appears only when some case has a class; otherwise one note says why.
  const rated = cases.some(item => item.energyClass && !('unavailable' in item.energyClass));
  const unrated = [...new Set(cases.flatMap(item => item.energyClass && 'unavailable' in item.energyClass ? [item.energyClass.unavailable] : []))];
  return <div className="study-fields">
    {!ready && !active && needs}
    <div className="study-run">
      {runs === null ? (loadError ? null : <Loading label="Loading runs…"/>) : latest ? <p role="status">{describeRun(latest)}</p> : <p>This study has not run yet.</p>}
      <div className="study-run-actions">
        {!active && <button type="button" className="pc-button pc-button--primary" disabled={busy || runs === null || !ready} onClick={() => void act(() => client.start(study.projectId, study.id))}><Play size={15}/>{latest ? 'Run again' : 'Run study'}</button>}
        {active && latest && !latest.cancelRequested && <button type="button" className="pc-button" disabled={busy} onClick={() => void act(() => client.cancel(latest.id))}><Square size={15}/>Cancel run</button>}
        {latest && (latest.status === 'failed' || latest.status === 'cancelled') && <button type="button" className="pc-button" disabled={busy} onClick={() => void act(() => client.retry(latest.id))}><RotateCcw size={15}/>Retry unfinished cases</button>}
      </div>
    </div>
    {loadError && <Notice tone="danger" onRetry={() => { setLoadError(''); setAttempt(value => value + 1); }}>{loadError}</Notice>}
    {error && <Notice tone="danger">{error}</Notice>}
    {cases.length > 0 && latest && (latest.kind === 'packages' || cases.some(item => item.rows)) && <>
      <PackageResults cases={cases} buildingName={buildingName} engineTitle={engineTitle}/>
      <div className="study-run-actions">
        <a className="pc-button" href={client.csvUrl(latest.id)} download><Download size={15}/>Download results (CSV)</a>
        {cases.some(item => item.hasFiles) && <a className="pc-button" href={client.filesUrl(latest.id)} download><Download size={15}/>Download result files</a>}
      </div>
    </>}
    {cases.length > 0 && latest && latest.kind !== 'packages' && !cases.some(item => item.rows) && <>
      <p className="pc-help">Results of the latest run, for the whole year: one column per output the study records.</p>
      {!rated && unrated.length > 0 && <p className="pc-help">Energy class: not available. {unrated.join(' ')}</p>}
      <div className="pc-table-wrap"><table className="pc-table study-results">
        <thead><tr><th scope="col">Building</th><th scope="col">Version</th><th scope="col">Engine</th>{columns.map(column => <th key={column.name} scope="col">{column.title}</th>)}{rated && <th scope="col">Energy class</th>}</tr></thead>
        <tbody>{cases.map(item => <tr key={item.index}>
          <td data-label="Building">{buildingName(item.buildingId)}</td>
          <td data-label="Version">{versionTitle(item, saved, programmes)}</td>
          <td data-label="Engine">{engineTitle(item.engine)}</td>
          {item.status === 'succeeded' ? <>{columns.map(column => <td key={column.name} data-label={column.title}>{resultValue(item, column.name)}</td>)}{rated && <td data-label="Energy class">{classValue(item)}</td>}</>
            : <td data-label="Result" colSpan={columns.length + (rated ? 1 : 0)}>{item.status === 'failed' ? `Failed: ${item.error || 'no reason given'}` : 'Not run yet'}</td>}
        </tr>)}</tbody>
      </table></div>
      {rated && <p className="pc-help">Energy class: Boverket's A to G scale from 1 October 2026, from the simulated year. It counts space heating, hot water and ventilation fans, and assumes the hot water is heated by the same system and energy carrier as the space heating. Cooling and lighting in shared spaces are not modelled, so a declaration can come out one class worse. It is an estimate, not an energy declaration.</p>}
      <div className="study-run-actions">
        <a className="pc-button" href={client.csvUrl(latest.id)} download><Download size={15}/>Download results (CSV)</a>
        {cases.some(item => item.hasFiles) && <a className="pc-button" href={client.filesUrl(latest.id)} download><Download size={15}/>Download result files</a>}
      </div>
    </>}
    {latest && Object.keys(latest.versions).length > 0 && <p className="pc-help">Calculated with {Object.entries(latest.versions).map(([name, version]) => `${name} ${version}`).join(', ')}.</p>}
  </div>;
}
