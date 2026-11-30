// SPDX-License-Identifier: MIT
/** Friendly discovery labels over owner fields; no sampling or model assembly. */
import type { ChapterId, DomainId, InputMode, NotebookIntent, NotebookRecipeId } from './model';

export interface NotebookRecipe {
  id: NotebookRecipeId;
  intent: NotebookIntent;
  title: string;
  question: string;
  description: string;
  template: 'lhs' | 'monte_carlo' | 'comparative';
  method: 'explicit' | 'grid' | 'lhs' | 'monte_carlo';
  minimumInputs: string[];
  limits: string[];
  outputs: string[];
  prerequisites: string[];
  reviewSummary: string;
  requiredSections: ChapterId[];
}
export interface NotebookPreset {
  id: string;
  recipeId: NotebookRecipeId;
  title: string;
  question: string;
  description: string;
  domains: DomainId[];
  keywords: string[];
  source: 'owner-document' | 'owner-template';
  limitation?: string;
}
export interface NotebookDomain {
  id: DomainId;
  title: string;
  description: string;
  keywords: string[];
  controls: { binding: string; label: string; unit: string; modes: InputMode[]; detail?: string; unsupported?: string }[];
}

export const notebookRecipes: NotebookRecipe[] = [
  { id: 'performance', intent: 'assess', title: 'Assess performance', question: 'How does this building perform under the selected conditions?',
    description: 'Evaluate fixed building inputs and inspect the evidence you requested.', template: 'lhs', method: 'explicit',
    minimumInputs: ['A resolved building', 'Assigned weather', 'Explicit engine settings', 'Requested outputs'],
    limits: ['Fixed inputs do not establish measurement accuracy.'], outputs: ['Hourly space heating', 'Annual delivered heating and fan energy'],
    prerequisites: ['A compatible platform environment is needed for physical validation and execution.'], reviewSummary: 'Fixed building inputs across the selected weather and engines.', requiredSections: ['question', 'buildings', 'conditions', 'outputs', 'review'] },
  { id: 'scenarios', intent: 'compare', title: 'Compare scenarios', question: 'What changes between these explicitly defined alternatives?',
    description: 'Compare complete alternatives, finite choices, weather files or engines.', template: 'comparative', method: 'grid',
    minimumInputs: ['A reference when baseline differences are requested', 'Alternatives or comparison axes', 'Assigned weather and explicit settings'],
    limits: ['A physical change does not automatically create a renovation event.', 'Engine differences do not establish which prediction is correct.'],
    outputs: ['Common compatible recorded outputs'], prerequisites: ['Comparisons require aligned units, calendars and accounting boundaries.'],
    reviewSummary: 'Named alternatives or comparison axes, with an explicit reference where required.', requiredSections: ['question', 'buildings', 'inputs', 'conditions', 'outputs', 'review'] },
  { id: 'effects', intent: 'explore', title: 'Explore input effects', question: 'How do results change across the selected input values?',
    description: 'Explore input ranges and complete package choices with a finite grid or Latin hypercube design.', template: 'lhs', method: 'lhs',
    minimumInputs: ['A building or set of templates', 'Ranges or complete finite choices', 'Sample count and seed for LHS', 'Weather and explicit engine settings'],
    limits: ['LHS describes variation; it does not calculate formal sensitivity indices.', 'Training, splitting and statistical interpretation happen outside Studio.'],
    outputs: ['Realized physical inputs', 'Requested recorded targets'], prerequisites: ['Choices must retain complete owner definitions.'],
    reviewSummary: 'Selected inputs vary; weather and engines expand the evaluation axes.', requiredSections: ['question', 'buildings', 'inputs', 'design', 'conditions', 'outputs', 'review'] },
  { id: 'uncertainty', intent: 'explore', title: 'Explore uncertainty', question: 'How do the declared uncertain inputs affect the range of results?',
    description: 'Declare independent marginal distributions and retain their assumptions.', template: 'monte_carlo', method: 'monte_carlo',
    minimumInputs: ['A fixed reference model', 'Explicit independent distributions and bounds', 'Sample count and seed', 'Weather and explicit engine settings'],
    limits: ['Correlated sampling is unavailable.', 'A finite sample does not establish convergence or confidence intervals.'],
    outputs: ['Realized uncertain inputs', 'Requested absolute outputs'], prerequisites: ['Every uncertain input needs an explicit distribution.'],
    reviewSummary: 'Independent uncertain inputs with declared distributions and scope.', requiredSections: ['question', 'buildings', 'inputs', 'design', 'conditions', 'outputs', 'review'] },
];

