// SPDX-License-Identifier: MIT
// Offline export only. The Studio build never reads another repository.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

if (!process.argv[2]) throw new Error('Usage: node scripts/export-boverket-snapshot.mjs /path/to/epsm_data');
const root = resolve(process.argv[2]);
const path = 'src/epsm_data/datasets/layered/boverket.json';
const bytes = readFileSync(resolve(root, path));
const data = JSON.parse(bytes);
const registry = JSON.parse(readFileSync(resolve(root, 'src/epsm_data/datasets/layered/materials.json')));
execFileSync('git', ['-C', root, 'diff', '--exit-code', 'HEAD', '--', path, 'src/epsm_data/datasets/layered/materials.json']);
// Generic-family preview matches only; these are not verified product matches.
const mapping = { 'mat-render': 'plaster', 'mat-mineral-wool': 'mineral_wool', 'mat-concrete': 'concrete', 'mat-timber': 'wooden_stud' };
const resources = Object.fromEntries(Object.entries(mapping).map(([id, key]) => {
  const material = registry.materials[key];
  const resource = data.Resources.find(row => String(row.ResourceId) === material.boverket_id);
  if (!resource) throw new Error(`Missing resource for ${key}`);
  if (resource.SourceVersion !== registry.sources.boverket_02_07.version) throw new Error(`Unreviewed dataset version for ${key}`);
  const values = resource.DataItems.find(row => row.PropertyCode === 'GWP-GHG AR4' && row.PropertyUnitCode === 'kg CO2 eq./kg');
  if (!values) throw new Error(`Unsupported factor basis for ${key}`);
  const factors = Object.fromEntries(values.DataValueItems.map(row => [row.DataModuleCode, row.Value]));
  const factor = code => typeof factors[code] === 'number' && Number.isFinite(factors[code]) ? factors[code] : null;
  return [id, { resourceId: String(resource.ResourceId), name: resource.Name.trim(), dataMaterialId: material.json_id, datasetVersion: resource.SourceVersion,
    indicator: values.PropertyCode, unit: 'kg CO₂e/kg', mapping: 'Illustrative generic-family match',
    referenceDensity: resource.Conversions.find(row => row.Field === 'Volume' && row.Unit === 'kg/m³')?.Value ?? null,
    factors: { typical: { A1A3: factor('A1-A3 Typical'), A4: factor('A4'), 'A5.1': factor('A5.1') }, conservative: { A1A3: factor('A1-A3 Conservative'), A4: factor('A4'), 'A5.1': factor('A5.1') } } }];
}));
const snapshot = {
  publisher: data.Publisher, datasetVersion: registry.sources.boverket_02_07.version, publishedDate: data.PublishedDate,
  sourceUrl: registry.sources.boverket_02_07.url, retrieved: registry.sources.boverket_02_07.retrieved,
  dataRevision: execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  dataPath: path, sha256: createHash('sha256').update(bytes).digest('hex'),
  note: 'Numeric subset from the pinned epsm_data Boverket snapshot. Factors retain Boverket attribution and units. Modern generic manufacturing proxies, not historical emissions. Studio quantities and product-family assignments are illustrative. A5.1 is installation waste, not complete A5. No biogenic timing or full lifecycle total is inferred.',
  resources,
};
writeFileSync(new URL('../src/data/boverket-snapshot.json', import.meta.url), `${JSON.stringify(snapshot, null, 2)}\n`);
