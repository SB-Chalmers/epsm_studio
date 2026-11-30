// SPDX-License-Identifier: MIT
/**
 * The study bundle is what a student takes away: one JSON file that
 * epsm_studies reads with `StudySpec.from_dict()`. Studio leaves out the `id`;
 * the package computes it from the content.
 */
import { assertFiniteJson, type StudyDocument } from './document';

export const STUDY_BUNDLE_TYPE = 'application/json';

export function studyBundleFilename(study: StudyDocument): string {
  const slug = study.metadata.name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'study'}.study.json`;
}

export function studyBundleText(study: StudyDocument): string {
  if (!study.metadata.name.trim()) throw new Error('Give the study a name before downloading it.');
  assertFiniteJson(study);
  const { format, metadata, protocol, workflow, reporting } = study;
  return `${JSON.stringify({ format, metadata, protocol, workflow, reporting }, null, 2)}\n`;
}

/** Save the bundle through the browser's normal download. */
export function downloadStudyBundle(study: StudyDocument, doc: Document = document): void {
  const blob = new Blob([studyBundleText(study)], { type: STUDY_BUNDLE_TYPE });
  const url = URL.createObjectURL(blob);
  try {
    const link = doc.createElement('a');
    link.href = url;
    link.download = studyBundleFilename(study);
    doc.body.append(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
