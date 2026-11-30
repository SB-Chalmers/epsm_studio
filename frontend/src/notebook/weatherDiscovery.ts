// SPDX-License-Identifier: MIT
import type { JsonRecord } from '../domain/studyJourney';
import type { NotebookLibrary, NotebookWeather } from './model';

export type WeatherProviderId = 'supplied' | 'onebuilding' | 'smhi';
export interface WeatherCatalogueFile { label: string; url: string; format?: string; weatherKind?: 'tmy'; sourcePeriod?: string | null; }
export interface WeatherCatalogueStation {
  id: string; label: string; country: string; latitude: number; longitude: number;
  elevationM?: number; sourceUrl: string; kind: 'amy-source' | 'tmy';
  periods?: { from: string | number; to: string | number; source?: string }[];
  years?: number[]; files?: WeatherCatalogueFile[]; qualification?: string;
}
export interface WeatherCatalogueProvider {
  id: 'onebuilding' | 'smhi'; label: string; sourceUrl: string;
  coverage: string; status?: string; qualification?: string; stations: WeatherCatalogueStation[];
}
export interface WeatherCatalogue {
  format: 'epsm-weather-catalogue/1'; retrievedAt: string; providers: WeatherCatalogueProvider[];
}
export interface WeatherLocationChoice extends WeatherCatalogueStation { provider: WeatherProviderId; supplied?: NotebookWeather; }
export interface WeatherSelectionDraft {
  format: 'epsm-studio-weather-selection/1';
  supplied?: string[];
  locations: string[];
  files: Record<string, string[]>;
  years: Record<string, number[]>;
  locationSnapshots?: Record<string, { label: string; provider: WeatherProviderId; country: string }>;
  fileSnapshots?: Record<string, { label: string; sourcePeriod?: string | null }>;
  future: { enabled: boolean; family: 'ssp' | 'rcp'; scenarios: string[]; periods: number[]; retainBaseline: boolean };
}
export const WEATHER_BUFFER = 'conditions:weather-discovery';
export const climateScenarios = { ssp: ['ssp126', 'ssp245', 'ssp370', 'ssp585'], rcp: ['rcp26', 'rcp45', 'rcp85'] } as const;
export const climatePeriods = [2050, 2080] as const;
export const locationKey = (station: Pick<WeatherLocationChoice, 'provider' | 'id'>) => station.id.startsWith(`${station.provider}:`) ? station.id : `${station.provider}:${station.id}`;
export const emptyWeatherSelection = (): WeatherSelectionDraft => ({ format: 'epsm-studio-weather-selection/1', locations: [], files: {}, years: {}, future: { enabled: false, family: 'ssp', scenarios: [], periods: [2050], retainBaseline: true } });

