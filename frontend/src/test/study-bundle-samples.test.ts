// SPDX-License-Identifier: MIT
/**
 * One complete study bundle per recipe, built with the same functions as the
 * study journey. CI writes them to STUDIO_BUNDLE_DIR and checks them against
 * the EPSM packages (scripts/check_study_bundles.py).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { draftBuilding } from '../components/spatial';
import { studyBundleFilename, studyBundleText } from '../study/bundle';
import { setEngine } from '../study/engines';
import { findInput, inputMode, setInput, startingValues, studyInputChoices } from '../study/inputs';
import { studyRecipes } from '../study/recipes';
import { isPackageStudy, setStandardPackage, studyRenovation } from '../study/renovation';
import { recipeDocument } from '../study/store';
import { setSubject } from '../study/subjects';
import { setWeather } from '../study/weather';

const gothenburg: [number, number] = [11.966512, 57.698312];

function sampleBundle(recipeId: string) {
  const recipe = studyRecipes.find(item => item.id === recipeId)!;
  const house = { ...draftBuilding('Sample house', [[0, 0], [20, 0], [20, 12], [0, 12]], 'local', 9, 3), id: 'sample-house' };
  let document = setWeather(setSubject(recipeDocument(recipe.id), house, true), 2024, gothenburg);
  document = setEngine(document, 'energyplus', true);
  if (isPackageStudy(document)) document = setStandardPackage(document, 'envelope', true);
  const mode = inputMode(document);
  if (mode) {
    for (const input of studyInputChoices) document = setInput(document, input.binding, startingValues(findInput(input.binding)!, mode));
  }
  return { ...document, metadata: { ...document.metadata, name: `Sample ${recipe.id}` } };
}

describe('sample study bundles', () => {
  it.each(studyRecipes.map(recipe => recipe.id))('builds a complete %s bundle', id => {
    const bundle = JSON.parse(studyBundleText(sampleBundle(id)));
    expect(bundle.workflow.subjects).toHaveLength(1);
    expect(bundle.workflow.weather).toHaveLength(1);
    expect(bundle.workflow.engines).toEqual(['epsm_rc', 'energyplus']);
    if (id === 'packages') expect(studyRenovation(bundle).packages).toEqual([{ kind: 'standard', package_id: 'envelope' }]);
    else if (id !== 'assess') expect(bundle.workflow.parameters).toHaveLength(studyInputChoices.length);
    const directory = process.env.STUDIO_BUNDLE_DIR;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      const study = sampleBundle(id);
      writeFileSync(join(directory, studyBundleFilename(study)), studyBundleText(study));
    }
  });
});
