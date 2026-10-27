// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scene } from 'epsm_viewer';
import type { StudyDocument } from '../domain/studyJourney';
import type { NotebookAdapter } from './adapter';
import { OwnerBuildingError, type BuildingAuthoringCatalogue, type BuildingAuthoringRequest, type BuildingAuthoringResult } from './buildingAuthoring';
import { applyBuildingVariantChoices } from './buildingVariants';
import { NotebookBuildingVariants } from './NotebookBuildingVariants';
import { asRecord, emptyNotebookEditor, type NotebookStudy } from './model';

vi.mock('./buildingVariants', () => ({ applyBuildingVariantChoices: vi.fn() }));
const catalogue = JSON.parse(readFileSync(resolve('public/building-authoring/catalogue.json'), 'utf8')) as BuildingAuthoringCatalogue;
const scene: Scene = { schema: 'epsm.scene/1', units: 'm', up_axis: 'Z', objects: [{ id: 'roof', name: 'Roof', kind: 'surface', vertices: [[0, 0, 9], [20, 0, 9], [20, 12, 9], [0, 12, 9]], holes: [], metadata: { surface_type: 'Roof' } }], report: {}, diagnostics: {}, internal_mass: {}, preparation: null };
function study(): NotebookStudy {
  return { id: 'draft', projectId: 'project', accountId: 'student', recipeId: 'effects', presetId: 'standard', revision: 1, createdAt: '', updatedAt: '', spec: JSON.parse(readFileSync(resolve('public/study-authoring/notebook/studies/training-pilot.study.json'), 'utf8')) as StudyDocument, editor: emptyNotebookEditor(), review: null, latestPlan: null, ownerReport: null };
}
function result(request: BuildingAuthoringRequest): BuildingAuthoringResult {
  return { ok: true, format: catalogue.format, request, subject: request.subject!, scene, qualifications: ['Geometry only; no engine readiness check.'], summary: {}, owner: { source: 'test owner response' } };
}
function setup(source = study(), author = vi.fn(async (request: BuildingAuthoringRequest) => result(request))) {
  const props = { study: source, catalogue, scenes: {}, client: { authorBuilding: author } as unknown as NotebookAdapter, onApply: vi.fn(), onBuffer: vi.fn(), onClose: vi.fn() };
  return { ...props, author, ...render(<NotebookBuildingVariants {...props}/>) };
}
const check = () => fireEvent.click(screen.getByRole('button', { name: /^(Recheck|Check) combinations$/ }));
const apply = () => screen.getByRole('button', { name: 'Apply compatible variants' });
beforeEach(() => {
  vi.mocked(applyBuildingVariantChoices).mockImplementation(spec => ({ ...spec, metadata: { ...spec.metadata, name: 'Compiled by helper' } }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('independent footprint and roof variants', () => {
  it('checks the selected cross product with complete owner requests and applies only through the compiler', async () => {
    const source = study(), original = JSON.stringify(source.spec), view = setup(source);
    fireEvent.click(screen.getByRole('checkbox', { name: 'T-shape' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Gable' }));
    check();
    await waitFor(() => expect(apply()).toBeEnabled());
    expect(view.author).toHaveBeenCalledTimes(4);
    const requests = view.author.mock.calls.map(([request]) => request);
    expect(requests.map(request => `${request.shape}/${request.roof.shape}`).sort()).toEqual(['rectangle/flat', 'rectangle/gable', 't-shape/flat', 't-shape/gable']);
    for (const request of requests) {
      expect(request.partRoofs).toBe(true);
      expect(request.id).toBe('rectangle');
      expect(request.subject).toEqual((source.spec.workflow.subjects as unknown[])[0]);
      expect(request.dimensions).toMatchObject({ lengthM: 20, widthM: 12 });
    }
    expect(requests.find(request => request.roof.shape === 'gable')!.roof.pitchDeg).toBe(25);
    expect(screen.getByRole('table', { name: 'Owner geometry compatibility' })).toBeInTheDocument();
    fireEvent.click(apply());
    expect(view.onApply).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ name: 'Compiled by helper' }) }), expect.objectContaining({ geometryVariants: expect.objectContaining({ targetId: 'rectangle', footprints: ['rectangle', 't-shape'], roofs: ['flat', 'gable'], labels: expect.arrayContaining(['Rectangle · Gable', 'T-shape · Flat']) }) }));
    expect(view.onClose).toHaveBeenCalled();
    expect(JSON.stringify(source.spec)).toBe(original);
  });
  it('requires an explicit acceptance of owner-rejected pairs before applying compatible ones', async () => {
    const author = vi.fn(async (request: BuildingAuthoringRequest) => {
      if (request.roof.shape === 'hip') throw new OwnerBuildingError('Owner roof intersects this courtyard.', 422, 'owner_rejected_input');
      return result(request);
    });
    setup(study(), author);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hip' }));
    check();
    const acceptance = await screen.findByRole('checkbox', { name: /Use only the compatible combinations shown/ });
    expect(screen.getByText('Owner roof intersects this courtyard.')).toBeInTheDocument();
    expect(apply()).toBeDisabled();
    fireEvent.click(acceptance);
    expect(apply()).toBeEnabled();
    expect(screen.getByText(/Exclusions change the sampling probabilities/)).toBeInTheDocument();
  });
  it.each([503, 422])('keeps unavailable service responses (%s) separate from incompatibility and blocks apply', async (status) => {
    const author = vi.fn(async (request: BuildingAuthoringRequest) => {
      if (request.roof.shape === 'gable') throw new OwnerBuildingError('Owner environment is unavailable.', status, 'owner_environment_unavailable');
      return result(request);
    });
    setup(study(), author);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Gable' }));
    check();
    await screen.findByRole('alert');
    expect(screen.getByText('Owner environment is unavailable.')).toBeInTheDocument();
    expect(screen.getByText(/have not been classified as incompatible/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Use only the compatible/ })).not.toBeInTheDocument();
    expect(apply()).toBeDisabled();
  });
  it('invalidates checked results after an edit and recovers blank fields outside the scientific document', async () => {
    const source = study(), view = setup(source);
    check();
    await waitFor(() => expect(apply()).toBeEnabled());
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Length (m)' }), { target: { value: '' } });
    expect(apply()).toBeDisabled();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const editor = view.onBuffer.mock.calls.at(-1)![0];
    expect(JSON.parse(editor.buffers['building-variants:setup'].text).common.lengthM).toBe('');
    expect(view.onApply).not.toHaveBeenCalled();
    view.unmount();
    setup({ ...source, editor });
    expect(screen.getByRole('spinbutton', { name: 'Length (m)' })).toHaveValue(null);
    expect(screen.getByRole('button', { name: 'Check combinations' })).toBeDisabled();
    expect(screen.getByText(/Complete length for Rectangle/)).toBeInTheDocument();
  });
  it('shows compiler conflicts without rewriting existing scientific inputs', async () => {
    vi.mocked(applyBuildingVariantChoices).mockImplementation(() => { throw new Error('Multipart variants cannot use existing single-part area inputs.'); });
    const view = setup();
    check();
    expect(await screen.findByRole('alert')).toHaveTextContent('Multipart variants cannot use existing single-part area inputs.');
    expect(apply()).toBeDisabled();
    expect(view.onApply).not.toHaveBeenCalled();
  });
  it('does not silently change an explicit fixed study to a parametric method', async () => {
    const source = study(); source.spec.workflow.sampling = { method: 'explicit', samples: 1 };
    setup(source);
    check();
    await screen.findByRole('button', { name: 'Inspect Rectangle · Flat' });
    expect(apply()).toBeDisabled();
    expect(screen.getByText(/A fixed explicit assessment cannot use/)).toBeInTheDocument();
    expect(asRecord(source.spec.workflow.sampling).method).toBe('explicit');
    expect(applyBuildingVariantChoices).not.toHaveBeenCalled();
  });
});
