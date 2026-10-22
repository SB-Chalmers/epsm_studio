// SPDX-License-Identifier: MIT
import type { Project } from '../domain/types';
import type { JourneyCapabilities, JourneyClient, JourneyStudy, JsonRecord, RecipeId, ResultIndex, StudyDocument, VerifiedExample } from '../domain/studyJourney';
import { canonicalJson, studyDisplayTitle, workflowFingerprint } from '../domain/studyJourney';

interface Host {
  transaction<T>(operation: (project: (id: string) => Project, clearRecovery: (projectId: string, studyId: string) => void) => T): Promise<T>;
  now(): number;
  touch(project: Project): void;
}
const copy = <T,>(value: T): T => structuredClone(value);
const cache = new Map<string, Promise<unknown>>();
/** Only small metadata is fetched here. Archives and series remain direct downloads. */
async function asset<T>(url: string): Promise<T> {
  if (!url.startsWith('/study-platform/')) throw new Error('Unexpected study asset location.');
  let pending = cache.get(url);
  if (!pending) {
    pending = fetch(url).then(async response => {
      if (!response.ok) throw new Error('The study example could not be loaded. Try again.');
      return response.json();
    }).catch(error => { cache.delete(url); throw error; });
    cache.set(url, pending);
  }
  return copy(await pending) as T;
}
export function createJourneyClient(host: Host): JourneyClient {
  const capabilities = () => asset<JourneyCapabilities>('/study-platform/capabilities.json');
  const examples = () => asset<VerifiedExample[]>('/study-platform/examples.json');
  const find = (project: Project, id: string) => {
    const found = project.journeyStudies?.find(study => study.id === id);
    if (!found) throw new Error('Study not found in this project.');
    return found;
  };
  const stamp = () => new Date(host.now()).toISOString();
  const uid = () => `study-${crypto.randomUUID()}`;
  async function result(projectId: string, studyId: string, runId: string) {
    const run = await host.transaction(project => {
      const study = find(project(projectId), studyId);
      const selected = study.runs.find(item => item.id === runId);
      if (!selected) throw new Error('Retained run not found in this study.');
      return selected;
    });
    const example = (await examples()).find(item => item.id === run.exampleId && item.archiveId === run.archiveId);
    if (!example) throw new Error('The retained example is unavailable.');
    const index = await asset<ResultIndex>(example.indexUrl);
    if (index.archiveId !== run.archiveId) throw new Error('The result archive identity differs from the retained run.');
    // Recheck ownership after asynchronous reads (including account switches).
    await host.transaction(project => find(project(projectId), studyId));
    return index;
  }
  return {
    capabilities, examples,
    list: projectId => host.transaction(project => project(projectId).journeyStudies ?? []),
    get: (projectId, studyId) => host.transaction(project => find(project(projectId), studyId)),
    create: async (projectId, recipeId: RecipeId) => {
      const data = await capabilities();
      const recipe = data.recipes.find(item => item.id === recipeId);
      if (!recipe || !data.templates[recipe.template]) throw new Error('Choose an available study recipe.');
      const workflow = copy(data.templates[recipe.template]);
      if (['performance', 'weather', 'engines'].includes(recipeId)) workflow.sampling = { ...(workflow.sampling as JsonRecord), method: 'explicit', samples: 1 };
      if (recipeId === 'engines') workflow.engines = ['epsm_rc', 'energyplus'];
      return host.transaction(project => {
        const current = project(projectId);
        const study: JourneyStudy = {
          id: uid(), projectId, recipeId, revision: 1, updatedAt: stamp(),
          spec: { format: 'epsm-study-spec/1', metadata: { name: recipe.title }, protocol: { question: recipe.question }, workflow, reporting: {} },
          editor: { section: 'buildings', guidedComplete: false }, runs: [], matchedRunId: null,
        };
        (current.journeyStudies ??= []).push(study); host.touch(current); return study;
      });
    },
    save: async (projectId, studyId, document, editor, expectedRevision) => {
      canonicalJson(document);
      if (document.format !== 'epsm-study-spec/1' || ['metadata','protocol','workflow','reporting'].some(key => {
        const value = (document as unknown as Record<string, unknown>)[key];
        return !value || typeof value !== 'object' || Array.isArray(value);
      })) throw new Error('Use the composed Study specification with object sections.');
      if (typeof document.metadata.name !== 'string' || !document.metadata.name.trim()) throw new Error('Give your study a name.');
      const spec = copy(document); delete spec.id; // The owner derives a new identity from edited content.
      const fingerprint = await workflowFingerprint(spec.workflow);
      return host.transaction(project => {
        const current = project(projectId); const study = find(current, studyId);
        if (study.revision !== expectedRevision) throw new Error('This study changed in another view. Reload it before saving.');
        const changed = canonicalJson(study.spec) !== canonicalJson(spec);
        study.spec = spec; study.editor = copy(editor);
        if (changed) study.revision += 1;
        study.updatedAt = stamp();
        study.matchedRunId = study.runs.find(run => run.scientificSpecFingerprint === fingerprint)?.id ?? null;
        host.touch(current); return study;
      });
    },
    remove: (projectId, studyId) => host.transaction((project, clearRecovery) => {
      const current = project(projectId); find(current, studyId);
      current.journeyStudies = current.journeyStudies!.filter(study => study.id !== studyId); clearRecovery(projectId, studyId); host.touch(current);
    }),
    duplicate: (projectId, studyId) => host.transaction(project => {
      const current = project(projectId); const source = find(current, studyId);
      const study = copy(source); study.id = uid(); study.revision = 1; study.updatedAt = stamp();
      study.spec.metadata.name = `${studyDisplayTitle(source)} · copy`; delete study.spec.id;
      study.runs = []; study.matchedRunId = null;
      (current.journeyStudies ??= []).push(study); host.touch(current); return study;
    }),
    openExample: async (projectId, studyId, exampleId) => {
      const expectedRevision = await host.transaction(project => find(project(projectId), studyId).revision);
      const example = (await examples()).find(item => item.id === exampleId);
      if (!example) throw new Error('Choose an available worked example.');
      const spec = await asset<StudyDocument>(example.specUrl);
      const fingerprint = await workflowFingerprint(spec.workflow);
      return host.transaction(project => {
        const current = project(projectId); const source = find(current, studyId);
        if (source.revision !== expectedRevision) throw new Error('This study changed while the example was loading. Reload it before opening the example.');
        if (!['performance', 'alternatives', 'engines'].includes(source.recipeId)) throw new Error('This recipe does not yet have a verified worked example.');
        // The worked example is a separate application study. Its scientific
        // question and inputs remain the archived author's original record.
        const run = { id: `example-${crypto.randomUUID()}`, exampleId, archiveId: example.archiveId, scientificSpecFingerprint: fingerprint, openedAt: stamp() };
        const study: JourneyStudy = {
          id: uid(), projectId, recipeId: source.recipeId, revision: 1, updatedAt: stamp(),
          spec: copy(spec), editor: { section: 'review', guidedComplete: true },
          presentation: { title: example.title, description: example.description,
            originalName: typeof spec.metadata.name === 'string' ? spec.metadata.name : '',
            originalQuestion: typeof spec.protocol.question === 'string' ? spec.protocol.question : '' },
          runs: [run], matchedRunId: run.id,
        };
        (current.journeyStudies ??= []).push(study); host.touch(current); return study;
      });
    },
    preview: async (projectId, studyId) => {
      const run = await host.transaction(project => {
        const study = find(project(projectId), studyId);
        return study.runs.find(item => item.id === study.matchedRunId) ?? null;
      });
      if (!run) return null;
      const example = (await examples()).find(item => item.id === run.exampleId && item.archiveId === run.archiveId);
      if (!example) return null;
      const preview = await asset<JsonRecord>(example.previewUrl);
      const stillMatched = await host.transaction(project => find(project(projectId), studyId).matchedRunId === run.id);
      return stillMatched ? preview : null;
    },
    results: result,
    caseDetails: async (projectId, studyId, runId, caseId) => {
      const index = await result(projectId, studyId, runId);
      const row = index.evaluations.find(item => item.caseId === caseId);
      if (!row) throw new Error('Evaluation not found in this retained run.');
      const details = await asset<JsonRecord>(row.detailUrl);
      if (details.caseId !== row.caseId || (details.evaluationId !== undefined && details.evaluationId !== row.evaluationId)) throw new Error('Evaluation evidence identity differs from the selected case.');
      await host.transaction(project => find(project(projectId), studyId)); return details;
    },
  };
}
