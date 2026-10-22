// SPDX-License-Identifier: MIT
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Copy, Plus, Trash2 } from 'lucide-react';
import { studioClient, studioDrafts } from '../data/client';
import type { ProjectPageProps } from '../domain/types';
import type { BindingDescriptor, JourneyCapabilities, JourneyStudy, Json, JsonRecord, SetupSection, StudyDocument, StudyIntent, VerifiedExample } from '../domain/studyJourney';
import { canonicalJson } from '../domain/studyJourney';
import { EmptyState, Notice, PageHeading, formatDate } from '../components/UI';
import { StudyResultsView } from '../components/StudyResultsView';
import './study-journey.css';

const icons = import.meta.glob<string>('../../../design/pocket-cad/journey-icons/svg/*.svg', { eager: true, query: '?url', import: 'default' });
const intents: { id: StudyIntent; title: string; description: string }[] = [
  { id: 'assess', title: 'Assess', description: 'Understand a building or portfolio under chosen conditions.' },
  { id: 'compare', title: 'Compare', description: 'Compare alternatives, weather conditions or engines.' },
  { id: 'explore', title: 'Explore', description: 'Explore input ranges or uncertainty in your assumptions.' },
];
const sections: { id: SetupSection; title: string; description: string }[] = [
  { id: 'buildings', title: 'Buildings', description: 'Choose the models and groups your question concerns.' },
  { id: 'experiment', title: 'Experiment', description: 'Describe the reference, alternatives and inputs that change.' },
  { id: 'conditions', title: 'Conditions & outputs', description: 'Select weather, engines and the evidence you need.' },
  { id: 'review', title: 'Review', description: 'Read the assumptions together before leaving setup.' },
];
const object = (value: Json | undefined): JsonRecord => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const list = (value: Json | undefined): Json[] => Array.isArray(value) ? value : [];
const text = (value: Json | undefined): string => typeof value === 'string' ? value : '';
const label = (study: JourneyStudy): string => text(study.spec.metadata.name) || 'Untitled study';
const number = (value: string): Json => value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const pretty = (value: Json | undefined): string => JSON.stringify(value ?? null, null, 2);
function parameterKind(descriptor: BindingDescriptor): 'continuous' | 'integer' | 'categorical' {
  const schema = descriptor.schema ?? {};
  const nodes = [schema, ...list(schema.anyOf).map(object), ...list(schema.oneOf).map(object)];
  const types = nodes.flatMap(node => typeof node.type === 'string' ? [node.type] : list(node.type).filter((type): type is string => typeof type === 'string'));
  if (types.includes('number')) return 'continuous';
  if (types.includes('integer')) return 'integer';
  return 'categorical';
}

function DeleteStudyDialog({ study, busy, onClose, onDelete }: { study: JourneyStudy; busy: boolean; onClose: () => void; onDelete: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [confirmation, setConfirmation] = useState('');
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog.current?.showModal) dialog.current.showModal(); else dialog.current?.setAttribute('open', '');
    dialog.current?.querySelector('input')?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);
  return <dialog ref={dialog} className="journey-delete-dialog" aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}><h2 id={titleId}>Delete {label(study)}?</h2><p>This removes this browser study and its retained-run references. Export any draft or evidence you want to keep first.</p><label className="pc-field"><span>Type the study name to delete</span><input className="pc-input" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" /></label><div className="journey-section-actions"><button className="pc-button" disabled={busy} onClick={onClose}>Keep study</button><button className="pc-button journey-delete-button" disabled={busy || confirmation !== label(study)} onClick={onDelete}>Delete study</button></div></dialog>;
}

/** JSON syntax editing only. Scientific validation stays with the platform. */
function JsonEditor({ label: title, value, onApply, kind = 'any', help }: { label: string; value: Json; onApply: (value: Json) => void; kind?: 'object' | 'array' | 'any'; help?: string }) {
  const encoded = pretty(value);
  const [draft, setDraft] = useState(encoded);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(encoded); setError(''); }, [encoded]);
  const apply = () => {
    try {
      const parsed: Json = JSON.parse(draft);
      canonicalJson(parsed);
      if (kind === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) throw new Error('Enter a JSON object.');
      if (kind === 'array' && !Array.isArray(parsed)) throw new Error('Enter a JSON array.');
      onApply(parsed); setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Enter valid finite JSON.'); }
  };
  return <div className="journey-json-editor"><label className="pc-field"><span>{title}</span><textarea className="pc-input journey-code" rows={Math.min(12, Math.max(3, draft.split('\n').length))} value={draft} aria-invalid={!!error} onChange={event => setDraft(event.target.value)} spellCheck={false} /></label>{help && <p className="pc-help">{help}</p>}{error && <p className="pc-error" role="alert">{error}</p>}<button className="pc-button" type="button" disabled={draft === encoded} onClick={apply}>Apply {title}</button></div>;
}

function BindingPicker({ capabilities, value, onChange, label: title }: { capabilities: JourneyCapabilities; value: string; onChange: (value: string) => void; label: string }) {
  const entries = Object.entries(capabilities.bindings).filter(([, entry]) => entry.status === 'supported');
  const groups = [...new Set(entries.map(([name]) => name.split('.')[0]))].sort();
  return <label className="pc-field"><span>{title}</span><select className="pc-input" value={value} onChange={event => onChange(event.target.value)}><option value="">Choose an input…</option>{groups.map(group => <optgroup key={group} label={group}>{entries.filter(([name]) => name.split('.')[0] === group).map(([name, entry]) => <option key={name} value={name}>{name}{entry.unit && entry.unit !== 'native' ? ` · ${entry.unit}` : ''}</option>)}</optgroup>)}</select></label>;
}

function NumberListField({ label: title, value, onChange, help }: { label: string; value: Json; onChange: (value: Json) => void; help?: string }) {
  const current = list(value).join(', ');
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(current); }, [current]);
  const apply = () => {
    const values = draft.trim() ? draft.split(/[\s,]+/).map(Number) : [];
    if (values.some(item => !Number.isFinite(item))) { setError('Use numbers separated by commas or spaces.'); return; }
    setError(''); onChange(values);
  };
  return <div className="journey-list-field"><label className="pc-field"><span>{title}</span><input className="pc-input" value={draft} aria-invalid={!!error} onChange={event => setDraft(event.target.value)} onBlur={apply} /></label>{help && <p className="pc-help">{help}</p>}{error && <p className="pc-error" role="alert">{error}</p>}</div>;
}

