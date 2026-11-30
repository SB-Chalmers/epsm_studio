// SPDX-License-Identifier: MIT
import type { RecipeDescriptor, RecipeId, StudyIntent } from '../domain/studyJourney';
import descriptors from '../../public/study-platform/recipes.json';

/** Display recipes configure pinned owner templates; no scientific algorithm lives here. */
export const studyRecipes = descriptors as RecipeDescriptor[];
export const recipeById = (id: RecipeId): RecipeDescriptor => studyRecipes.find(recipe => recipe.id === id)!;
export const groupedStudyRecipes: { intent: StudyIntent; title: string; recipes: RecipeDescriptor[] }[] = [
  { intent: 'assess', title: 'Assess performance', recipes: studyRecipes.filter(recipe => recipe.intent === 'assess') },
  { intent: 'compare', title: 'Compare options', recipes: studyRecipes.filter(recipe => recipe.intent === 'compare') },
  { intent: 'explore', title: 'Explore variation', recipes: studyRecipes.filter(recipe => recipe.intent === 'explore') },
];