export const notebookPresets: NotebookPreset[] = [
  { id: 'standard', recipeId: 'performance', title: 'Fixed assessment', question: notebookRecipes[0].question,
    description: 'Start with a fixed model and choose the evidence to collect.', domains: [], keywords: ['baseline', 'assessment', 'energy'], source: 'owner-template' },
  { id: 'standard', recipeId: 'scenarios', title: 'Your own scenarios', question: notebookRecipes[1].question,
    description: 'Choose complete alternatives and declare their reference.', domains: ['fabric'], keywords: ['alternatives', 'compare'], source: 'owner-template' },
  { id: 'fabric', recipeId: 'scenarios', title: 'Compare constructions', question: 'What changes between these complete construction choices?',
    description: 'Keep each construction definition together, including its material graph.', domains: ['fabric'], keywords: ['wall', 'roof', 'insulation', 'construction'], source: 'owner-template' },
  { id: 'windows', recipeId: 'scenarios', title: 'Compare window packages', question: 'How do these complete window definitions change the recorded outputs?',
    description: 'Use complete construction packages; independent glazing controls require further owner integration.', domains: ['fabric', 'windows'], keywords: ['glazing', 'window', 'shgc'], source: 'owner-template',
    limitation: 'Independent glazing edits for existing and regenerated physical windows are unavailable in this prototype.' },
  { id: 'biobased', recipeId: 'scenarios', title: 'Compare insulation materials', question: 'What changes when the selected insulation is replaced by a woodfibre alternative at the same thickness?',
    description: 'Compare two complete physical constructions at 150 mm insulation depth.', domains: ['fabric'], keywords: ['bio', 'biobased', 'woodfibre', 'woodfiber', 'material', 'insulation'], source: 'owner-document',
    limitation: 'This is a construction assumption comparison, with no installed renovation event or embodied-impact claim.' },
  { id: 'weather', recipeId: 'scenarios', title: 'Compare weather', question: 'How does the same building respond to these supplied weather files?',
    description: 'Keep physical inputs fixed and compare assigned weather.', domains: [], keywords: ['climate', 'weather', 'tmy', 'location'], source: 'owner-template' },
  { id: 'engines', recipeId: 'scenarios', title: 'Compare engines', question: 'How differently do RC and EnergyPlus evaluate the same physical inputs?',
    description: 'Pair engines on common inputs, calendar and output boundaries.', domains: [], keywords: ['energyplus', 'rc', 'engine', 'paired'], source: 'owner-template' },
  { id: 'occupancy', recipeId: 'scenarios', title: 'Compare occupancy profiles', question: 'How do these declared occupancy profiles change heating?',
    description: 'Keep complete schedule choices and their source labels.', domains: ['occupancy'], keywords: ['people', 'schedule', 'occupancy'], source: 'owner-template' },
  { id: 'standard', recipeId: 'effects', title: 'Your own input effects', question: notebookRecipes[2].question,
    description: 'Add only the physical inputs you want to investigate.', domains: [], keywords: ['lhs', 'range', 'effect', 'variation'], source: 'owner-template' },
  { id: 'training-data', recipeId: 'effects', title: 'Heating training dataset', question: 'How do shape, size, fabric, ventilation, operation and climate affect hourly space heating?',
    description: 'Three templates, coupled packages and per-building LHS variation. Start with two samples per shape.', domains: ['geometry', 'fabric', 'airflow', 'occupancy', 'context'],
    keywords: ['training', 'ml', 'dataset', 'lhs', 'pilot', 'machine learning'], source: 'owner-document',
    limitation: 'No training study has executed results. Model training and data splits happen outside Studio.' },
  { id: 'standard', recipeId: 'uncertainty', title: 'Independent input uncertainty', question: notebookRecipes[3].question,
    description: 'Choose explicit marginal distributions; correlation is unavailable.', domains: [], keywords: ['monte carlo', 'uncertainty', 'distribution'], source: 'owner-template' },
  { id: 'occupancy', recipeId: 'uncertainty', title: 'Occupancy uncertainty', question: 'How does the declared uncertainty in occupant density affect heating?',
    description: 'Start with an explicit uniform density range and inspect its assumptions.', domains: ['occupancy'], keywords: ['uncertainty', 'people', 'density', 'occupancy'], source: 'owner-template' },
  { id: 'infiltration', recipeId: 'uncertainty', title: 'Infiltration uncertainty', question: 'How does uncertain additional infiltration affect heating?',
    description: 'Declare an independent additional-ACH range; this is not an n50 measurement.', domains: ['airflow'], keywords: ['uncertainty', 'air', 'leakage', 'infiltration'], source: 'owner-template' },
  { id: 'material', recipeId: 'uncertainty', title: 'Material uncertainty', question: 'How do explicitly selected material assumptions affect heating?',
    description: 'Choose a source-backed construction first. Missing catalogue definitions remain unresolved.', domains: ['fabric'], keywords: ['uncertainty', 'material', 'catalogue', 'construction'], source: 'owner-template',
    limitation: 'No material properties are fabricated when a catalogue definition is unavailable.' },
];

