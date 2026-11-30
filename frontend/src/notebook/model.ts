// SPDX-License-Identifier: MIT
/** Application editing state around the unchanged, owner-authored Study document. */
import type { Json, JsonRecord, StudyDocument } from '../domain/studyJourney';
import { canonicalJson } from '../domain/studyJourney';

export type NotebookRecipeId = 'performance' | 'scenarios' | 'effects' | 'uncertainty';
export type NotebookIntent = 'assess' | 'compare' | 'explore';
export type ChapterId = 'question' | 'buildings' | 'inputs' | 'design' | 'conditions' | 'outputs' | 'review' | 'execution';
export type DomainId = 'geometry' | 'fabric' | 'windows' | 'airflow' | 'occupancy' | 'context';
export type InputMode = 'fixed' | 'choices' | 'range';
export type SamplingScope = 'shared' | 'per_building' | 'per_group';
export type DeliveryTarget = 'server' | 'local' | 'vera';

export interface NotebookBuffer {
  text: string;
  source: string;
  label: string;
  chapter: ChapterId;
}
export interface NotebookPendingSelection {
  id: string;
  domain: DomainId;
  label: string;
  reason: string;
}
export interface NotebookEditor {
  chapter: ChapterId;
  completed: ChapterId[];
  buffers: Record<string, NotebookBuffer>;
  unresolved: NotebookPendingSelection[];
  selectedDomain?: DomainId;
  /** Exact imported transport bytes are app state, never scientific inputs. */
  originalWorkflowSource?: string;
  originalWorkflowCanonical?: string;
  /** Records an explicit UI confirmation of an inherited reference value. */
  referenceBindings?: string[];
  /** Saved form requests and labels; geometry remains in owner Building documents. */
  buildingModels?: Record<string, import('./buildingAuthoring').BuildingModelPresentation>;
  geometryVariants?: {targetId:string;footprints:import('./buildingAuthoring').BuildingShape[];roofs:import('./buildingAuthoring').BuildingRoof[];labels:string[];form:JsonRecord;sourceChoices?:string};
  copiedFromStudy?: string;
}
export interface NotebookReview {
  studyRevision: number;
  workflowFingerprint: string;
  workflowSource: string;
  reviewedAt: string;
}
/** An illustrated delivery choice, never a scientific prepared plan or a run. */
export interface NotebookPlan {
  id: string;
  createdAt: string;
  studyRevision: number;
  workflowFingerprint: string;
  workflowSource: string;
  target: DeliveryTarget;
  status: 'illustrative';
  qualification: string;
}
export interface NotebookOwnerReport {
  sourceSha256: string;
  workflowSource: string;
  report: JsonRecord;
  importedAt: string;
}
export interface NotebookStudy {
  id: string;
  accountId: string;
  projectId: string;
  recipeId: NotebookRecipeId;
  presetId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  spec: StudyDocument;
  editor: NotebookEditor;
  review: NotebookReview | null;
  latestPlan: NotebookPlan | null;
  ownerReport: NotebookOwnerReport | null;
}
export interface NotebookRecovery {
  baseRevision: number;
  spec: StudyDocument;
  editor: NotebookEditor;
  updatedAt: string;
}
export interface NotebookChoice {
  id: string;
  label: string;
  value: Json;
  summary: string;
  properties?: JsonRecord;
  assumptions?: string[];
}
export interface NotebookBuildingTemplate {
  id: string;
  label: string;
  subjectUrl: string;
  assumptions: string[];
}
export interface NotebookWeather {
  id: string;
  label: string;
  station: string;
  request: JsonRecord;
  url: string;
  source: string;
  simulationCalendar: number;
  assumptions: string[];
}
export interface NotebookLibrary {
  format: 'epsm-studio-notebook-library/1';
  provenance: JsonRecord;
  studies: Record<'pilot' | 'full', {
    studyUrl: string; workflowUrl: string; bundleUrl: string;
    samplesPerShape: number; expectedDesigns: number; expectedEvaluations: number;
  }>;
  buildings: NotebookBuildingTemplate[];
  fabric: NotebookChoice[];
  constructionAlternatives: NotebookChoice[];
  airflow: NotebookChoice[];
  schedules: NotebookChoice[];
  context: NotebookChoice[];
  weather: NotebookWeather[];
  alternateConstruction: {
    baselineId: string; woodfibreId: string; baselineSubjectUrl: string;
    alternateSubjectUrl: string; studyUrl: string; workflowUrl: string;
    assumptions: string[]; [key: string]: unknown;
  };
}
export interface InputOptions {
  selector?: JsonRecord;
  scope?: SamplingScope;
  baseline?: Json;
  unit?: string;
  appliesWhen?: JsonRecord;
}
export interface RangeOptions extends InputOptions {
  min: number;
  max: number;
  kind?: 'continuous' | 'integer';
  distribution?: JsonRecord;
  boundsPolicy?: 'truncate' | 'validate';
}

