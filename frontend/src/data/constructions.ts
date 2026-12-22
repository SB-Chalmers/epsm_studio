// SPDX-License-Identifier: MIT
/**
 * Constructions students make in the Material Database. The Studio server
 * builds and checks them with EPSM Data (backend `constructions` app); the
 * browser demo has no server, so there `constructionClient` is null and the
 * Material Database says that authoring needs the Studio server.
 */
import { createHttp } from './httpClient';

export type EditMaterial = { id: string } | { name: string; conductivity: number; density: number; specific_heat: number };

/**
 * One step the student took, naming a layer by its place in the building part
 * as the layers stood at that step. The server replays the steps in order.
 * Without `op` it changes a layer's thickness or material (the only kind of
 * edit constructions saved before layers could be added hold).
 */
export type LayerEdit =
  | { op?: 'change'; component: number; layer: number; thickness_m?: number; material?: EditMaterial }
  | { op: 'insert'; component: number; layer: number; thickness_m: number; material: EditMaterial }
  | { op: 'remove'; component: number; layer: number }
  | { op: 'move'; component: number; layer: number; by: -1 | 1 };

/** Add a step to the list. A change right after a change to the same layer joins it, so typing doesn't pile up steps. */
export function addEdit(edits: LayerEdit[], edit: LayerEdit): LayerEdit[] {
  const last = edits.at(-1);
  const isChange = (item: LayerEdit) => (item.op ?? 'change') === 'change';
  if (last && isChange(last) && isChange(edit) && last.component === edit.component && last.layer === edit.layer) {
    return [...edits.slice(0, -1), { ...last, ...edit }];
  }
  return [...edits, edit];
}

/** Where a new layer goes so that it sits at `index` in the list of layers: in the same component as the layer before it. */
export function insertPlace(rows: { component: number; layer: number }[], index: number): { component: number; layer: number } {
  if (index <= 0 || rows.length === 0) return { component: 0, layer: 0 };
  const before = rows[Math.min(index, rows.length) - 1];
  return { component: before.component, layer: before.layer + 1 };
}

/** What the student changes: one building part of one building type's constructions. */
export interface ConstructionEdits {
  archetype: string;
  state: string;
  part: string;
  edits: LayerEdit[];
}

/** A layer of the building part, from the outside (or upper side) in, as EPSM Data built it. */
export interface LayerRow {
  component: number;
  layer: number;
  name: string;
  thicknessM: number;
  composite: boolean;
  materials: { id: string; name: string; fraction: number; conductivity: number }[];
}

export interface CheckedConstruction {
  uValue: number;
  baseUValue: number;
  layers: LayerRow[];
}

export interface SavedConstruction extends ConstructionEdits {
  id: string;
  name: string;
  uValue: number;
  baseUValue: number;
  dataVersion: string;
  /** epsm_data `construction_set_to_dict`, with `version_id` set to `id`. */
  constructionSet: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ConstructionClient {
  check(edits: ConstructionEdits): Promise<CheckedConstruction>;
  list(): Promise<SavedConstruction[]>;
  create(name: string, edits: ConstructionEdits): Promise<SavedConstruction>;
  rename(id: string, name: string): Promise<SavedConstruction>;
  remove(id: string): Promise<void>;
}

export function createConstructionClient(options: Parameters<typeof createHttp>[0] = {}): ConstructionClient {
  const call = createHttp(options);
  const one = (id: string) => `/constructions/${encodeURIComponent(id)}`;
  return {
    check: edits => call<CheckedConstruction>('POST', '/constructions/check', edits),
    list: () => call<SavedConstruction[]>('GET', '/constructions'),
    create: (name, edits) => call<SavedConstruction>('POST', '/constructions', { ...edits, name }),
    rename: (id, name) => call<SavedConstruction>('PATCH', one(id), { name }),
    remove: async id => { await call('DELETE', one(id)); },
  };
}

/** Server builds set VITE_STUDIO_API=server (see `serverMode` in client.ts). */
export const constructionClient: ConstructionClient | null = import.meta.env.VITE_STUDIO_API === 'server' ? createConstructionClient() : null;

export const AUTHORING_UNAVAILABLE = 'Making your own constructions needs the Studio server, where EPSM Data checks every value. This browser demo can only show the catalogue.';
