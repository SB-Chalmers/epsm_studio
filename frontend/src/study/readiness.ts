// SPDX-License-Identifier: MIT
/**
 * What a study still needs before it can run, step by step, so the notebook
 * can mark each step and list what is missing at Download and Run instead of
 * letting the server refuse the run.
 */
import type { StudyDocument } from './document';
import { studyEngines } from './engines';
import { inputProblems, variantCount } from './inputs';
import { outputProblems } from './outputs';
import { isPackageStudy, renovationProblems } from './renovation';
import { studySubjectIds } from './subjects';
import { studyWeather } from './weather';

/** One thing a step still needs, in plain words. */
export interface StudyNeed { step: string; text: string }

/** What the study still needs, in step order; empty when it is ready to run. */
export function studyNeeds(document: StudyDocument, context: { hasLocation: boolean; packageNames?: Record<string, string> }): StudyNeed[] {
  const needs: StudyNeed[] = [];
  const add = (step: string, texts: string[]) => needs.push(...texts.map(text => ({ step, text })));
  if (!document.metadata.name.trim()) add('question', ['Give the study a name.']);
  if (!studySubjectIds(document).length) add('buildings', ['Pick at least one building.']);
  if (isPackageStudy(document)) add('packages', renovationProblems(document, context.packageNames));
  else add('inputs', inputProblems(document));
  if (!studyWeather(document)) add('weather', [context.hasLocation ? 'Choose a weather year.' : "Set the project's location, then choose a weather year."]);
  if (!studyEngines(document).length) add('engines', ['Pick at least one simulation engine.']);
  if (!isPackageStudy(document)) add('outputs', outputProblems(document).map(problem => `Remove ${problem.label}: ${problem.reason}`));
  return needs;
}

/** Where a study too big for one Studio run goes: the guide to running it on Vera. */
export const VERA_GUIDE_URL = 'https://github.com/SB-Chalmers/epsm_studio/blob/main/docs/vera-guide.md';

/** How many cases a run of the study has: versions (or one per package study) × buildings × weather years × engines. */
export function studyCaseCount(document: StudyDocument): number {
  const weather = Array.isArray(document.workflow.weather) ? Math.max(document.workflow.weather.length, 1) : 1;
  const versions = isPackageStudy(document) ? 1 : Math.max(variantCount(document), 1);
  return versions * Math.max(studySubjectIds(document).length, 1) * weather * Math.max(studyEngines(document).length, 1);
}

/** Why the study is too big for one run on this account, or an empty string. */
export function caseLimitProblem(document: StudyDocument, limit: number | undefined): string {
  const cases = studyCaseCount(document);
  if (!limit || cases <= limit) return '';
  return `This study has ${cases} cases and Studio runs at most ${limit} in one run. Pick fewer buildings, versions or engines, or download the study and run it on Vera.`;
}