export const copyNotebookValue = <T,>(value: T): T => structuredClone(value);
export const asRecord = (value: Json | undefined): JsonRecord => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const asList = (value: Json | undefined): Json[] => Array.isArray(value) ? value : [];
export function emptyNotebookEditor(): NotebookEditor {
  return { chapter: 'question', completed: [], buffers: {}, unresolved: [] };
}
export function withoutStudyIdentity(spec: StudyDocument): StudyDocument {
  const next = copyNotebookValue(spec);
  delete next.id;
  // These are derived transport identities, never WorkflowDefinition inputs.
  // Physical subject, material and source identities inside values are retained.
  for (const key of ['id', 'workflow_id', 'plan_id', 'source_sha256']) delete next.workflow[key];
  return next;
}
/** Display/transport serialization only. Scientific identity belongs to the owners. */
export function workflowSource(spec: StudyDocument): string {
  return `${JSON.stringify(spec.workflow, null, 2)}\n`;
}
export function exportedWorkflowSource(study: NotebookStudy): string {
  return study.editor.originalWorkflowSource !== undefined
    && study.editor.originalWorkflowCanonical === canonicalJson(study.spec.workflow)
    ? study.editor.originalWorkflowSource : workflowSource(study.spec);
}
export function studySource(spec: StudyDocument): string {
  return `${JSON.stringify(withoutStudyIdentity(spec), null, 2)}\n`;
}
export async function sha256Text(source: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}
export function isReviewCurrent(study: NotebookStudy): boolean {
  return !!study.review && study.review.studyRevision === study.revision && study.review.workflowSource === workflowSource(study.spec);
}
export function isPlanCurrent(study: NotebookStudy): boolean {
  return isReviewCurrent(study) && !!study.latestPlan && study.latestPlan.studyRevision === study.revision && study.latestPlan.workflowSource === workflowSource(study.spec);
}
export function isOwnerReportCurrent(study: NotebookStudy): boolean {
  return !!study.ownerReport && study.ownerReport.workflowSource === exportedWorkflowSource(study);
}