function ChoiceEditor({ binding, kind, value, onChange }: { binding: string; kind: string; value: Json; onChange: (value: Json) => void }) {
  const current = list(value).map(item => typeof item === 'string' || typeof item === 'number' ? String(item) : pretty(item)).join('\n');
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState('');
  useEffect(() => { setDraft(current); }, [current]);
  const apply = () => {
    const values = draft.split('\n').map(item => item.trim()).filter(Boolean);
    if (kind !== 'categorical' && values.some(item => !Number.isFinite(Number(item)))) { setError('Use one finite number per line.'); return; }
    setError(''); onChange(kind === 'categorical' ? values : values.map(Number));
  };
  return <div className="journey-json-editor"><label className="pc-field"><span>Choices for {binding}</span><textarea className="pc-input" rows={4} value={draft} onChange={event => setDraft(event.target.value)} aria-invalid={!!error} /></label><p className="pc-help">One {kind === 'categorical' ? 'named choice' : 'number'} per line. Categories have no numerical distance.</p>{error && <p className="pc-error" role="alert">{error}</p>}<button className="pc-button" disabled={draft === current} onClick={apply}>Apply choices for {binding}</button><details><summary>Structured choices JSON</summary><JsonEditor label={`Structured choices for ${binding}`} value={value} kind="array" onApply={onChange} help="Use the owner’s full structured values for construction sets or other object-valued choices." /></details></div>;
}

function WeatherEditor({ assignment, index, onChange, onRemove }: { assignment: JsonRecord; index: number; onChange: (value: JsonRecord) => void; onRemove: () => void }) {
  const request = object(assignment.request);
  const kind = text(request.kind);
  const locations = list(request.locations);
  const changeRequest = (change: JsonRecord) => onChange({ ...assignment, request: { ...request, ...change } });
  const changeLocation = (position: number, change: JsonRecord) => changeRequest({ locations: locations.map((item, itemIndex) => itemIndex === position ? { ...object(item), ...change } : item) });
  return <section className="journey-input-row" aria-label={`Weather assignment ${index + 1}`}><div className="journey-row-heading"><h4>{text(assignment.id) || `Weather ${index + 1}`}</h4><button className="icon-button" aria-label={`Remove weather assignment ${index + 1}`} onClick={onRemove}><Trash2 size={17} /></button></div><div className="journey-form-grid"><label className="pc-field"><span>Weather label</span><input className="pc-input" value={text(assignment.id)} onChange={event => onChange({ ...assignment, id: event.target.value })} /></label><label className="pc-field"><span>Weather source</span><select className="pc-input" value={kind || (assignment.weather ? 'retained' : '')} onChange={event => { const next = event.target.value; onChange({ ...assignment, weather: null, request: next === 'amy_batch' ? { kind: next, provider: 'smhi', years: [], locations: [], subjects_by_location: {}, morphing: [], options: {} } : next ? { kind: next, path: '' } : null }); }}><option value="">Choose when ready</option>{assignment.weather && <option value="retained">Retained weather artifact</option>}<option value="epw">Supplied EPW</option><option value="tmy">Supplied TMY EPW</option><option value="amy_batch">Actual years · AMY batch</option></select></label></div>
    {(kind === 'epw' || kind === 'tmy') && <><label className="pc-field"><span>EPW path in the execution environment</span><input className="pc-input" value={text(request.path)} onChange={event => changeRequest({ path: event.target.value })} placeholder="weather/selected-year.epw" /></label><div className="journey-form-grid"><label className="pc-field"><span>Source calendar year</span><input className="pc-input" type="number" value={typeof request.calendar_year === 'number' ? request.calendar_year : ''} onChange={event => changeRequest({ calendar_year: number(event.target.value) })} /></label><label className="pc-field"><span>Weather provider / source</span><input className="pc-input" value={text(request.provider)} onChange={event => changeRequest({ provider: event.target.value })} /></label></div></>}
    {kind === 'amy_batch' && <><NumberListField label="Actual weather years" value={request.years ?? []} onChange={years => changeRequest({ years })} help="Enter the observed source years, separated by commas. Future climate periods are separate morphing settings." />{locations.map((location, position) => { const item = object(location); return <div className="journey-weather-location" key={position}><div className="journey-form-grid"><label className="pc-field"><span>Location {position + 1} name</span><input className="pc-input" value={text(item.name)} onChange={event => changeLocation(position, { name: event.target.value })} /></label><label className="pc-field"><span>SMHI station ID · optional</span><input className="pc-input" type="number" value={typeof item.station_id === 'number' ? item.station_id : ''} onChange={event => changeLocation(position, { station_id: number(event.target.value) })} /></label><label className="pc-field"><span>Latitude · degrees</span><input className="pc-input" type="number" step="any" value={typeof item.latitude === 'number' ? item.latitude : ''} onChange={event => changeLocation(position, { latitude: number(event.target.value) })} /></label><label className="pc-field"><span>Longitude · degrees</span><input className="pc-input" type="number" step="any" value={typeof item.longitude === 'number' ? item.longitude : ''} onChange={event => changeLocation(position, { longitude: number(event.target.value) })} /></label></div><button className="pc-button" onClick={() => changeRequest({ locations: locations.filter((_, itemIndex) => itemIndex !== position) })}>Remove location {position + 1}</button></div>; })}<button className="pc-button" onClick={() => changeRequest({ locations: [...locations, { name: '', station_id: null, latitude: null, longitude: null }] })}>Add AMY location</button><p className="pc-help">Supply a station ID or a coordinate pair. Provider resolution, calendars and completeness are checked by the platform.</p><details><summary>Future climate morphing</summary><JsonEditor label={`Future morphing settings ${index + 1}`} value={request.morphing ?? []} kind="array" onApply={morphing => changeRequest({ morphing })} help="Use complete owner-defined SSP/RCP configurations, including source and future period. No weather is generated by this form." /></details></>}
    {assignment.weather && <p className="pc-help">This assignment retains the example’s exact weather artifact. Changing its source makes a new unresolved draft input.</p>}<details><summary>Complete weather record and subject assignments</summary><JsonEditor label={`Weather assignment ${index + 1} JSON`} value={assignment} kind="object" onApply={value => onChange(object(value))} /></details>
  </section>;
}

