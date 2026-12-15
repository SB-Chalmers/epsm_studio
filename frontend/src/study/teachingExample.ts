// SPDX-License-Identifier: MIT
/**
 * The teaching example: a project with one drawn 1980 apartment block in
 * Gothenburg and a "Compare renovation packages" study already set up, so a
 * class can start with one click (or one shared link, /examples/renovation-packages).
 *
 * It is made in the signed-in student's own account from the same pieces the
 * New project page and the study steps use, so it is an ordinary project the
 * student can change. Opening the link again finds the example already made
 * (by its name) instead of making a copy.
 */
import type { Point, Project, StudioClient } from '../domain/types';
import { draftBuilding, syntheticPreviewContext } from '../components/spatial';
import { setEngine } from './engines';
import { addOwnPackage, setStandardPackage } from './renovation';
import type { SavedStudy, StudyStore } from './store';
import { setSubject } from './subjects';
import { setWeather, weatherYears } from './weather';

export const EXAMPLE_PROJECT_NAME = 'Teaching example: renovating a 1980 apartment block';
export const EXAMPLE_STUDY_NAME = 'Which renovation package pays off?';
export const EXAMPLE_PATH = '/examples/renovation-packages';
/** Central Gothenburg, [longitude, latitude]. */
const LOCATION: Point = [11.9665, 57.6983];
/** Göteborg, for Boverket's energy class. */
const MUNICIPALITY = '1480';
/** A 36 m × 12 m slab block, three storeys: about 1,300 m² of heated floor. */
const FOOTPRINT: Point[] = [[-18, -6], [18, -6], [18, 6], [-18, 6]];
export const EXAMPLE_STAGED_NAME = 'Envelope now, heat pump in ten years';

/** The example's study document, for the project's one building. */
export function exampleStudy(study: SavedStudy, project: Project, today = new Date()): SavedStudy {
  const building = project.buildings[0];
  let document = study.document;
  document = { ...document, metadata: { ...document.metadata, name: EXAMPLE_STUDY_NAME }, protocol: { ...document.protocol, question: 'Which of EPSM Data\'s renovation packages gives this 1980 apartment block the largest cut in energy use and climate impact, at what cost, and does renovating in stages change the answer?' } };
  document = setSubject(document, building, true);
  document = setStandardPackage(document, 'envelope', true);
  document = setStandardPackage(document, 'heat_pump', true);
  document = setStandardPackage(document, 'deep', true);
  const start = today.getFullYear() + 1;
  document = addOwnPackage(document, { kind: 'staged', name: EXAMPLE_STAGED_NAME, stages: [
    { year: start, package: { kind: 'standard', package_id: 'envelope' } },
    { year: start + 10, package: { kind: 'standard', package_id: 'heat_pump' } },
  ] });
  document = setWeather(document, weatherYears(today)[0], project.location);
  document = setEngine(document, 'epsm_rc', true);
  return { ...study, document };
}

/**
 * Open the teaching example, making it first if this account doesn't have it.
 * Returns the project and study to open.
 */
export async function openTeachingExample(client: Pick<StudioClient, 'listProjects' | 'createProject'>, studies: StudyStore, today = new Date()): Promise<{ projectId: string; studyId: string }> {
  const existing = (await client.listProjects()).find(project => project.name === EXAMPLE_PROJECT_NAME);
  if (existing) {
    const found = (await studies.list(existing.id)).find(study => study.document.metadata.name === EXAMPLE_STUDY_NAME);
    if (found) return { projectId: existing.id, studyId: found.id };
  }
  const project = existing ?? await createExampleProject(client);
  const study = await studies.save(exampleStudy(await studies.create(project.id, 'packages'), project, today));
  return { projectId: project.id, studyId: study.id };
}

function createExampleProject(client: Pick<StudioClient, 'createProject'>): Promise<Project> {
  const building = draftBuilding('Apartment block, 1980', FOOTPRINT, 'local', 9, 3);
  return client.createProject({
    name: EXAMPLE_PROJECT_NAME,
    description: 'A ready-made example: a three-storey 1980 apartment block in Gothenburg, and a study that compares renovation packages. Run it, then change it.',
    route: 'custom', siteType: 'hypothetical', location: LOCATION, municipalityCode: MUNICIPALITY,
    contextPreset: 'urban_lowrise_dense', buildings: [building], contextBuildings: syntheticPreviewContext(building, 'urban_lowrise_dense'),
  });
}