export interface NotebookFormDiagnostic {
  code: string;
  chapter: ChapterId;
  message: string;
  severity: 'error' | 'info';
  binding?: string;
}
/** Presence/selection checks only: never a physical validation or readiness verdict. */
export function notebookFormDiagnostics(study: NotebookStudy): NotebookFormDiagnostic[] {
  const diagnostics: NotebookFormDiagnostic[] = [];
  const issue = (code: string, chapter: ChapterId, message: string, severity: 'error' | 'info' = 'error', binding?: string) => {
    diagnostics.push({ code, chapter, message, severity, ...(binding ? { binding } : {}) });
  };
  const workflow = study.spec.workflow, subjects = asList(workflow.subjects), weather = asList(workflow.weather);
  const parameters = asList(workflow.parameters).map(asRecord), scenarios = asList(workflow.scenarios);
  const engines = asList(workflow.engines), sampling = asRecord(workflow.sampling), method = sampling.method;
  if (!String(study.spec.metadata.name ?? '').trim()) issue('missing_name', 'question', 'Give the study a name.');
  if (!String(study.spec.protocol.question ?? '').trim()) issue('missing_question', 'question', 'State your research question.');
  if (!subjects.length) issue('missing_subjects', 'buildings', 'Select at least one building or an explicit source.');
  for (const value of subjects) {
    const subject = asRecord(value);
    if (!subject.building && !subject.source) issue('missing_building_input', 'buildings', `Choose a model or source for ${String(subject.id ?? 'this building')}.`);
    else if (!subject.building) issue('unresolved_subject', 'buildings', `The source for ${String(subject.id)} still needs explicit platform resolution.`, 'info');
  }
  if (!weather.length) issue('missing_weather', 'conditions', 'Assign at least one weather artifact or request.');
  for (const value of weather) {
    const entry = asRecord(value);
    if (!entry.weather && !entry.request) issue('missing_weather_input', 'conditions', `Select a file or request for ${String(entry.id ?? 'this weather case')}.`);
    else if (!entry.weather) issue('unresolved_weather', 'conditions', `${String(entry.id)} needs platform weather resolution; its request remains unresolved.`, 'info');
  }
  if (!engines.length) issue('missing_engines', 'conditions', 'Select at least one engine.');
  for (const engine of engines) if (!asRecord(workflow.engine_settings)[String(engine)]) issue('missing_engine_settings', 'conditions', `Select explicit settings for ${String(engine)}.`);
  if (!asList(workflow.outputs).length) issue('missing_outputs', 'outputs', 'Request at least one recorded output.');
  if (study.recipeId === 'scenarios' && !parameters.length && !scenarios.length && weather.length < 2 && engines.length < 2) {
    issue('missing_alternatives', 'inputs', 'Select alternatives or at least two weather files or engines to compare.');
  }
  if (study.recipeId === 'scenarios' && scenarios.length === 1 && !parameters.length && workflow.baseline !== true && weather.length < 2 && engines.length < 2) {
    issue('single_alternative', 'inputs', 'Add another named alternative or explicitly include the selected building as a reference.');
  }
  if ((study.recipeId === 'effects' || study.recipeId === 'uncertainty') && !parameters.length) issue('missing_varying_inputs', 'inputs', 'Select at least one varying input or complete choice.');
  if ((method === 'lhs' || method === 'monte_carlo') && (!Number.isInteger(sampling.samples) || Number(sampling.samples) < 1)) issue('missing_samples', 'design', 'Enter a positive whole-number sample count.');
  for (const parameter of parameters) {
    const binding = String(parameter.binding ?? 'input');
    if (method === 'monte_carlo' && !asRecord(parameter.distribution).kind) issue('missing_distribution', 'inputs', `Choose an explicit distribution for ${binding}.`, 'error', binding);
    if ((method === 'grid' || method === 'explicit') && !asList(parameter.choices).length) issue('missing_finite_choices', 'inputs', `Declare finite choices for ${binding}.`, 'error', binding);
    if (parameter.scope === 'per_group' && subjects.some(subject => !asRecord(subject).group)) issue('missing_groups', 'buildings', 'Give every selected building an explicit group for per-group variation.', 'error', binding);
    if (workflow.baseline === true && (parameter.baseline === undefined || parameter.baseline === null || parameter.baseline === 'inherit' && !study.editor.referenceBindings?.some(value => canonicalBinding(value) === canonicalBinding(binding)))) {
      issue('missing_reference_selection', 'inputs', `Select a reference value for ${binding}, or explicitly confirm each building’s current value.`, 'error', binding);
    }
  }
  if (workflow.baseline === true && !parameters.length && !subjects.some(subject => !!asRecord(subject).building)) issue('missing_reference_model', 'buildings', 'Select the complete building state used as the reference.');
  for (const pending of study.editor.unresolved) issue('unresolved_selection', 'inputs', `${pending.label}: ${pending.reason}`);
  for (const chapter of new Set(Object.values(study.editor.buffers).map(buffer=>buffer.chapter))) {
    issue('unfinished_inputs', chapter, `Apply or discard unfinished ${chapter === 'conditions' ? 'weather selection' : chapter === 'buildings' ? 'building geometry' : 'input'} edits.`);
  }
  return diagnostics;
}
export const formDiagnostics = notebookFormDiagnostics;