export const notebookDomains: NotebookDomain[] = [
  { id: 'geometry', title: 'Shape and size', description: 'Footprint, height, orientation and window fraction.', keywords: ['geometry', 'area', 'size', 'floor', 'shape', 'storeys', 'wwr'], controls: [
    { binding: 'geometry.footprint_area_m2', label: 'Footprint area', unit: 'm2', modes: ['fixed', 'choices', 'range'], detail: 'Scales one explicit part while preserving its shape and holes.' },
    { binding: 'geometry.storeys', label: 'Storeys', unit: '1', modes: ['fixed', 'choices', 'range'] },
    { binding: 'geometry.floor_height_m', label: 'Floor-to-floor height', unit: 'm', modes: ['fixed', 'choices', 'range'] },
    { binding: 'geometry.orientation_deg', label: 'Orientation', unit: 'deg', modes: ['fixed', 'choices', 'range'] },
    { binding: 'facade.wwr', label: 'Window-to-wall ratio', unit: '1', modes: ['fixed', 'choices', 'range'], detail: 'The training preset applies one ratio uniformly to all facades.' },
  ] },
  { id: 'fabric', title: 'Walls, roof and floors', description: 'Complete sourced constructions and their physical layers.', keywords: ['fabric', 'construction', 'insulation', 'wall', 'roof', 'floor', 'woodfibre', 'biobased', 'u-value'], controls: [
    { binding: 'envelope.construction_set', label: 'Construction package', unit: 'native', modes: ['fixed', 'choices'], detail: 'Complete material definitions stay coupled.' },
    { binding: 'envelope.element_u_value', label: 'Opaque insulation U-value target', unit: 'W/(m2 K)', modes: [], unsupported: 'A detailed control needs explicit physical element, component and layer selections; semantic selections after changed geometry are not available here.' },
  ] },
  { id: 'windows', title: 'Windows', description: 'Inspect windows in the selected complete construction.', keywords: ['window', 'glazing', 'shgc', 'solar'], controls: [
    { binding: 'facade.glazing', label: 'Independent glazing properties', unit: 'native', modes: [], unsupported: 'Owner integration must update both existing and regenerated physical windows. Use complete construction choices.' },
  ] },
  { id: 'airflow', title: 'Ventilation and leakage', description: 'Complete S, F, FT and FTX thermal airflow definitions.', keywords: ['ventilation', 'leakage', 'infiltration', 'airflow', 'recovery', 'ftx'], controls: [
    { binding: 'hvac.airflow', label: 'Ventilation package', unit: 'native', modes: ['fixed', 'choices'], detail: 'Topology, natural/mechanical flow, leakage and recovery stay together.' },
    { binding: 'hvac.airflow.envelope_infiltration_ach', label: 'Additional infiltration', unit: '1/h', modes: ['fixed', 'choices', 'range'], detail: 'Additional ACH on conditioned-zone volume; not n50.' },
  ] },
  { id: 'occupancy', title: 'Occupancy and operation', description: 'Named schedules, setpoints and internal gains.', keywords: ['occupancy', 'schedule', 'people', 'operation', 'setpoint', 'heating', 'equipment', 'lighting'], controls: [
    { binding: 'operation.occupancy_fraction', label: 'Occupancy schedule', unit: '1', modes: ['fixed', 'choices'] },
    { binding: 'operation.heating_setpoint', label: 'Heating setpoint', unit: 'degC', modes: ['fixed', 'choices', 'range'] },
    { binding: 'operation.occupant_density_per_m2', label: 'Occupant density', unit: '1/m2', modes: ['fixed', 'choices', 'range'] },
    { binding: 'operation.equipment_gain_w_m2', label: 'Equipment gains', unit: 'W/m2', modes: ['fixed', 'choices', 'range'] },
    { binding: 'operation.lighting_gain_w_m2', label: 'Lighting gains', unit: 'W/m2', modes: ['fixed', 'choices', 'range'] },
    { binding: 'thermal_bridge_uplift_fraction', label: 'Thermal bridge uplift', unit: '1', modes: ['fixed', 'choices', 'range'] },
  ] },
  { id: 'context', title: 'Surroundings', description: 'Declared synthetic context generated after physical geometry changes.', keywords: ['context', 'surroundings', 'neighbour', 'neighbor', 'shading', 'urban'], controls: [
    { binding: 'context.synthetic', label: 'Generated surroundings', unit: 'native', modes: ['fixed', 'choices'], detail: 'Select complete generation requests; context is sampled within a design.' },
  ] },
];

