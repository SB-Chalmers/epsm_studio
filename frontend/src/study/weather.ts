// SPDX-License-Identifier: MIT
/**
 * The weather a study uses, written as one epsm_workflows weather case with an
 * SMHI measurement-year request (`amy_batch`) at the project's location.
 * Studio downloads nothing itself: the worker resolves the request with
 * smhi2epw through `WorkflowSpec.resolve_inputs()` when the study runs.
 */
import type { Point } from '../domain/types';
import type { JsonRecord, StudyDocument } from './document';

/** How many past calendar years Studio offers. */
export const WEATHER_YEAR_COUNT = 10;

/** The complete calendar years a study can use, newest first. */
export function weatherYears(today = new Date()): number[] {
  const last = today.getFullYear() - 1;
  return Array.from({ length: WEATHER_YEAR_COUNT }, (_, offset) => last - offset);
}

const round = (value: number) => Math.round(value * 1e5) / 1e5;

/** One weather case: measured SMHI weather for `year` at `location` ([longitude, latitude]). */
export function weatherCase(year: number, location: Point): JsonRecord {
  const [longitude, latitude] = location;
  return {
    id: `smhi-${year}`,
    weather: null,
    subjects: null,
    request: {
      kind: 'amy_batch',
      provider: 'smhi',
      years: [year],
      locations: [{ name: 'site', latitude: round(latitude), longitude: round(longitude), city: 'Study site' }],
    },
    metadata: {},
  };
}

interface StudyWeather {
  year: number;
  location: Point;
}

/** The study's SMHI year and location, or null when it has no weather Studio set. */
export function studyWeather(document: StudyDocument): StudyWeather | null {
  const cases = document.workflow.weather;
  if (!Array.isArray(cases) || cases.length !== 1) return null;
  const request = (cases[0] as JsonRecord)?.request as JsonRecord | undefined;
  const years = request?.years;
  const place = Array.isArray(request?.locations) ? (request.locations[0] as JsonRecord) : undefined;
  if (request?.kind !== 'amy_batch' || !Array.isArray(years) || typeof years[0] !== 'number' || !place) return null;
  if (typeof place.latitude !== 'number' || typeof place.longitude !== 'number') return null;
  return { year: years[0], location: [place.longitude, place.latitude] };
}

/** Use measured weather for `year` at the project's location. */
export function setWeather(document: StudyDocument, year: number, location: Point): StudyDocument {
  return { ...document, workflow: { ...document.workflow, weather: [weatherCase(year, location)] } };
}

/** Keep the study's weather at the project's location after the project moves. */
export function syncWeather(document: StudyDocument, location: Point | undefined): StudyDocument {
  const current = studyWeather(document);
  if (!current || !location) return document;
  const [x, y] = current.location;
  if (round(location[0]) === x && round(location[1]) === y) return document;
  return setWeather(document, current.year, location);
}

/** The location in words, for example "57.70° N, 11.97° E". */
export function describeLocation([longitude, latitude]: Point): string {
  const ns = latitude >= 0 ? 'N' : 'S';
  const ew = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(2)}° ${ns}, ${Math.abs(longitude).toFixed(2)}° ${ew}`;
}
