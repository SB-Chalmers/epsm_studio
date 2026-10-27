// SPDX-License-Identifier: MIT
/** A local notebook adapter behind StudioClient. It performs no scientific execution. */
import { openDB } from 'idb';
import type { JsonRecord, StudyDocument } from '../domain/studyJourney';
import { canonicalJson } from '../domain/studyJourney';
import {
  asList, asRecord, checkNotebookDocument, copyNotebookValue as copy, editChoices,
  editRange, emptyNotebookEditor, exportedWorkflowSource, isReviewCurrent, notebookFormDiagnostics,
  sha256Text, withoutStudyIdentity, workflowSource,
} from './model';
import type {
  DeliveryTarget, NotebookEditor, NotebookLibrary, NotebookOwnerReport, NotebookRecipeId,
  NotebookRecovery, NotebookStudy,
} from './model';
import { notebookDomains, notebookInputs, notebookPreset, notebookPresets, notebookRecipe, notebookRecipes } from './registry';
import { requestOwnerBuilding, type BuildingAuthoringCatalogue, type BuildingAuthoringRequest, type BuildingAuthoringResult } from './buildingAuthoring';

export const NOTEBOOK_DATABASE_NAME = 'epsm-studio-notebook-v1';
export const NOTEBOOK_LIBRARY_URL = '/study-authoring/notebook-library.json';
export interface NotebookAdapterOptions {
  databaseName?: string;
  now?: () => number;
  id?: () => string;
  loadAsset?: (url: string) => Promise<unknown>;
  /** Tests and intentionally empty projects can opt out of the one-time seed. */
  seed?: boolean;
}
export interface NotebookDiscovery {
  recipes: typeof notebookRecipes;
  presets: typeof notebookPresets;
  domains: typeof notebookDomains;
  inputs: typeof notebookInputs;
  library: NotebookLibrary;
}
export interface NotebookAdapter {
  buildingCatalogue(): Promise<BuildingAuthoringCatalogue>;
  authorBuilding(request: BuildingAuthoringRequest, signal?: AbortSignal): Promise<BuildingAuthoringResult>;
  inspectBuilding(subject: JsonRecord, signal?: AbortSignal): Promise<BuildingAuthoringResult>;
  customizeBuildings(projectId: string, studyId: string): Promise<NotebookStudy>;
  discover(): Promise<NotebookDiscovery>;
  library(): Promise<NotebookLibrary>;
  list(projectId: string): Promise<NotebookStudy[]>;
  get(projectId: string, studyId: string): Promise<NotebookStudy>;
  create(projectId: string, recipeId: NotebookRecipeId, presetId?: string): Promise<NotebookStudy>;
  save(projectId: string, studyId: string, spec: StudyDocument, editor: NotebookEditor, expectedRevision: number): Promise<NotebookStudy>;
  duplicate(projectId: string, studyId: string): Promise<NotebookStudy>;
  remove(projectId: string, studyId: string): Promise<void>;
  review(projectId: string, studyId: string, expectedRevision?: number): Promise<NotebookStudy>;
  selectDelivery(projectId: string, studyId: string, target: DeliveryTarget): Promise<NotebookStudy>;
  setTrainingSize(projectId: string, studyId: string, size: 'pilot' | 'full', expectedRevision: number): Promise<NotebookStudy>;
  importOwnerReport(projectId: string, studyId: string, report: JsonRecord, source?: string): Promise<NotebookStudy>;
  importWorkflow(projectId: string, studyId: string, source: string, expectedRevision: number): Promise<NotebookStudy>;
  loadSubject(templateId: string): Promise<JsonRecord>;
  recovery: {
    get(projectId: string, studyId: string): Promise<NotebookRecovery | null>;
    set(projectId: string, studyId: string, recovery: NotebookRecovery): Promise<void>;
    remove(projectId: string, studyId: string): Promise<void>;
  };
  reset(projectId?: string): Promise<void>;
}
interface AccountNotebookState {
  version: 1;
  seededProjects: string[];
  studies: NotebookStudy[];
  recovery: Record<string, NotebookRecovery>;
}
const freshState = (): AccountNotebookState => ({ version: 1, seededProjects: [], studies: [], recovery: {} });
const recoveryKey = (projectId: string, studyId: string) => JSON.stringify([projectId, studyId]);