function ParameterEditor({ parameter, descriptor, method, comparative, onChange, onRemove }: { parameter: JsonRecord; descriptor?: BindingDescriptor; method: string; comparative: boolean; onChange: (value: JsonRecord) => void; onRemove: () => void }) {
  const binding = text(parameter.binding);
  const distribution = object(parameter.distribution);
  const distributionKind = text(distribution.kind);
  const inheritedBaseline = parameter.baseline === 'inherit' || parameter.baseline === undefined;
  const primitiveChoices = list(parameter.choices).filter(value => value === null || typeof value !== 'object');
  const baselineChoice = primitiveChoices.findIndex(value => canonicalJson(value) === canonicalJson(parameter.baseline ?? null));
  const numericDistributionFields: Record<string, [string, string][]> = { normal: [['mean', 'Mean'], ['std', 'Standard deviation']], weibull: [['shape', 'Shape'], ['scale', 'Scale']], triangular: [['mode', 'Mode']], lognormal: [['mean_log', 'Mean of logarithm'], ['std_log', 'Standard deviation of logarithm']] };
  const patch = (change: JsonRecord) => onChange({ ...parameter, ...change });
  const chooseDistribution = (kind: string) => {
    const fields: Record<string, JsonRecord> = { uniform: {}, normal: { mean: null, std: null }, weibull: { shape: null, scale: null }, triangular: { mode: null }, lognormal: { mean_log: null, std_log: null }, discrete: { probabilities: null }, categorical: { probabilities: null } };
    patch({ distribution: kind ? { kind, ...fields[kind] } : null });
  };
  return <section className="journey-input-row" aria-label={`Parameter ${binding}`}><div className="journey-row-heading"><div><strong>{binding}</strong><small>{text(parameter.unit) || descriptor?.unit || 'Native input unit'}</small></div><button className="icon-button" type="button" aria-label={`Remove parameter ${binding}`} onClick={onRemove}><Trash2 size={17} /></button></div>
    <div className="journey-form-grid"><label className="pc-field"><span>Input domain</span><select className="pc-input" value={text(parameter.kind) || 'continuous'} onChange={event => patch({ kind: event.target.value })}><option value="continuous">Continuous range</option><option value="integer">Integer values</option><option value="categorical">Categorical choices</option></select></label><label className="pc-field"><span>Sampling scope</span><select className="pc-input" value={text(parameter.scope) || 'shared'} onChange={event => patch({ scope: event.target.value })}><option value="shared">Shared across buildings</option><option value="per_building">Per building</option><option value="per_group">Per group</option></select></label></div>
    {parameter.kind !== 'categorical' && <label className="journey-check"><input type="checkbox" checked={Array.isArray(parameter.choices)} onChange={event => patch({ choices: event.target.checked ? [] : null })} />Use finite values instead of a range</label>}
    {parameter.kind === 'categorical' || Array.isArray(parameter.choices) ? <ChoiceEditor binding={binding} kind={text(parameter.kind)} value={parameter.choices ?? []} onChange={choices => patch({ choices })} /> : <div className="journey-form-grid"><label className="pc-field"><span>Minimum</span><input className="pc-input" type="number" step="any" value={typeof parameter.min === 'number' ? parameter.min : ''} onChange={event => patch({ min: number(event.target.value) })} /></label><label className="pc-field"><span>Maximum</span><input className="pc-input" type="number" step="any" value={typeof parameter.max === 'number' ? parameter.max : ''} onChange={event => patch({ max: number(event.target.value) })} /></label></div>}
    <div className="journey-form-grid"><label className="pc-field"><span>Distribution{method === 'monte_carlo' ? ' · required for Monte Carlo' : ''}</span><select className="pc-input" value={distributionKind} onChange={event => chooseDistribution(event.target.value)}><option value="">Choose a distribution…</option>{['uniform', 'normal', 'weibull', 'triangular', 'lognormal', 'discrete', 'categorical'].map(kind => <option key={kind} value={kind}>{kind}</option>)}</select></label><label className="pc-field"><span>Bounds policy</span><select className="pc-input" value={text(parameter.bounds_policy) || 'truncate'} onChange={event => patch({ bounds_policy: event.target.value })}><option value="truncate">Truncate distribution to the domain</option><option value="validate">Report values outside the domain</option></select></label></div>
    {method === 'lhs' && <p className="pc-help">New LHS inputs start with a uniform distribution. Categorical allocation uses the owner’s finite-choice method.</p>}
    {method === 'monte_carlo' && !distributionKind && <p className="journey-warning">Choose an explicit distribution before platform validation.</p>}
    {numericDistributionFields[distributionKind] && <div className="journey-form-grid">{numericDistributionFields[distributionKind].map(([key, title]) => <label key={key} className="pc-field"><span>{title}</span><input className="pc-input" type="number" step="any" value={typeof distribution[key] === 'number' ? distribution[key] : ''} onChange={event => patch({ distribution: { ...distribution, [key]: number(event.target.value) } })} /></label>)}</div>}
    {['discrete', 'categorical'].includes(distributionKind) && <NumberListField label={`Choice probabilities for ${binding}`} value={distribution.probabilities ?? []} onChange={probabilities => patch({ distribution: { ...distribution, probabilities: list(probabilities).length ? probabilities : null } })} help="Optional weights in choice order. Empty means equal probability; the platform checks their values and total." />}
    {comparative && <div className="journey-baseline-editor"><label className="pc-field"><span>Reference value for {binding}</span><select className="pc-input" value={inheritedBaseline ? 'inherit' : 'selected'} onChange={event => patch({ baseline: event.target.value === 'inherit' ? 'inherit' : null })}><option value="inherit">Inherit each building’s value</option><option value="selected">Select baseline value</option></select></label>{!inheritedBaseline && (parameter.kind === 'continuous' || parameter.kind === 'integer' ? <label className="pc-field"><span>Selected baseline for {binding}</span><input className="pc-input" type="number" step={parameter.kind === 'integer' ? '1' : 'any'} value={typeof parameter.baseline === 'number' ? parameter.baseline : ''} onChange={event => patch({ baseline: number(event.target.value) })} /></label> : primitiveChoices.length > 0 ? <label className="pc-field"><span>Selected baseline for {binding}</span><select className="pc-input" value={baselineChoice < 0 ? '' : String(baselineChoice)} onChange={event => patch({ baseline: event.target.value === '' ? null : primitiveChoices[Number(event.target.value)] })}><option value="">Choose a declared value…</option>{primitiveChoices.map((choice, index) => <option key={index} value={index}>{typeof choice === 'string' ? choice : JSON.stringify(choice)}</option>)}</select></label> : <p className="pc-help">Declare choices above, or supply a structured baseline in the advanced editor.</p>)}<p className="pc-help">Workflows freezes the complete reference state when it prepares the experiment. This form only records your selection.</p><details><summary>Advanced baseline value</summary><JsonEditor label={`Baseline value for ${binding}`} value={parameter.baseline ?? null} onApply={baseline => patch({ baseline })} help="Use the owner’s complete value for a structured construction or another object-valued input." /></details></div>}
    <details><summary>Selectors and applicability</summary><JsonEditor label={`Selector for ${binding}`} value={parameter.selector ?? {}} kind="object" onApply={selector => patch({ selector })} help="Owner selectors identify subjects, groups and supported facade/storey overrides." /><JsonEditor label={`Applicability for ${binding}`} value={parameter.applies_when ?? {}} kind="object" onApply={applies_when => patch({ applies_when })} /></details>
  </section>;
}

