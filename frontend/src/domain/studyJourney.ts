// SPDX-License-Identifier: MIT
/** Web transport and editing state. Scientific fields remain owner-owned JSON. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonRecord = { [key: string]: Json };
export type RecipeId = 'performance' | 'alternatives' | 'effects' | 'uncertainty' | 'weather' | 'engines';
export type StudyIntent = 'assess' | 'compare' | 'explore';
export type SetupSection = 'buildings' | 'experiment' | 'conditions' | 'review';
export interface StudyDocument {
  format: 'epsm-study-spec/1';
  metadata: JsonRecord;
  protocol: JsonRecord;
  workflow: JsonRecord;
  reporting: JsonRecord;
  id?: string;
}
export interface RecipeDescriptor {
  id: RecipeId; intent: StudyIntent; title: string; question: string;
  template: 'lhs' | 'monte_carlo' | 'comparative'; method: string;
  minimumInputs: string[]; assumptions: string[]; resultsPreset: string;
  exampleAvailable: boolean;
}
export interface BindingDescriptor {
  name?: string; unit?: string | null; description?: string; status?: string;
  schema?: JsonRecord; [key: string]: unknown;
}
export interface JourneyCapabilities {
  format: string; provenance: JsonRecord; recipes: RecipeDescriptor[];
  bindings: Record<string, BindingDescriptor>;
  templates: Record<string, JsonRecord>;
  studySchemaUrl: string; workflowSchemaUrl: string;
}
export interface JourneyRun {
  id: string; exampleId: string; archiveId: string; scientificSpecFingerprint: string; openedAt: string;
}
export interface JourneyStudy {
  id: string; projectId: string; recipeId: RecipeId; revision: number; updatedAt: string;
  spec: StudyDocument;
  editor: { section: SetupSection; guidedComplete: boolean };
  runs: JourneyRun[];
  matchedRunId: string | null;
  /** Application labels only; the imported scientific document remains unchanged. */
  presentation?: { title: string; description: string; originalName: string; originalQuestion: string };
}
export function studyDisplayTitle(study: JourneyStudy, spec: StudyDocument = study.spec, fallback = 'Untitled study'): string {
  const name = typeof spec.metadata.name === 'string' ? spec.metadata.name : '';
  return study.presentation && name === study.presentation.originalName ? study.presentation.title : name || fallback;
}
export function studyDisplayDescription(study: JourneyStudy, spec: StudyDocument = study.spec): string {
  const question = typeof spec.protocol.question === 'string' ? spec.protocol.question : '';
  return study.presentation && question === study.presentation.originalQuestion ? study.presentation.description : question;
}
export interface VerifiedExample {
  id: string; title: string; description: string; archiveId: string;
  specUrl: string; indexUrl: string; previewUrl: string;
}
export interface MetricDescriptor {
  id: string; label: string; unit: string; boundary: string;
}
export interface DownloadDescriptor {
  id: string; label: string; url: string; filename: string; bytes?: number; sha256?: string;
}
export interface EvaluationSummary {
  caseId: string; evaluationId: string | null; attemptId: string | null;
  building: string; scenario: string; sample: string; weather: string; engine: string;
  executionStatus: string; engineAcceptance: string; lcaStatus: string;
  outputCoverage: JsonRecord; metrics: Record<string, number | null>;
  parameters: JsonRecord; detailUrl: string;
}
export interface ResultIndex {
  format: string; exampleId: string; archiveId: string; studyId: string; planId: string;
  title: string; provenance: JsonRecord; assumptions: string[];
  coverage: { planned: number; completed: number; failed: number; notRun: number; outputs: { name: string; available: number; required: number }[] };
  columns: MetricDescriptor[]; evaluations: EvaluationSummary[]; downloads: DownloadDescriptor[];
}
export interface JourneyClient {
  capabilities(): Promise<JourneyCapabilities>;
  examples(): Promise<VerifiedExample[]>;
  list(projectId: string): Promise<JourneyStudy[]>;
  get(projectId: string, studyId: string): Promise<JourneyStudy>;
  create(projectId: string, recipeId: RecipeId): Promise<JourneyStudy>;
  save(projectId: string, studyId: string, spec: StudyDocument, editor: JourneyStudy['editor'], expectedRevision: number): Promise<JourneyStudy>;
  remove(projectId: string, studyId: string): Promise<void>;
  duplicate(projectId: string, studyId: string): Promise<JourneyStudy>;
  /** Create a separate worked-example study; the source draft and its recovery are retained. */
  openExample(projectId: string, studyId: string, exampleId: string): Promise<JourneyStudy>;
  preview(projectId: string, studyId: string): Promise<JsonRecord | null>;
  results(projectId: string, studyId: string, runId: string): Promise<ResultIndex>;
  caseDetails(projectId: string, studyId: string, runId: string, caseId: string): Promise<JsonRecord>;
}

/** Generic JSON equality only; this is not a scientific identity algorithm. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  throw new Error('Draft values must be finite JSON.');
}
export async function workflowFingerprint(workflow: JsonRecord): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalJson(workflow)));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}