export function createNotebookAdapter(accountId: string, options: NotebookAdapterOptions = {}): NotebookAdapter {
  if (!accountId.trim()) throw new Error('Sign in before opening a study notebook.');
  const now = options.now ?? Date.now;
  const uid = options.id ?? (() => crypto.randomUUID());
  const stamp = () => new Date(now()).toISOString();
  const database = () => openDB(options.databaseName ?? NOTEBOOK_DATABASE_NAME, 1, {
    upgrade(db) { if (!db.objectStoreNames.contains('accounts')) db.createObjectStore('accounts'); },
  });
  const assets = new Map<string, Promise<unknown>>();
  async function asset<T>(url: string): Promise<T> {
    if (!/^\/(?:study-authoring|study-platform|building-authoring)\//.test(url) || url.includes('..') || url.includes('\\')) throw new Error('Unexpected notebook asset location.');
    let result = assets.get(url);
    if (!result) {
      result = (options.loadAsset ? options.loadAsset(url) : fetch(url).then(async response => {
        if (!response.ok) throw new Error('The notebook library is unavailable. Try again.');
        return response.json();
      })).catch(error => { assets.delete(url); throw error; });
      assets.set(url, result);
    }
    return copy(await result) as T;
  }
  async function library(): Promise<NotebookLibrary> {
    const value = await asset<NotebookLibrary>(NOTEBOOK_LIBRARY_URL);
    if (value.format !== 'epsm-studio-notebook-library/1') throw new Error('This notebook library has an unsupported format.');
    return value;
  }
  async function transact<T>(operation: (state: AccountNotebookState) => T): Promise<T> {
    const db = await database();
    try {
      const transaction = db.transaction('accounts', 'readwrite');
      const stored = await transaction.store.get(accountId) as AccountNotebookState | undefined;
      const state = stored ?? freshState();
      if (state.version !== 1) throw new Error('This notebook store has an unsupported format.');
      let result: T;
      try { result = operation(state); }
      catch (error) { transaction.abort(); await transaction.done.catch(() => undefined); throw error; }
      await transaction.store.put(state, accountId);
      await transaction.done;
      return copy(result);
    } finally { db.close(); }
  }
  function find(state: AccountNotebookState, projectId: string, studyId: string): NotebookStudy {
    const study = state.studies.find(item => item.accountId === accountId && item.projectId === projectId && item.id === studyId);
    if (!study) throw new Error('Study not found in this account and project.');
    return study;
  }
  async function loadSubject(templateId: string): Promise<JsonRecord> {
    const selected = (await library()).buildings.find(item => item.id === templateId);
    if (!selected) throw new Error('Choose an available building template.');
    return asset<JsonRecord>(selected.subjectUrl);
  }
  async function initialSpec(recipeId: NotebookRecipeId, presetId: string): Promise<StudyDocument> {
    const recipe = notebookRecipe(recipeId), preset = notebookPreset(recipeId, presetId);
    const data = await library();
    if (preset.id === 'training-data') return asset<StudyDocument>(data.studies.pilot.studyUrl);
    if (preset.id === 'biobased') return asset<StudyDocument>(data.alternateConstruction.studyUrl);
    const training = await asset<StudyDocument>(data.studies.pilot.studyUrl);
    const template = await asset<JsonRecord>(`/study-platform/templates/${recipe.template}.json`);
    let spec: StudyDocument = {
      format: 'epsm-study-spec/1', metadata: { name: preset.title, type: 'parametric' },
      protocol: { question: preset.question, assumptions: ['Illustrative teaching inputs; not a calibrated or measured building.'] },
      workflow: {
        ...template,
        sampling: { ...asRecord(template.sampling), method: recipe.method, samples: recipe.method === 'explicit' ? 1 : 100, seed: 17 },
        engine_settings: copy(asRecord(training.workflow.engine_settings)),
        baseline: false,
        execution: { executor: 'local', workers: 1 },
      }, reporting: {},
    };
    // Starting presets use a complete teaching Building. Unresolved catalogue
    // choices added later remain editor selections rather than invented inputs.
    if (data.buildings[0]) spec.workflow.subjects = [await asset<JsonRecord>(data.buildings[0].subjectUrl)];
    if (data.weather[0]) spec.workflow.weather = [{ id: data.weather[0].id, weather: null, subjects: null, request: copy(data.weather[0].request), metadata: {} }];
    if (preset.id === 'weather' || preset.id === 'engines') {
      spec.workflow.template = 'lhs';
      spec.workflow.sampling = { ...asRecord(spec.workflow.sampling), method: 'explicit', samples: 1 };
      spec.workflow.baseline = false;
      spec.workflow.parameters = []; spec.workflow.scenarios = [];
      if (preset.id === 'weather') spec.workflow.weather = data.weather.map(item => ({ id: item.id, weather: null, subjects: null, request: copy(item.request), metadata: {} }));
      if (preset.id === 'engines') spec.workflow.engines = ['epsm_rc', 'energyplus'];
    } else if (preset.id === 'fabric' || preset.id === 'windows') {
      spec = editChoices(spec, 'envelope.construction_set', data.fabric.map(item => item.value), { unit: 'native' });
      if (preset.limitation) spec.protocol.assumptions = [...asList(spec.protocol.assumptions), preset.limitation];
    } else if (preset.id === 'occupancy') {
      if (recipeId === 'uncertainty') spec = editRange(spec, 'operation.occupant_density_per_m2', { min: 0.012, max: 0.022, unit: '1/m2', distribution: { kind: 'uniform' } });
      else spec = editChoices(spec, 'operation.occupancy_fraction', data.schedules.map(item => item.value), { unit: '1' });
    } else if (preset.id === 'infiltration') {
      spec = editRange(spec, 'hvac.airflow.envelope_infiltration_ach', { min: 0.1, max: 1, unit: '1/h', distribution: { kind: 'uniform' } });
    }
    return spec;
  }
  function record(specification: StudyDocument, projectId: string, recipeId: NotebookRecipeId, presetId: string): NotebookStudy {
    const spec = withoutStudyIdentity(specification);
    checkNotebookDocument(spec);
    return {
      id: `notebook-${uid()}`, accountId, projectId, recipeId, presetId,
      revision: 1, createdAt: stamp(), updatedAt: stamp(), spec,
      editor: { ...emptyNotebookEditor(), ...(presetId === 'material' ? { unresolved: [{ id: 'material-definition', domain: 'fabric' as const, label: 'Material definition', reason: 'Select a complete source-backed definition before declaring material uncertainty. No replacement value has been invented.' }] } : {}) }, review: null, latestPlan: null, ownerReport: null,
    };
  }
  async function seedProject(projectId: string): Promise<void> {
    if (options.seed === false) return;
    const needed = await transact(state => !state.seededProjects.includes(projectId));
    if (!needed) return;
    const seed = record(await initialSpec('effects', 'training-data'), projectId, 'effects', 'training-data');
    await transact(state => {
      if (state.seededProjects.includes(projectId)) return;
      if (!state.studies.some(item => item.projectId === projectId)) state.studies.push(seed);
      state.seededProjects.push(projectId);
    });
  }
  const adapter: NotebookAdapter = {
    buildingCatalogue: () => asset<BuildingAuthoringCatalogue>('/building-authoring/catalogue.json'),
    authorBuilding: requestOwnerBuilding,
    inspectBuilding: (subject, signal) => requestOwnerBuilding({ operation: 'inspect', subject }, signal),
    customizeBuildings: (projectId, studyId) => transact(state => {
      const source = find(state, projectId, studyId);
      const spec = withoutStudyIdentity(source.spec);
      spec.metadata.name = `${String(spec.metadata.name)} · custom geometry`;
      delete spec.protocol.expected_building_designs; delete spec.protocol.expected_evaluations;
      spec.protocol.assumptions = [...asList(spec.protocol.assumptions), 'Custom geometry study copied from the training example. Original training counts and geometry qualifications do not qualify these edits.'];
      const study = record(spec, projectId, source.recipeId, 'standard');
      study.editor.copiedFromStudy = source.id; study.editor.chapter = 'buildings';
      state.studies.push(study); return study;
    }),
    library,
    discover: async () => ({ recipes: copy(notebookRecipes), presets: copy(notebookPresets), domains: copy(notebookDomains), inputs: copy(notebookInputs), library: await library() }),
    list: async projectId => { await seedProject(projectId); return transact(state => state.studies.filter(item => item.projectId === projectId)); },
    get: (projectId, studyId) => transact(state => find(state, projectId, studyId)),
    create: async (projectId, recipeId, presetId = 'standard') => {
      const study = record(await initialSpec(recipeId, presetId), projectId, recipeId, presetId);
      return transact(state => { state.studies.push(study); if (!state.seededProjects.includes(projectId)) state.seededProjects.push(projectId); return study; });
    },
    save: async (projectId, studyId, document, editor, expectedRevision) => {
      checkNotebookDocument(document); canonicalJson(editor);
      const spec = withoutStudyIdentity(document);
      const savedEditor = copy(editor);
      if (savedEditor.geometryVariants?.sourceChoices && savedEditor.geometryVariants.sourceChoices !== JSON.stringify(asRecord(asList(spec.workflow.parameters).find(value=>asRecord(value).binding==='geometry.parts')).choices)) delete savedEditor.geometryVariants;
      if (savedEditor.originalWorkflowCanonical !== canonicalJson(spec.workflow)) {
        delete savedEditor.originalWorkflowCanonical;
        delete savedEditor.originalWorkflowSource;
      }
      return transact(state => {
        const study = find(state, projectId, studyId);
        if (study.revision !== expectedRevision) throw new Error('This study changed in another view. Reload before saving.');
        if (canonicalJson(withoutStudyIdentity(study.spec)) !== canonicalJson(spec)) study.revision += 1;
        study.spec = spec; study.editor = savedEditor; study.updatedAt = stamp();
        return study;
      });
    },
    duplicate: (projectId, studyId) => transact(state => {
      const source = find(state, projectId, studyId);
      const study = record(withoutStudyIdentity(source.spec), projectId, source.recipeId, source.presetId);
      study.spec.metadata.name = `${String(source.spec.metadata.name)} · copy`;
      study.editor = copy(source.editor); study.editor.completed = []; study.editor.chapter = 'question';
      state.studies.push(study); return study;
    }),
    remove: (projectId, studyId) => transact(state => {
      find(state, projectId, studyId);
      state.studies = state.studies.filter(item => item.id !== studyId || item.projectId !== projectId);
      delete state.recovery[recoveryKey(projectId, studyId)];
    }),
    review: async (projectId, studyId, expectedRevision) => {
      const original = await adapter.get(projectId, studyId);
      if (expectedRevision !== undefined && original.revision !== expectedRevision) throw new Error('This study changed before review. Save and review the current draft.');
      const errors = notebookFormDiagnostics(original).filter(issue => issue.severity === 'error');
      if (errors.length) throw new Error(errors.map(issue => issue.message).join(' '));
      const source = workflowSource(original.spec), fingerprint = await sha256Text(source);
      return transact(state => {
        const study = find(state, projectId, studyId);
        if (study.revision !== original.revision || workflowSource(study.spec) !== source) throw new Error('The setup changed during review. Review the current draft.');
        study.review = { studyRevision: study.revision, workflowFingerprint: fingerprint, workflowSource: source, reviewedAt: stamp() };
        study.updatedAt = stamp();
        study.editor.chapter = 'execution';
        if (!study.editor.completed.includes('review')) study.editor.completed.push('review');
        return study;
      });
    },
    selectDelivery: (projectId, studyId, target) => transact(state => {
      const study = find(state, projectId, studyId);
      if (!isReviewCurrent(study)) throw new Error('Review the current setup before choosing a delivery destination.');
      if (!['server', 'local', 'vera'].includes(target)) throw new Error('Choose an available delivery destination.');
      study.latestPlan = {
        id: `illustration-${uid()}`, createdAt: stamp(), studyRevision: study.revision,
        workflowFingerprint: study.review!.workflowFingerprint, workflowSource: study.review!.workflowSource,
        target, status: 'illustrative', qualification: 'Prototype delivery illustration. No plan was prepared, no job was submitted and no results were calculated from this setup.',
      };
      study.updatedAt = stamp();
      return study;
    }),
    setTrainingSize: async (projectId, studyId, size, expectedRevision) => {
      const study = await adapter.get(projectId, studyId);
      if (study.presetId !== 'training-data') throw new Error('Pilot/full sample presets apply to the training dataset only.');
      const chosen = (await library()).studies[size];
      const spec = withoutStudyIdentity(study.spec);
      spec.workflow.sampling = { ...asRecord(spec.workflow.sampling), samples: chosen.samplesPerShape };
      spec.protocol.expected_building_designs = chosen.expectedDesigns;
      spec.protocol.expected_evaluations = chosen.expectedEvaluations;
      return adapter.save(projectId, studyId, spec, study.editor, expectedRevision);
    },
    importOwnerReport: async (projectId, studyId, report, source) => {
      canonicalJson(report);
      if (report.format !== 'epsm-design-preview/1') throw new Error('Import an owner design-preview report.');
      const study = await adapter.get(projectId, studyId);
      const current = exportedWorkflowSource(study), bytes = source ?? current;
      if (canonicalJson(JSON.parse(bytes)) !== canonicalJson(study.spec.workflow)) throw new Error('The report source does not match the current workflow.');
      const digest = await sha256Text(bytes);
      if (report.source_sha256 !== digest) throw new Error('This owner report does not match the exact workflow bytes.');
      const retained: NotebookOwnerReport = { sourceSha256: digest, workflowSource: bytes, report: copy(report), importedAt: stamp() };
      return transact(state => {
        const latest = find(state, projectId, studyId);
        if (latest.revision !== study.revision || exportedWorkflowSource(latest) !== current) throw new Error('The workflow changed while the report was loading.');
        latest.editor.originalWorkflowSource = bytes;
        latest.editor.originalWorkflowCanonical = canonicalJson(latest.spec.workflow);
        latest.ownerReport = retained; return latest;
      });
    },
    importWorkflow: async (projectId, studyId, source, expectedRevision) => {
      const parsed = JSON.parse(source) as JsonRecord;
      canonicalJson(parsed);
      if (parsed.format !== 'epsm-workflow/1') throw new Error('Import the Workflow document, not the outer Study document.');
      const study = await adapter.get(projectId, studyId);
      const spec = withoutStudyIdentity(study.spec); spec.workflow = parsed;
      return adapter.save(projectId, studyId, spec, { ...study.editor, originalWorkflowSource: source, originalWorkflowCanonical: canonicalJson(parsed) }, expectedRevision);
    },
    loadSubject,
    recovery: {
      get: (projectId, studyId) => transact(state => { find(state, projectId, studyId); return state.recovery[recoveryKey(projectId, studyId)] ?? null; }),
      set: (projectId, studyId, recovery) => { canonicalJson(recovery); return transact(state => { find(state, projectId, studyId); state.recovery[recoveryKey(projectId, studyId)] = copy(recovery); }); },
      remove: (projectId, studyId) => transact(state => { find(state, projectId, studyId); delete state.recovery[recoveryKey(projectId, studyId)]; }),
    },
    reset: projectId => transact(state => {
      if (projectId === undefined) { Object.assign(state, freshState()); return; }
      const removed = state.studies.filter(study => study.projectId === projectId);
      state.studies = state.studies.filter(study => study.projectId !== projectId);
      state.seededProjects = state.seededProjects.filter(id => id !== projectId);
      for (const study of removed) delete state.recovery[recoveryKey(projectId, study.id)];
    }),
  };
  return adapter;
}
