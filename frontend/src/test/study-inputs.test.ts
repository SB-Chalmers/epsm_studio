// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { newStudyDocument, type StudyDocument } from '../study/document';
import { findInput, inputMode, inputProblems, setInput, setSamples, startingValues, studyInputs, studySamples, variantCount } from '../study/inputs';
import { findRecipe } from '../study/recipes';

function recipeDocument(id: string): StudyDocument {
  const recipe = findRecipe(id)!;
  const document = newStudyDocument({ name: recipe.name, template: recipe.template });
  return { ...document, workflow: { ...document.workflow, ...structuredClone(recipe.workflow ?? {}) } };
}

const airLeakage = 'hvac.airflow.envelope_infiltration_l_s_m2';
const orientation = 'geometry.orientation_deg';

describe('study inputs', () => {
  it('knows which studies change inputs', () => {
    expect(inputMode(recipeDocument('assess'))).toBeNull();
    expect(inputMode(recipeDocument('compare'))).toBe('versions');
    expect(inputMode(recipeDocument('vary'))).toBe('ranges');
    expect(inputMode(recipeDocument('uncertain'))).toBe('spread');
  });

  it('writes Compare versions as categorical choices on a registered binding', () => {
    const compare = setInput(recipeDocument('compare'), airLeakage, { mode: 'versions', values: [0.9] });
    expect(compare.workflow.parameters).toEqual([{ binding: airLeakage, kind: 'categorical', choices: [0.9] }]);
    expect(compare.workflow.sampling).toEqual({ method: 'grid' });
    expect(variantCount(compare)).toBe(2);
    expect(inputProblems(compare)).toEqual([]);
    const two = setInput(compare, orientation, { mode: 'versions', values: [0.2, 0.4] });
    expect(variantCount(two)).toBe(3);
    expect([...studyInputs(two).keys()]).toEqual([airLeakage, orientation]);
  });

  it('writes Explore ranges and spreads with a visible sample count', () => {
    const vary = setInput(recipeDocument('vary'), airLeakage, { mode: 'ranges', min: 0.8, max: 2 });
    expect(vary.workflow.parameters).toEqual([{ binding: airLeakage, min: 0.8, max: 2 }]);
    expect(vary.workflow.sampling).toEqual({ samples: 20 });
    expect(variantCount(vary)).toBe(20);

    const uncertain = setInput(recipeDocument('uncertain'), orientation, { mode: 'spread', min: 0.1, max: 1, mean: 0.4, std: 0.1 });
    expect(uncertain.workflow.parameters).toEqual([{ binding: orientation, min: 0.1, max: 1, distribution: { kind: 'normal', mean: 0.4, std: 0.1 } }]);
    expect(uncertain.workflow.sampling).toEqual({ method: 'monte_carlo', samples: 50 });
    expect(studySamples(setSamples(uncertain, 900))).toBe(500);
  });

  it('removes an input and keeps parameters Studio does not show', () => {
    const own = { binding: 'geometry.storey_height_m', min: 2.6, max: 3.2 };
    const start = recipeDocument('vary');
    const document = setInput({ ...start, workflow: { ...start.workflow, parameters: [own] } }, airLeakage, { mode: 'ranges', min: 1, max: 2 });
    expect(document.workflow.parameters).toEqual([{ binding: airLeakage, min: 1, max: 2 }, own]);
    expect(setInput(document, airLeakage, null).workflow.parameters).toEqual([own]);
    const empty = setInput(setInput(recipeDocument('compare'), airLeakage, { mode: 'versions', values: [1] }), airLeakage, null);
    expect(empty.workflow).not.toHaveProperty('parameters');
  });

  it('says what is missing or out of range', () => {
    expect(inputProblems(recipeDocument('compare'))).toEqual(['Add at least one change to compare with the building as it is.']);
    expect(inputProblems(recipeDocument('assess'))).toEqual([]);
    const backwards = setInput(recipeDocument('vary'), airLeakage, { mode: 'ranges', min: 2, max: 1 });
    expect(inputProblems(backwards)).toEqual(['Air leakage: the lowest value must be below the highest.']);
    const outside = setInput(recipeDocument('uncertain'), airLeakage, { mode: 'spread', min: 1, max: 9, mean: 0.5, std: 0 });
    expect(inputProblems(outside)).toHaveLength(3);
    const twice = setInput(recipeDocument('compare'), airLeakage, { mode: 'versions', values: [1, 1] });
    expect(inputProblems(twice)).toEqual(['Air leakage: each value can appear only once.']);
  });

  it('starts each input with values inside its range', () => {
    const input = findInput(orientation)!;
    expect(startingValues(input, 'versions')).toEqual({ mode: 'versions', values: [90] });
    const range = startingValues(input, 'ranges');
    expect(range.mode === 'ranges' && range.min >= input.min && range.max > range.min).toBe(true);
    const spread = startingValues(input, 'spread');
    const document = setInput(recipeDocument('uncertain'), orientation, spread);
    expect(inputProblems(document)).toEqual([]);
  });
});