export const notebookChapters: { id: ChapterId; title: string; description: string }[] = [
  { id: 'question', title: 'Question & protocol', description: 'State what you want to learn and record your assumptions.' },
  { id: 'buildings', title: 'Buildings & reference', description: 'Select complete physical inputs and their groups.' },
  { id: 'inputs', title: 'Inputs & changes', description: 'Find physical inputs, select complete choices or declare variation.' },
  { id: 'design', title: 'Experiment design', description: 'Choose how selected inputs form your design.' },
  { id: 'conditions', title: 'Conditions', description: 'Assign weather and explicit engine settings.' },
  { id: 'outputs', title: 'Outputs & assessment', description: 'Request the recorded outputs you will need.' },
  { id: 'review', title: 'Review', description: 'Read the protocol, requirements and available owner evidence together.' },
  { id: 'execution', title: 'Execution & export', description: 'Inspect illustrated delivery destinations after reviewing the setup.' },
];

export const notebookInputs = notebookDomains.flatMap(domain => domain.controls.map(control => ({
  ...control,
  domain: domain.id,
  synonyms: [...domain.keywords],
  kind: (control.binding === 'geometry.storeys' ? 'integer' : ['envelope.construction_set', 'hvac.airflow', 'operation.occupancy_fraction', 'context.synthetic', 'facade.glazing'].includes(control.binding) ? 'categorical' : 'continuous') as 'integer' | 'categorical' | 'continuous',
})));
export const inputs = notebookInputs;

export function notebookRecipe(id: NotebookRecipeId): NotebookRecipe {
  const recipe = notebookRecipes.find(item => item.id === id);
  if (!recipe) throw new Error('Choose an available study recipe.');
  return recipe;
}
export function notebookPreset(recipeId: NotebookRecipeId, id = 'standard'): NotebookPreset {
  const preset = notebookPresets.find(item => item.recipeId === recipeId && item.id === id);
  if (!preset) throw new Error('Choose an available starting preset for this recipe.');
  return preset;
}
export function searchNotebookDomains(query: string): NotebookDomain[] {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return notebookDomains.filter(domain => terms.every(term => [domain.title, domain.description, ...domain.keywords, ...domain.controls.flatMap(control => [control.label, control.binding])].join(' ').toLowerCase().includes(term)));
}