const bindingAliases: Record<string, string> = {
  'facade.wwr': 'facade.default_wwr',
  'envelope.infiltration_ach': 'hvac.airflow.envelope_infiltration_ach',
  'systems.ventilation.topology': 'hvac.airflow.topology',
  'systems.ventilation.heat_recovery': 'hvac.airflow.sensible_recovery_effectiveness',
  'geometry.floor_height_m': 'geometry.storey_height_m',
  reference_area_m2: 'load_reference_area_m2',
};
/** Known owner spellings only; this does not decide physical applicability. */
export function canonicalBinding(binding: string): string {
  return bindingAliases[binding] ?? binding;
}
export function inputUnit(binding: string): string {
  const canonical = canonicalBinding(binding);
  if (canonical === 'operation.heating_setpoint' || canonical === 'operation.cooling_setpoint') return 'degC';
  if (canonical.endsWith('_per_m2')) return '1/m2';
  if (canonical.endsWith('_w_m2')) return 'W/m2';
  if (canonical.endsWith('_m2')) return 'm2';
  if (canonical.endsWith('_ach')) return '1/h';
  if (canonical.endsWith('_deg')) return 'deg';
  if (canonical.endsWith('_m')) return 'm';
  if (['geometry.storeys', 'facade.default_wwr', 'operation.occupancy_fraction', 'thermal_bridge_uplift_fraction'].includes(canonical)) return '1';
  return 'native';
}
function competes(left: string, right: string): boolean {
  const a = canonicalBinding(left), b = canonicalBinding(right);
  return a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);
}
function editable(spec: StudyDocument, binding: string): StudyDocument {
  if (!binding.trim()) throw new Error('Choose a physical input.');
  const next = withoutStudyIdentity(spec);
  next.workflow.parameters = asList(next.workflow.parameters).filter(value => !competes(String(asRecord(value).binding ?? ''), binding));
  next.workflow.model_inputs = Object.fromEntries(Object.entries(asRecord(next.workflow.model_inputs)).filter(([key]) => !competes(key, binding)));
  return next;
}
function previousParameter(spec: StudyDocument, binding: string): JsonRecord {
  return asRecord(asList(spec.workflow.parameters).find(value => canonicalBinding(String(asRecord(value).binding ?? '')) === canonicalBinding(binding)));
}
function previousSelector(spec: StudyDocument, binding: string): JsonRecord {
  const previous = previousParameter(spec, binding);
  if (previous.selector) return asRecord(previous.selector);
  const fixed = Object.entries(asRecord(spec.workflow.model_inputs)).find(([key]) => canonicalBinding(key) === canonicalBinding(binding));
  return asRecord(asRecord(fixed?.[1]).selector);
}
function assertValue(value: Json): void {
  if (value === null) throw new Error('Choose a complete value before applying this input.');
  canonicalJson(value);
}
export function editFixed(spec: StudyDocument, binding: string, value: Json, options: InputOptions = {}): StudyDocument {
  assertValue(value);
  const next = editable(spec, binding);
  next.workflow.model_inputs = { ...asRecord(next.workflow.model_inputs), [binding]: { value: copyNotebookValue(value), selector: copyNotebookValue(options.selector ?? previousSelector(spec, binding)) } };
  return next;
}
export function editChoices(spec: StudyDocument, binding: string, choices: Json[], options: InputOptions & { kind?: 'categorical' | 'integer' | 'continuous'; probabilities?: number[] } = {}): StudyDocument {
  if (!choices.length) throw new Error('Choose at least one complete alternative before applying.');
  choices.forEach(assertValue);
  const previous = previousParameter(spec, binding);
  const kind = options.kind ?? (previous.kind as string | undefined) ?? 'categorical';
  const next = editable(spec, binding);
  const method = asRecord(next.workflow.sampling).method;
  const parameter: JsonRecord = {
    ...copyNotebookValue(previous),
    binding, kind, unit: options.unit ?? String(previous.unit ?? inputUnit(binding)),
    min: null, max: null, choices: copyNotebookValue(choices),
    distribution: method === 'monte_carlo' ? { kind: kind === 'categorical' ? 'categorical' : 'discrete', probabilities: options.probabilities ?? null } : { kind: 'uniform' },
    bounds_policy: previous.bounds_policy ?? 'truncate', baseline: options.baseline ?? previous.baseline ?? 'inherit',
    scope: options.scope ?? previous.scope ?? 'shared', selector: copyNotebookValue(options.selector ?? previousSelector(spec, binding)),
    applies_when: copyNotebookValue(options.appliesWhen ?? asRecord(previous.applies_when)),
  };
  next.workflow.parameters = [...asList(next.workflow.parameters), parameter];
  if (options.baseline !== undefined && options.baseline !== 'inherit') next.workflow.baseline = true;
  return next;
}
export function editRange(spec: StudyDocument, binding: string, options: RangeOptions): StudyDocument {
  if (!Number.isFinite(options.min) || !Number.isFinite(options.max) || options.min > options.max) throw new Error('Apply a complete minimum and maximum in increasing order.');
  const previous = previousParameter(spec, binding);
  const next = editable(spec, binding);
  const method = asRecord(next.workflow.sampling).method;
  if (method === 'grid' || method === 'explicit') throw new Error('Finite designs need explicit choices. Choose a sampling method before applying a range.');
  const distribution = options.distribution ?? (method === 'monte_carlo' ? null : { kind: 'uniform' });
  if (!distribution) throw new Error('Choose an explicit distribution for this uncertain input.');
  const parameter: JsonRecord = {
    ...copyNotebookValue(previous),
    binding, kind: options.kind ?? (previous.kind === 'integer' ? 'integer' : 'continuous'), unit: options.unit ?? String(previous.unit ?? inputUnit(binding)),
    min: options.min, max: options.max, choices: null, distribution: copyNotebookValue(distribution),
    bounds_policy: options.boundsPolicy ?? previous.bounds_policy ?? 'truncate', baseline: options.baseline ?? previous.baseline ?? 'inherit',
    scope: options.scope ?? previous.scope ?? 'shared', selector: copyNotebookValue(options.selector ?? previousSelector(spec, binding)),
    applies_when: copyNotebookValue(options.appliesWhen ?? asRecord(previous.applies_when)),
  };
  next.workflow.parameters = [...asList(next.workflow.parameters), parameter];
  if (options.baseline !== undefined && options.baseline !== 'inherit') next.workflow.baseline = true;
  return next;
}
export function removeInput(spec: StudyDocument, binding: string): StudyDocument {
  return editable(spec, binding);
}
export function patchWorkflow(spec: StudyDocument, patch: JsonRecord): StudyDocument {
  canonicalJson(patch);
  const next = withoutStudyIdentity(spec);
  next.workflow = { ...next.workflow, ...copyNotebookValue(patch) };
  return next;
}
/** Form-level checks only. Public owner roundtrip/preflight is a separate gate. */
export function checkNotebookDocument(spec: StudyDocument): void {
  canonicalJson(spec);
  if (spec.format !== 'epsm-study-spec/1') throw new Error('Use the composed Study specification.');
  for (const key of ['metadata', 'protocol', 'workflow', 'reporting'] as const) {
    if (!spec[key] || typeof spec[key] !== 'object' || Array.isArray(spec[key])) throw new Error(`Keep the ${key} section as an object.`);
  }
  if (typeof spec.metadata.name !== 'string' || !spec.metadata.name.trim()) throw new Error('Give the study a name.');
  if (spec.workflow.format !== 'epsm-workflow/1') throw new Error('Use an owner Workflow specification.');
}