export function StudyJourneyPage({ project, onRefresh }: ProjectPageProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const base = `/projects/${project.id}/studies`;
  const parts = location.pathname.slice(base.length).split('/').filter(Boolean);
  const creating = parts[0] === 'new';
  const studyId = creating ? '' : parts[0] || '';
  const view = parts[1] === 'run' ? 'run' : parts[1] === 'results' ? 'results' : 'setup';
  const [capabilities, setCapabilities] = useState<JourneyCapabilities | null>(null);
  const [examples, setExamples] = useState<VerifiedExample[]>([]);
  const [studies, setStudies] = useState<JourneyStudy[]>([]);
  const [study, setStudy] = useState<JourneyStudy | null>(null);
  const [spec, setSpec] = useState<StudyDocument | null>(null);
  const [editor, setEditor] = useState<JourneyStudy['editor']>({ section: 'buildings', guidedComplete: false });
  const [intent, setIntent] = useState<StudyIntent>('assess');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [binding, setBinding] = useState('');
  const [fixedBinding, setFixedBinding] = useState('');
  const [receipt, setReceipt] = useState<JsonRecord | null>(null);
  const [loadedDraftKey, setLoadedDraftKey] = useState('');
  const [deleting, setDeleting] = useState<JourneyStudy | null>(null);
  const draftKey = studyId ? `journey-editor:${project.id}:${studyId}` : '';
  const recipe = capabilities?.recipes.find(item => item.id === study?.recipeId);
  const dirty = !!(study && spec && canonicalJson(spec) !== canonicalJson(study.spec));
  const scientificDirty = !!(study && spec && canonicalJson(spec.workflow) !== canonicalJson(study.spec.workflow));
  const section = sections.find(item => item.id === editor.section) ?? sections[0];
  const runId = new URLSearchParams(location.search).get('run') ?? study?.matchedRunId ?? study?.runs.at(-1)?.id ?? '';
  const matched = !scientificDirty && !!study?.matchedRunId;

  useEffect(() => {
    let active = true; setError('');
    Promise.all([studioClient.journey.capabilities(), studioClient.journey.examples(), studioClient.journey.list(project.id)]).then(([nextCapabilities, nextExamples, nextStudies]) => { if (active) { setCapabilities(nextCapabilities); setExamples(nextExamples); setStudies(nextStudies); } }).catch(cause => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [project.id]);
  useEffect(() => {
    let active = true; setStudy(null); setSpec(null); setReceipt(null); setLoadedDraftKey(''); setError(''); setMessage('');
    if (!studyId) return;
    Promise.all([studioClient.journey.get(project.id, studyId), studioDrafts.get<{ spec: StudyDocument; editor: JourneyStudy['editor']; baseRevision: number }>(draftKey)]).then(([next, recovered]) => {
      if (!active) return;
      setStudy(next); setSpec(recovered?.spec ?? next.spec); setEditor(recovered?.editor ?? next.editor); setLoadedDraftKey(draftKey);
      if (recovered) setMessage(recovered.baseRevision === next.revision ? 'Recovered your local setup draft.' : 'Recovered a draft based on an earlier saved revision. Review it before saving.');
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : String(cause)); });
    return () => { active = false; };
  }, [project.id, studyId, draftKey]);
  useEffect(() => {
    if (!study || !spec || loadedDraftKey !== draftKey) return;
    if (canonicalJson(spec) === canonicalJson(study.spec) && canonicalJson(editor) === canonicalJson(study.editor)) return;
    void studioDrafts.set(draftKey, { spec, editor, baseRevision: study.revision }).catch(cause => setError(`Draft could not be saved locally: ${String(cause)}`));
  }, [spec, editor, study, draftKey, loadedDraftKey]);
  useEffect(() => {
    let active = true; setReceipt(null);
    if (view !== 'run' || !study?.matchedRunId || scientificDirty) return;
    studioClient.journey.preview(project.id, study.id).then(next => { if (active) setReceipt(next); }).catch(cause => { if (active) setError(String(cause)); });
    return () => { active = false; };
  }, [view, project.id, study?.id, study?.matchedRunId, scientificDirty]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function act(operation: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await operation(); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); } finally { setBusy(false); }
  }
  async function refreshStudies() { setStudies(await studioClient.journey.list(project.id)); await onRefresh(); }
  function editWorkflow(change: JsonRecord) {
    setSpec(current => { if (!current) return current; const { id: _identity, ...draft } = current; return { ...draft, workflow: { ...current.workflow, ...change } }; });
  }
  function editEnvelope(part: 'metadata' | 'protocol', key: string, value: string) {
    setSpec(current => { if (!current) return current; const { id: _identity, ...draft } = current; return { ...draft, [part]: { ...current[part], [key]: value } }; });
  }
  async function saveDraft(complete = false) {
    if (!study || !spec) return;
    const nextEditor = { ...editor, guidedComplete: complete || editor.guidedComplete };
    const next = await studioClient.journey.save(project.id, study.id, spec, nextEditor, study.revision);
    setStudy(next); setSpec(next.spec); setEditor(next.editor); await studioDrafts.remove(draftKey); await refreshStudies();
    setMessage('Study draft saved. Scientific inputs require platform validation and execution.');
  }
  async function loadExample(exampleId: string) {
    if (!study) return;
    if (dirty) await saveDraft();
    const next = await studioClient.journey.openExample(project.id, study.id, exampleId);
    setStudy(next); setSpec(next.spec); setEditor(next.editor); await studioDrafts.remove(draftKey); await refreshStudies();
    setMessage('Opened the original worked example and its retained verification evidence. No simulation was started.');
    navigate(`${base}/${study.id}/run`);
  }
  const workflow = spec?.workflow ?? {};
  const sampling = object(workflow.sampling);
  const parameters = list(workflow.parameters);
  const subjects = list(workflow.subjects);
  const weather = list(workflow.weather);
  const engines = list(workflow.engines);
  const outputs = list(workflow.outputs);
  const outputTitles: Record<string, string> = { space_heating_demand_kwh: 'Space-heating demand', delivered_energy: 'Delivered energy by carrier', lca: 'Declared life-cycle impacts' };
  const outputChoices = [...new Map([
    ...Object.values(capabilities?.templates ?? {}).flatMap(template => list(template.outputs)),
    ...outputs,
    { name: 'lca', resolution: 'assessment', required: true, level: 'building', unit: null },
  ].map(item => [text(object(item).name), object(item)])).values()].filter(item => text(item.name));
  const method = text(sampling.method);
  const comparative = workflow.baseline === true || workflow.template === 'comparative';
  const setParameter = (index: number, value: JsonRecord) => editWorkflow({ parameters: parameters.map((item, position) => position === index ? value : item) });
  function addParameter() {
    if (!binding || !capabilities) return;
    const descriptor = capabilities.bindings[binding];
    const kind = parameterKind(descriptor);
    editWorkflow({ parameters: [...parameters, { binding, kind, unit: descriptor.unit ?? '', min: null, max: null, choices: kind === 'categorical' ? [] : null, distribution: method === 'monte_carlo' ? null : { kind: 'uniform' }, bounds_policy: 'truncate', baseline: 'inherit', scope: 'shared', selector: {}, applies_when: {} }] }); setBinding('');
  }
  function downloadDraft() {
    if (!spec) return;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(spec, null, 2)}\n`], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url;
    anchor.download = `${(text(spec.metadata.name) || 'study').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 80)}.json`;
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
    setMessage('Downloaded the current portable study draft. Platform validation is still required.');
  }

  const workedExamples = () => recipe?.exampleAvailable ? <section className="journey-examples"><h3>Learn from a verified example</h3><p>Opening an example replaces this draft with its original frozen teaching model and settings. It uses its own building, rather than your project’s buildings. Previous retained runs stay available.</p>{examples.map(example => <div className="journey-example" key={example.id}><div><strong>{example.title}</strong><p>{example.description}</p></div><button className="pc-button" disabled={busy} onClick={() => void act(() => loadExample(example.id))}>Open worked example</button></div>)}</section> : <p className="pc-help">This recipe can be authored as a draft. A matching worked example is not supplied in this increment.</p>;

  if (!capabilities && !error) return <p role="status">Opening study authoring…</p>;
  if (!studyId) return <div className="study-journey"><PageHeading eyebrow="YOUR RESEARCH" title={creating ? 'What would you like to investigate?' : 'Studies'} description="Start from a question. Buildings, weather and engines can be combined in the same study." actions={!creating && <Link className="pc-button pc-button--primary" to={`${base}/new`}><Plus size={16} />New study</Link>} />{error && <Notice tone="danger">{error}</Notice>}
    {creating ? <><fieldset className="journey-intents"><legend>Choose a starting point</legend>{intents.map(item => <label className={`journey-intent ${intent === item.id ? 'is-selected' : ''}`} key={item.id}><input type="radio" name="study-intent" value={item.id} checked={intent === item.id} onChange={() => setIntent(item.id)} /><img src={icons[`../../../design/pocket-cad/journey-icons/svg/study-${item.id}.svg`]} width={32} height={32} alt="" /><span><strong>{item.title}</strong><small>{item.description}</small></span></label>)}</fieldset><details className="journey-recipe-comparison"><summary>Compare study recipes</summary><div className="pc-table-wrap"><table className="pc-table"><caption>Compare study recipes</caption><thead><tr><th>Recipe</th><th>Minimum inputs</th><th>Method</th><th>Assumptions and limits</th><th>Result view</th><th>Worked example</th></tr></thead><tbody>{capabilities?.recipes.map(item => <tr key={item.id}><th scope="row">{item.title}</th><td>{item.minimumInputs.join('; ')}</td><td>{item.method}</td><td>{item.assumptions.join('; ')}</td><td>{item.resultsPreset}</td><td>{item.exampleAvailable ? 'Available' : 'Draft only'}</td></tr>)}</tbody></table></div></details><section className="journey-recipes" aria-label={`${intent} study recipes`}>{capabilities?.recipes.filter(item => item.intent === intent).map(item => <article className="journey-recipe" key={item.id}><p className="eyebrow">{item.method}</p><h2>{item.title}</h2><p>{item.question}</p><p className="pc-help">{item.exampleAvailable ? 'Verified worked example available' : 'Flexible draft · platform execution required'}</p><button className="pc-button pc-button--primary" disabled={busy} onClick={() => void act(async () => { const created = await studioClient.journey.create(project.id, item.id); await refreshStudies(); navigate(`${base}/${created.id}/setup`); })}>Start {item.title}</button></article>)}</section><Link className="text-link" to={base}><ArrowLeft size={15} />Back to studies</Link></> : <><div className="journey-study-list">{studies.map(item => <article className="journey-study-card" key={item.id}><img className="journey-study-icon" src={icons[`../../../design/pocket-cad/journey-icons/svg/study-${capabilities?.recipes.find(candidate => candidate.id === item.recipeId)?.intent || 'assess'}.svg`]} width={32} height={32} alt="" /><div className="journey-study-card-main"><Link className="record-link" to={`${base}/${item.id}/${item.matchedRunId ? 'results' : 'setup'}`}><h2>{label(item)}</h2></Link><p>{text(item.spec.protocol.question) || capabilities?.recipes.find(candidate => candidate.id === item.recipeId)?.title}</p><span className="pc-help">{item.matchedRunId ? 'Matching verified example' : 'Draft · requires platform validation and execution'} · Revision {item.revision} · {formatDate(item.updatedAt)}</span></div><div className="journey-study-card-actions"><Link className="pc-button" to={`${base}/${item.id}/setup`}>Open study</Link><button className="pc-button" disabled={busy} aria-label={`Duplicate ${label(item)}`} onClick={() => void act(async () => { const duplicate = await studioClient.journey.duplicate(project.id, item.id); await refreshStudies(); navigate(`${base}/${duplicate.id}/setup`); })}><Copy size={15} />Duplicate</button><button className="pc-button" disabled={busy} aria-label={`Delete ${label(item)}`} onClick={() => setDeleting(item)}><Trash2 size={15} />Delete</button></div></article>)}</div>{studies.length === 0 && <EmptyState title="Your question starts here" action={<Link className="pc-button pc-button--primary" to={`${base}/new`}>Create a study</Link>}>Assess a model, compare alternatives or explore the inputs that matter.</EmptyState>}{project.studies.length > 0 && <details className="journey-legacy"><summary>Earlier prototype studies · {project.studies.length}</summary><p className="pc-help">Their existing inputs and illustrative outcomes remain available separately.</p>{project.studies.map(item => <p key={item.id}><Link to={`/projects/${project.id}/legacy-studies?study=${item.id}`}>{item.name}</Link><span className="pc-help"> · {item.status}</span></p>)}</details>}</>}
    {deleting && <DeleteStudyDialog study={deleting} busy={busy} onClose={() => setDeleting(null)} onDelete={() => void act(async () => { await studioClient.journey.remove(project.id, deleting.id); await studioDrafts.remove(`journey-editor:${project.id}:${deleting.id}`); setDeleting(null); await refreshStudies(); setMessage('Study removed from this browser workspace.'); })} />}
  </div>;
  if (!study || !spec) return error ? <Notice tone="danger">{error}</Notice> : <p role="status">Opening study draft…</p>;

  return <div className="study-journey"><Link className="text-link journey-back" to={base}><ArrowLeft size={15} />All studies</Link><PageHeading eyebrow={recipe?.title || 'STUDY'} title={text(spec.metadata.name) || 'Untitled study'} description={text(spec.protocol.question)} actions={<button className="pc-button" disabled={busy} onClick={() => void act(() => saveDraft())}>Save draft</button>} />
    <nav className="journey-workspace-nav" aria-label="Study workspace">{(['setup', 'run', 'results'] as const).map(item => <Link key={item} to={`${base}/${study.id}/${item}${item === 'results' && runId ? `?run=${encodeURIComponent(runId)}` : ''}`} aria-current={view === item ? 'page' : undefined}>{item === 'setup' ? 'Setup' : item === 'run' ? 'Run' : 'Results'}</Link>)}<span>{matched ? 'Verified example attached' : 'Draft · execution required'}</span></nav>
    {error && <Notice tone="danger">{error}</Notice>}{message && <Notice tone="success">{message}</Notice>}{dirty && <p className="journey-draft-state" role="status">Edits are recovered locally. Save this draft to retain a new revision. Earlier runs keep their original inputs.</p>}
    {view === 'setup' && <div className="journey-setup-layout"><nav className="journey-setup-nav" aria-label="Setup sections">{sections.map((item, index) => <button key={item.id} type="button" aria-current={editor.section === item.id ? 'step' : undefined} onClick={() => setEditor(current => ({ ...current, section: item.id }))}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}</button>)}</nav><section className="journey-setup-section"><div className="journey-section-heading"><p className="eyebrow">{editor.guidedComplete ? 'EDIT YOUR STUDY' : 'GUIDED SETUP'}</p><h2>{section.title}</h2><p>{section.description}</p></div>
      {editor.section === 'buildings' && <><div className="journey-form-grid"><label className="pc-field"><span>Study name</span><input className="pc-input" value={text(spec.metadata.name)} onChange={event => editEnvelope('metadata', 'name', event.target.value)} /></label><label className="pc-field"><span>Research question</span><input className="pc-input" value={text(spec.protocol.question)} onChange={event => editEnvelope('protocol', 'question', event.target.value)} /></label></div><p>Your project contains {project.buildings.filter(item => item.included).length} selected building(s). A project’s visual prototype is not yet a resolved platform model.</p><Link className="text-link" to={`/projects/${project.id}/buildings`}>Review project buildings <ArrowRight size={14} /></Link><button className="pc-button" type="button" onClick={() => { const existing = new Set(subjects.map(item => text(object(item).id))); editWorkflow({ subjects: [...subjects, ...project.buildings.filter(item => item.included && !existing.has(item.id)).map(item => ({ id: item.id, group: null, building: null, source: null }))] }); }}>Add selected project buildings as unresolved inputs</button><p className="pc-help">No physical properties are invented or transferred from illustrative project fields. Supply the platform’s complete Building or supported source record before execution.</p>{subjects.map((subject, index) => <details className="journey-input-row" key={index}><summary>{text(object(subject).id) || `Building ${index + 1}`} · {object(subject).building ? 'retained Building input' : 'unresolved input'}</summary><label className="pc-field"><span>Group for {text(object(subject).id) || `building ${index + 1}`}</span><input className="pc-input" value={text(object(subject).group)} onChange={event => editWorkflow({ subjects: subjects.map((item, position) => position === index ? { ...object(item), group: event.target.value || null } : item) })} placeholder="Optional group name" /></label><JsonEditor label={`Building input ${index + 1}`} value={subject} kind="object" onApply={value => editWorkflow({ subjects: subjects.map((item, position) => position === index ? value : item) })} help="Keep complete owner-authored building data, source evidence and group identities. Geometry, envelope, systems and operation are validated by the platform." /><button className="pc-button" onClick={() => editWorkflow({ subjects: subjects.filter((_, position) => position !== index) })}>Remove building input {index + 1}</button></details>)}<details className="journey-advanced"><summary>Author complete subjects JSON</summary><JsonEditor label="Subjects JSON" value={subjects} kind="array" onApply={value => editWorkflow({ subjects: value })} /></details></>}
      {editor.section === 'experiment' && <><label className="pc-field"><span>Design method</span><select className="pc-input" value={workflow.template === 'comparative' ? 'comparative' : method === 'explicit' ? 'fixed' : method === 'grid' ? 'grid' : text(workflow.template) || 'lhs'} onChange={event => { const chosen = event.target.value; const template = ['fixed', 'grid'].includes(chosen) ? 'lhs' : chosen; editWorkflow({ template, baseline: template === 'comparative' ? true : workflow.baseline ?? false, sampling: { ...sampling, method: chosen === 'fixed' ? 'explicit' : chosen === 'comparative' ? 'grid' : chosen, ...(chosen === 'fixed' ? { samples: 1 } : {}) } }); }}><option value="fixed">Fixed assessment · no varying inputs</option><option value="grid">Finite grid · explicit combinations</option><option value="lhs">LHS · explore ranges</option><option value="monte_carlo">Monte Carlo · uncertain inputs</option><option value="comparative">Comparative · reference and alternatives</option></select></label><p className="pc-help">A fixed assessment uses the unchanged owner template with no varying inputs. LHS and Monte Carlo describe how cases are sampled; they do not calculate sensitivity indices.</p><label className="journey-check"><input type="checkbox" checked={workflow.baseline === true} onChange={event => editWorkflow({ baseline: event.target.checked })} />Include each building’s reference state</label>{comparative && <Notice>The reference belongs to this study. No separate completed project baseline is required. Each building’s complete reference state is frozen when the platform prepares the experiment.</Notice>}<div className="journey-form-grid"><label className="pc-field"><span>Requested samples</span><input className="pc-input" type="number" value={typeof sampling.samples === 'number' ? sampling.samples : ''} onChange={event => editWorkflow({ sampling: { ...sampling, samples: number(event.target.value) } })} /></label><label className="pc-field"><span>Random seed</span><input className="pc-input" type="number" value={typeof sampling.seed === 'number' ? sampling.seed : ''} onChange={event => editWorkflow({ sampling: { ...sampling, seed: number(event.target.value) } })} /></label></div>{workflow.template === 'comparative' && <label className="pc-field"><span>Candidate design</span><select className="pc-input" value={method} onChange={event => editWorkflow({ sampling: { ...sampling, method: event.target.value } })}><option value="grid">Finite choices</option><option value="explicit">Named alternatives</option><option value="lhs">LHS</option><option value="monte_carlo">Monte Carlo</option></select></label>}<div className="journey-add-input"><BindingPicker capabilities={capabilities!} value={binding} onChange={setBinding} label="Vary a physical input" /><button className="pc-button" disabled={!binding || parameters.some(item => object(item).binding === binding)} onClick={addParameter}><Plus size={15} />Add parameter</button></div>{parameters.map((parameter, index) => <ParameterEditor key={`${text(object(parameter).binding)}-${index}`} parameter={object(parameter)} descriptor={capabilities?.bindings[text(object(parameter).binding)]} method={method} comparative={comparative} onChange={value => setParameter(index, value)} onRemove={() => editWorkflow({ parameters: parameters.filter((_, position) => position !== index) })} />)}<details className="journey-advanced"><summary>Fixed physical inputs</summary><p className="pc-help">Fixed values apply across the study, including its reference. They are physical input changes, not material-backed renovation events.</p><div className="journey-add-input"><BindingPicker capabilities={capabilities!} value={fixedBinding} onChange={setFixedBinding} label="Set a fixed input" /><button className="pc-button" disabled={!fixedBinding} onClick={() => { editWorkflow({ model_inputs: { ...object(workflow.model_inputs), [fixedBinding]: { value: null, selector: {} } } }); setFixedBinding(''); }}>Add fixed input</button></div><JsonEditor label="Fixed input JSON" value={workflow.model_inputs ?? {}} kind="object" onApply={model_inputs => editWorkflow({ model_inputs })} /></details><details className="journey-advanced"><summary>Named material-backed alternatives</summary><p className="pc-help">Each alternative contains its complete owner-authored Building and material history. Changing only a coefficient does not establish embodied impacts.</p><JsonEditor label="Alternatives JSON" value={workflow.scenarios ?? []} kind="array" onApply={scenarios => editWorkflow({ scenarios, baseline: true })} /></details><p className="pc-help">Correlated sampling and automatic calibration are not offered by this authoring journey. Unsupported input choices remain subject to owner capability checks.</p></>}
      {editor.section === 'conditions' && <><fieldset className="journey-engine-options"><legend>Energy engines</legend>{[['epsm_rc', 'RC'], ['energyplus', 'EnergyPlus']].map(([id, title]) => <label key={id}><input type="checkbox" checked={engines.includes(id)} onChange={event => editWorkflow({ engines: event.target.checked ? [...engines, id] : engines.filter(item => item !== id) })} />{title}</label>)}</fieldset><p className="pc-help">Choose both to request paired engine evaluations. The platform checks whether each model and requested output is supported.</p><h3>Weather assignments</h3><p>Retain supplied weather or describe a source to resolve later. Editing these fields does not fetch weather.</p>{weather.map((item, index) => <WeatherEditor key={index} assignment={object(item)} index={index} onChange={value => editWorkflow({ weather: weather.map((current, position) => position === index ? value : current) })} onRemove={() => editWorkflow({ weather: weather.filter((_, position) => position !== index) })} />)}<button className="pc-button" onClick={() => editWorkflow({ weather: [...weather, { id: `weather-${weather.length + 1}`, weather: null, subjects: null, request: null, metadata: {} }] })}>Add weather assignment</button><p className="pc-help">Supplied EPW/TMY files, AMY year/location batches and provider-supported future morphing use the owner’s request definitions. TMY generation is not implied.</p><h3>Requested outputs</h3><p className="pc-help">The list below comes from the owner template. Additional signals and declared impacts need supported engine and assessment settings; selecting them does not manufacture results.</p><fieldset className="journey-output-options"><legend>Results to retain</legend>{outputChoices.map(output => { const requirement = outputs.find(item => object(item).name === output.name); return <label className="journey-output-choice" key={text(output.name)}><input type="checkbox" checked={!!requirement} onChange={event => editWorkflow({ outputs: event.target.checked ? [...outputs, output] : outputs.filter(item => object(item).name !== output.name) })} /><span><strong>{outputTitles[text(output.name)] || text(output.name)}</strong><small>{text(output.resolution)} · {text(output.level)}{output.unit ? ` · ${text(output.unit)}` : ''}</small></span></label>; })}</fieldset><details className="journey-advanced"><summary>Complete output requirements</summary><JsonEditor label="Output requirements" value={outputs} kind="array" onApply={value => editWorkflow({ outputs: value })} /></details><details className="journey-advanced"><summary>Engine and assessment settings</summary><JsonEditor label="Engine settings" value={workflow.engine_settings ?? {}} kind="object" onApply={engine_settings => editWorkflow({ engine_settings })} help="Preserve explicit owner settings, declared impact factors/modules and assessment period. No scientific defaults are chosen by this form." /></details><details className="journey-advanced"><summary>Execution settings</summary><JsonEditor label="Execution settings" value={workflow.execution ?? {}} kind="object" onApply={execution => editWorkflow({ execution })} /></details></>}
      {editor.section === 'review' && <><div className="journey-review-question"><p className="eyebrow">YOUR QUESTION</p><h3>{text(spec.protocol.question) || 'Add a research question'}</h3><dl className="journey-definition"><dt>Recipe</dt><dd>{recipe?.title}</dd><dt>Building inputs</dt><dd>{subjects.length} authored entries</dd><dt>Varying inputs</dt><dd>{parameters.length} declared parameters</dd><dt>Engines</dt><dd>{engines.map(item => typeof item === 'string' ? item : '').join(', ') || 'Unresolved'}</dd><dt>Weather</dt><dd>{weather.length} assignments</dd><dt>Design</dt><dd>{method || 'Unresolved'}</dd></dl></div><Notice>Requires platform validation and execution. This browser edits the study document; it does not expand scientific cases, verify physical readiness or start engines.</Notice>{recipe && <details><summary>Recipe inputs and assumptions</summary><h4>Inputs to review</h4><ul>{recipe.minimumInputs.map(item => <li key={item}>{item}</li>)}</ul><h4>Method limits</h4><ul>{recipe.assumptions.map(item => <li key={item}>{item}</li>)}</ul></details>}{workedExamples()}<details className="journey-advanced"><summary>Complete portable study document</summary><JsonEditor label="Study document JSON" value={spec as unknown as Json} kind="object" onApply={value => { const next = object(value); if (next.format !== 'epsm-study-spec/1' || !next.metadata || !next.protocol || !next.workflow || !next.reporting) { setError('Keep the portable study format and its metadata, protocol, workflow and reporting sections.'); return; } setSpec(value as unknown as StudyDocument); }} help="Only JSON syntax is checked here. The platform owns schema and physical validation." /></details><button className="pc-button pc-button--primary" disabled={busy} onClick={() => void act(async () => { await saveDraft(true); navigate(`${base}/${study.id}/run`); })}><Check size={16} />Save setup and review run options</button></>}
      {editor.section !== 'review' && <div className="journey-section-actions"><button className="pc-button" disabled={busy} onClick={() => void act(() => saveDraft())}>Save draft</button><button className="pc-button pc-button--primary" onClick={() => setEditor(current => ({ ...current, section: sections[Math.min(sections.length - 1, sections.findIndex(item => item.id === current.section) + 1)].id }))}>Continue <ArrowRight size={15} /></button></div>}
    </section></div>}
    {view === 'run' && <section className="journey-run"><h2>{matched ? 'Verified worked example' : 'Your execution options'}</h2>{matched ? <><Notice tone="success">This unchanged study matches a retained verified example. Its completed receipt and results are available; opening them does not launch another run.</Notice>{receipt ? <><p>{typeof receipt.case_count === 'number' ? `${receipt.case_count} evaluations in the retained plan.` : 'The original plan and its retained checks are available.'}</p><p className="pc-help">{text(receipt.qualification)}</p><details><summary>Inspect retained verification receipt</summary><pre className="journey-receipt">{pretty(receipt)}</pre></details></> : <p role="status">Reading retained evidence…</p>}<Link className="pc-button pc-button--primary" to={`${base}/${study.id}/results?run=${encodeURIComponent(study.matchedRunId!)}`}>Open verified results <ArrowRight size={15} /></Link></> : <><Notice>Requires platform validation and execution. This frontend does not run your edited study. Save its portable document for a platform-enabled environment.</Notice><p>Preparation will resolve physical requirements, freeze complete inputs and expand the exact case matrix through Workflows.</p><button className="pc-button" onClick={downloadDraft}>Download study specification JSON</button><p className="pc-help">The download contains the current draft, including unresolved fields. It is not a prepared or validated execution plan.</p>{workedExamples()}</>}{study.runs.length > 0 && <section className="journey-run-history"><h3>Retained runs</h3><p className="pc-help">Earlier evidence keeps its original scientific inputs when your draft changes.</p>{study.runs.map(run => <div key={run.id}><span>Verified example · {formatDate(run.openedAt)}<small>{run.archiveId}</small></span><Link className="pc-button" to={`${base}/${study.id}/results?run=${encodeURIComponent(run.id)}`}>Open retained results</Link></div>)}</section>}</section>}
    {view === 'results' && (runId ? <StudyResultsView projectId={project.id} study={study} runId={runId} /> : <EmptyState title="No retained results yet" action={<Link className="pc-button" to={`${base}/${study.id}/run`}>Review run options</Link>}>Authored drafts need platform execution. Supported recipes also offer a verified worked example.</EmptyState>)}
  </div>;
}