/** These locations come from supplied EPW LOCATION headers, never inferred IDs. */
export function suppliedWeatherLocations(library: NotebookLibrary): WeatherLocationChoice[] {
  return library.weather.flatMap(weather => {
    const header = (weather as NotebookWeather & { header?: string }).header?.split(',');
    const latitude = Number(header?.[6]), longitude = Number(header?.[7]);
    if (!header || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    return [{ id: weather.id, label: weather.label, country: header[3], latitude, longitude, provider: 'supplied', sourceUrl: weather.url, kind: 'tmy' as const, supplied: weather, files: [{ label: 'Supplied TMYx', url: weather.url, format: 'EPW', weatherKind: 'tmy' as const, sourcePeriod: null }] }];
  });
}
export function readWeatherSelection(text?: string): WeatherSelectionDraft {
  if (!text) return emptyWeatherSelection();
  try {
    const parsed: unknown = JSON.parse(text);
    if (validWeatherSelection(parsed)) return parsed;
  } catch { /* Keep invalid editor bytes recoverable; the UI offers explicit discard. */ }
  return emptyWeatherSelection();
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
const numbers = (value: unknown): value is number[] => Array.isArray(value) && value.every(item => typeof item === 'number' && Number.isFinite(item) && Number.isInteger(item));
export function validWeatherSelection(value: unknown): value is WeatherSelectionDraft {
  if (!record(value) || value.format !== 'epsm-studio-weather-selection/1' || !strings(value.locations) || !record(value.files) || !Object.values(value.files).every(strings) || !record(value.years) || !Object.values(value.years).every(numbers)) return false;
  const future = value.future;
  if (!record(future) || typeof future.enabled !== 'boolean' || !['ssp', 'rcp'].includes(String(future.family)) || !strings(future.scenarios) || !numbers(future.periods) || typeof future.retainBaseline !== 'boolean') return false;
  if (value.supplied !== undefined && !strings(value.supplied)) return false;
  if (value.locationSnapshots !== undefined && (!record(value.locationSnapshots) || !Object.values(value.locationSnapshots).every(snapshot => record(snapshot) && typeof snapshot.label === 'string' && ['supplied', 'onebuilding', 'smhi'].includes(String(snapshot.provider)) && typeof snapshot.country === 'string'))) return false;
  return value.fileSnapshots === undefined || record(value.fileSnapshots) && Object.values(value.fileSnapshots).every(snapshot => record(snapshot) && typeof snapshot.label === 'string' && (snapshot.sourcePeriod === undefined || snapshot.sourcePeriod === null || typeof snapshot.sourcePeriod === 'string'));
}
export function weatherSelectionBufferValid(text: string) { try { return validWeatherSelection(JSON.parse(text)); } catch { return false; } }
export function hasWeatherSelection(draft: WeatherSelectionDraft) { return draft.supplied !== undefined || draft.locations.length > 0 || draft.future.enabled; }
export function climateScenarioLabel(scenario: string) { return ({ ssp126: 'SSP1-2.6', ssp245: 'SSP2-4.5', ssp370: 'SSP3-7.0', ssp585: 'SSP5-8.5', rcp26: 'RCP2.6', rcp45: 'RCP4.5', rcp85: 'RCP8.5' } as Record<string, string>)[scenario] ?? scenario; }
export function selectionBuffer(draft: WeatherSelectionDraft) {
  return { text: JSON.stringify(draft), source: 'weather-catalogue-selection', label: 'Weather catalogue and future climate selection — unresolved', chapter: 'conditions' as const };
}
/** Reuses the complete, existing owner source request without guessing conversions. */
export function suppliedWeatherEntry(weather: NotebookWeather): JsonRecord {
  return { id: weather.id, metadata: {}, request: structuredClone(weather.request), subjects: null, weather: null };
}
export async function loadWeatherCatalogue(signal?: AbortSignal): Promise<WeatherCatalogue> {
  const response = await fetch('/weather-catalogue/catalogue.json.gz', { signal });
  if (!response.ok) throw new Error('The provider catalogue snapshot is unavailable. Supplied weather remains usable.');
  return decodeWeatherCatalogue(await response.arrayBuffer());
}

/** Vite serves .json.gz with Content-Encoding:gzip, which fetch decodes already.
 * Static hosts may instead return raw gzip. Inspect bytes to avoid decoding an
 * already decoded HTTP body twice, independent of optional response headers. */
export async function decodeWeatherCatalogue(bytes: ArrayBuffer): Promise<WeatherCatalogue> {
  const prefix = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (prefix[0] === 0x1f && prefix[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read the compressed provider catalogue. Supplied weather remains usable.');
    const response = new Response(bytes);
    return normalizeWeatherCatalogue(await new Response(response.body!.pipeThrough(new DecompressionStream('gzip'))).json());
  }
  return normalizeWeatherCatalogue(JSON.parse(new TextDecoder().decode(bytes)));
}

/** Normalizes source metadata for display only, never into scientific requests. */
export function normalizeWeatherCatalogue(value: unknown): WeatherCatalogue {
  const data = value as WeatherCatalogue & { sources?: Record<string, unknown>[]; stations?: Record<string, unknown>[] };
  if (data.format === 'epsm-weather-catalogue/1' && Array.isArray(data.providers)) return data;
  if (String(data.format) !== 'epsm-studio-weather-catalogue/1' || !Array.isArray(data.sources) || !Array.isArray(data.stations)) throw new Error('The provider catalogue has an unsupported format.');
  return { format: 'epsm-weather-catalogue/1', retrievedAt: data.retrievedAt, providers: data.sources.filter(source => ['onebuilding', 'smhi'].includes(String(source.id))).map(source => ({
    id: String(source.id) as 'onebuilding' | 'smhi', label: String(source.label), sourceUrl: String(source.sourceUrl), coverage: String(source.coverage ?? source.scope ?? 'Source metadata snapshot.'), status: source.status ? String(source.status) : undefined, qualification: source.qualification ? String(source.qualification) : undefined,
    stations: data.stations!.filter(station => station.provider === source.id).map(station => ({
      id: String(station.id), label: String(station.name ?? station.label ?? station.id), country: String(station.country ?? (source.id === 'smhi' ? 'SWE' : '')), latitude: Number(station.latitude), longitude: Number(station.longitude), sourceUrl: String(station.sourceUrl), kind: source.id === 'smhi' ? 'amy-source' : 'tmy', years: Array.isArray(station.candidateYears) ? station.candidateYears.map(Number) : [], qualification: station.candidateYearsQualification ? String(station.candidateYearsQualification) : station.qualification ? String(station.qualification) : undefined,
      files: (Array.isArray(station.records) ? station.records as Record<string, unknown>[] : []).filter(record => record.kind === 'tmy' && typeof record.url === 'string').map(record => ({ label: String(record.label ?? record.id), url: String(record.url), format: String(record.format ?? 'ZIP'), weatherKind: 'tmy', sourcePeriod: Array.isArray(record.sourcePeriod) ? record.sourcePeriod.join('–') : record.sourcePeriod ? String(record.sourcePeriod) : null })),
    })),
  })) };
}
