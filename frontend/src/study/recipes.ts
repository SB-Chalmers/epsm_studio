// SPDX-License-Identifier: MIT
/** The kinds of study a student can start. Each one maps to one epsm_workflows template. */
import type { JsonRecord, WorkflowTemplate } from './document';

export type StudyIntent = 'assess' | 'compare' | 'explore';
export type RecipeId = 'assess' | 'compare' | 'packages' | 'vary' | 'uncertain';

export interface StudyIntentChoice {
  id: StudyIntent;
  title: string;
  description: string;
}

export interface StudyRecipe {
  id: RecipeId;
  intent: StudyIntent;
  title: string;
  description: string;
  /** Starting name and question; the student can change both in the first step. */
  name: string;
  question: string;
  template: WorkflowTemplate;
  /** Extra workflow fields this recipe sets on top of the template. */
  workflow?: JsonRecord;
}

export const studyIntents: StudyIntentChoice[] = [
  { id: 'assess', title: 'Assess', description: 'Find out how a building performs as it is.' },
  { id: 'compare', title: 'Compare', description: 'Compare two or more versions of a building.' },
  { id: 'explore', title: 'Explore', description: 'See how results change when inputs change.' },
];

export const studyRecipes: StudyRecipe[] = [
  {
    id: 'assess', intent: 'assess', title: 'Assess one building',
    description: 'Keep every input fixed and calculate its energy use.',
    name: 'Building assessment', question: 'How much energy does this building use for heating?',
    template: 'lhs', workflow: { sampling: { method: 'explicit' } },
  },
  {
    id: 'compare', intent: 'compare', title: 'Compare versions of a building',
    description: 'Start from a reference building and add the versions you want to compare with it.',
    name: 'Building comparison', question: 'Which version of this building uses the least energy?',
    template: 'comparative',
  },
  {
    id: 'packages', intent: 'compare', title: 'Compare renovation packages',
    description: "Renovate the building with EPSM Data's packages, your own measures, or in stages, and compare energy, climate impact and cost.",
    name: 'Renovation comparison', question: 'Which renovation package saves the most energy and climate impact for its cost?',
    // The renovation section holds the alternatives; WorkflowSpec's comparative
    // check asks for parameters or scenarios, which a renovation workflow refuses.
    template: 'lhs', workflow: { sampling: { method: 'explicit' }, renovation: { packages: [], period_years: 50, discount_rate: 0.03 } },
  },
  {
    id: 'vary', intent: 'explore', title: 'Vary inputs over a range',
    description: 'Pick inputs and a range for each. Studio spreads the samples evenly across the ranges.',
    name: 'Input study', question: 'Which inputs change the heating demand the most?',
    template: 'lhs',
  },
  {
    id: 'uncertain', intent: 'explore', title: 'Test uncertain inputs',
    description: 'Give each uncertain input a likely spread of values and see how much the results vary.',
    name: 'Uncertainty study', question: 'How much does the heating demand vary when these inputs are uncertain?',
    template: 'monte_carlo',
  },
];

export function recipesFor(intent: StudyIntent): StudyRecipe[] {
  return studyRecipes.filter(recipe => recipe.intent === intent);
}

export function findRecipe(id: string): StudyRecipe | undefined {
  return studyRecipes.find(recipe => recipe.id === id);
}

export function isStudyIntent(value: string | null): value is StudyIntent {
  return studyIntents.some(intent => intent.id === value);
}
