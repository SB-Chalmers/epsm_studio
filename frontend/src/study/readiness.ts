// SPDX-License-Identifier: MIT
/**
 * What a study still needs before it can run, step by step, so the notebook
 * can mark each step and list what is missing at Download and Run instead of
 * letting the server refuse the run.
 */
import type { StudyDocument } from './document';
import { studyEngines } from './engines';
import { inputProblems } from './inputs';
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
