// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import data from '../data/epsm-data-catalogue.json';
import { addEdit, createConstructionClient, insertPlace, type SavedConstruction } from '../data/constructions';
import { catalogueItems, type DataCatalogueExport } from '../data/epsmData';
import { StudioError } from '../data/errors';
import { newStudyDocument, type StudyDocument } from '../study/document';
import { CONSTRUCTION_BINDING, chosenConstructions, describeConstruction, removeConstruction, setConstruction } from '../study/constructions';
import { inputProblems, setInput, variantCount } from '../study/inputs';
import { findRecipe } from '../study/recipes';

function compareDocument(): StudyDocument {
  const recipe = findRecipe('compare')!;
  const document = newStudyDocument({ name: recipe.name, template: recipe.template });
  return { ...document, workflow: { ...document.workflow, ...structuredClone(recipe.workflow ?? {}) } };
}

function saved(id: string, name: string): SavedConstruction {
  return {
    id, name, archetype: 'mf_se02', state: 'existing', part: 'EXT_WALL', edits: [{ component: 2, layer: 0, thickness_m: 0.245 }],
    uValue: 0.188, baseUValue: 0.422, dataVersion: '0.9.0rc2', createdAt: '', updatedAt: '',
    constructionSet: { version_id: id, valid_from_year: null, elements: { EXT_WALL: { name } } },
  };
}

describe('constructions students make', () => {
  it('come from constructions EPSM Data uses in a building type, with the type and state to copy from', () => {
    const items = catalogueItems(data as unknown as DataCatalogueExport).filter(item => item.kind === 'construction');
    const wall = items.find(item => item.role === 'EXT_WALL' && item.usedIn?.some(base => base.archetype === 'mf_se02' && base.state === 'existing'));
    expect(wall?.usedIn?.find(base => base.archetype === 'mf_se02')?.label).toMatch(/as built/);
    expect(items.every(item => item.role !== 'WINDOW')).toBe(true);
  });

  it('are compared as whole EPSM Data construction sets on the envelope.construction_set binding', () => {
    const thick = saved('11111111-1111-4111-8111-111111111111', 'Thick wall');
    const hemp = saved('22222222-2222-4222-8222-222222222222', 'Hemp wall');
    const start = compareDocument();
    expect(inputProblems(start)).toEqual(['Add at least one change to compare with the building as it is.']);

    const one = setConstruction(start, thick, true);
    expect(one.workflow.parameters).toEqual([{ binding: CONSTRUCTION_BINDING, kind: 'categorical', choices: [thick.constructionSet] }]);
    expect(variantCount(one)).toBe(2);
    expect(inputProblems(one)).toEqual([]);

    const two = setInput(setConstruction(one, hemp, true), 'geometry.orientation_deg', { mode: 'versions', values: [90, 180] });
    expect(chosenConstructions(two).map(choice => choice.version_id)).toEqual([thick.id, hemp.id]);
    expect(variantCount(two)).toBe(5);
    expect(describeConstruction(chosenConstructions(two)[1], [thick, hemp])).toBe('Hemp wall');
    expect(describeConstruction(chosenConstructions(two)[1], [thick])).toBe('A construction that is not in your Material Database');

    const back = removeConstruction(setConstruction(two, thick, false), hemp.id);
    expect(back.workflow.parameters).toEqual([{ binding: 'geometry.orientation_deg', kind: 'categorical', choices: [90, 180] }]);
    expect(removeConstruction(one, thick.id).workflow.parameters).toBeUndefined();
  });

  it('are checked and saved on the Studio server', async () => {
    const calls: { method: string; url: string; body?: string }[] = [];
    const fetch = (async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({ method, url, body: init.body as string | undefined });
      if (url === '/api/csrf') return new Response(JSON.stringify({ csrfToken: 'tok' }));
      if (url === '/api/constructions/check') return new Response(JSON.stringify({ code: 'INVALID_INPUT', message: 'Conductivity outside realistic range (0.01-400 W/mK).' }), { status: 422 });
      if (method === 'DELETE') return new Response(null, { status: 204 });
      return new Response(JSON.stringify(saved('a', 'Thick wall')), { status: 201 });
    }) as typeof globalThis.fetch;
    const client = createConstructionClient({ fetch });
    const edits = { archetype: 'mf_se02', state: 'existing', part: 'EXT_WALL', edits: [] };
    await expect(client.check(edits)).rejects.toEqual(new StudioError('INVALID_INPUT', 'Conductivity outside realistic range (0.01-400 W/mK).'));
    expect((await client.create('Thick wall', edits)).name).toBe('Thick wall');
    expect(JSON.parse(calls.find(call => call.method === 'POST' && call.url === '/api/constructions')!.body!)).toEqual({ ...edits, name: 'Thick wall' });
    await client.remove('a b');
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/constructions/a%20b' });
  });

  it('are a list of steps: typing into one layer is one step, adding, removing and moving are steps of their own', () => {
    let edits = addEdit([], { component: 2, layer: 0, thickness_m: 0.2 });
    edits = addEdit(edits, { component: 2, layer: 0, thickness_m: 0.245 });
    expect(edits).toEqual([{ component: 2, layer: 0, thickness_m: 0.245 }]);
    edits = addEdit(edits, { op: 'move', component: 2, layer: 0, by: -1 });
    edits = addEdit(edits, { component: 1, layer: 1, material: { id: 'material:x' } });
    edits = addEdit(edits, { op: 'remove', component: 1, layer: 1 });
    expect(edits.map(edit => edit.op ?? 'change')).toEqual(['change', 'move', 'change', 'remove']);
  });

  it('put a new layer in the same component as the layer before it', () => {
    const rows = [{ component: 0, layer: 0 }, { component: 1, layer: 0 }, { component: 1, layer: 1 }];
    expect(insertPlace(rows, 0)).toEqual({ component: 0, layer: 0 });
    expect(insertPlace(rows, 1)).toEqual({ component: 0, layer: 1 });
    expect(insertPlace(rows, 3)).toEqual({ component: 1, layer: 2 });
    expect(insertPlace([], 0)).toEqual({ component: 0, layer: 0 });
  });
});
