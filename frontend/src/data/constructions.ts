// SPDX-License-Identifier: MIT
/**
 * Constructions students make in the Material Database. The Studio server
 * builds and checks them with EPSM Data (backend `constructions` app); the
 * browser demo has no server, so there `constructionClient` is null and the
 * Material Database says that authoring needs the Studio server.
 */
import { createHttp } from './httpClient';

/** One change to a layer, named by its place in the building part. */
export interface LayerEdit {
  component: number;
  layer: number;
  thickness_m?: number;
  material?: { id: string } | { name: string; conductivity: number; density: number; specific_heat: number };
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
