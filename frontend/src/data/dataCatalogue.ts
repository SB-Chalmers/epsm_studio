// SPDX-License-Identifier: MIT
import type { CatalogueItem } from '../domain/types';
import { catalogueCarbonPreview, catalogueLayerPreview } from './catalogueCarbon';

export interface DataCatalogueSnapshot {
  schemaVersion: number;
  packageVersion: string;
  dataRevision: string;
  datasetId: string;
  counts: Record<string, number>;
  records: CatalogueItem[];
}

let loading: Promise<CatalogueItem[]> | undefined;
/** Offline release artifact; loading the application never imports a sibling checkout. */
export function loadDataCatalogue(): Promise<CatalogueItem[]> {
  loading ??= import('./catalogue-data.json').then(module => {
    const snapshot = module.default as unknown as DataCatalogueSnapshot;
    if (snapshot.schemaVersion !== 1 || !Array.isArray(snapshot.records)) throw new Error('Unsupported Data catalogue snapshot.');
    const seen = new Set<string>();
    for (const item of snapshot.records) {
      if (seen.has(item.id) || !item.sourceCatalogue?.readOnly || item.sourceCatalogue.revision !== snapshot.dataRevision) throw new Error('Invalid Data catalogue identity or release.');
      seen.add(item.id);
    }
    return snapshot.records.map(item => ({ ...item, layers: catalogueLayerPreview(item, snapshot.records), carbonPreview: catalogueCarbonPreview(item, snapshot.records) }));
  }).catch(error => { loading = undefined; throw error; });
  return loading.then(records => structuredClone(records));
}
