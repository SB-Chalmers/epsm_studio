// SPDX-License-Identifier: MIT
/**
 * Operating programmes students make in the Material Database. The Studio
 * server builds and checks them with EPSM Core (backend `programmes` app); the
 * browser demo has no server, so there `programmeClient` is null.
 */
import { createHttp } from './httpClient';

export const PROGRAMME_DAYS = ['weekday', 'saturday', 'sunday'] as const;
export type ProgrammeDay = typeof PROGRAMME_DAYS[number];
/** One schedule's hours for a weekday (Monday to Friday alike), a Saturday and a Sunday. */
export type ProgrammeWeek = Record<ProgrammeDay, number[]>;

/** What the student sets: a building use, its values and its hourly schedules. */
export interface ProgrammeEdits {
  use: string;
  values: Record<string, number>;
  schedules: Record<string, ProgrammeWeek>;
}

/** What a year of the programme adds up to, per m² of floor. */
export interface ProgrammeTotals {
  occupied_hours: number;
  people_kwh_m2: number;
  equipment_kwh_m2: number;
  lighting_kwh_m2: number;
  dhw_kwh_m2: number;
  mean_heating_setpoint: number;
}

export interface ProgrammeStart extends ProgrammeEdits { totals: ProgrammeTotals }
export interface CheckedProgramme { totals: ProgrammeTotals; baseTotals: ProgrammeTotals }

export interface SavedProgramme extends ProgrammeEdits {
  id: string;
  name: string;
  /** EPSM Core's `OperationProfile`, as the workflow `operation` binding takes it. */
  operation: Record<string, unknown>;
  totals: ProgrammeTotals;
  versions: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface ProgrammeClient {
  start(use: string): Promise<ProgrammeStart>;
  check(edits: ProgrammeEdits): Promise<CheckedProgramme>;
  list(): Promise<SavedProgramme[]>;
  create(name: string, edits: ProgrammeEdits): Promise<SavedProgramme>;
  rename(id: string, name: string): Promise<SavedProgramme>;
  remove(id: string): Promise<void>;
}

export function createProgrammeClient(options: Parameters<typeof createHttp>[0] = {}): ProgrammeClient {
  const call = createHttp(options);
  const one = (id: string) => `/programmes/${encodeURIComponent(id)}`;
  return {
    start: use => call<ProgrammeStart>('GET', `/programmes/start?use=${encodeURIComponent(use)}`),
    check: edits => call<CheckedProgramme>('POST', '/programmes/check', edits),
    list: () => call<SavedProgramme[]>('GET', '/programmes'),
    create: (name, edits) => call<SavedProgramme>('POST', '/programmes', { ...edits, name }),
    rename: (id, name) => call<SavedProgramme>('PATCH', one(id), { name }),
    remove: async id => { await call('DELETE', one(id)); },
  };
}

/** Server builds set VITE_STUDIO_API=server (see `serverMode` in client.ts). */
export const programmeClient: ProgrammeClient | null = import.meta.env.VITE_STUDIO_API === 'server' ? createProgrammeClient() : null;

export const PROGRAMME_AUTHORING_UNAVAILABLE = 'Making your own programmes needs the Studio server, where EPSM Core checks every value. This browser demo can only show the operating schedules.';

/** How a schedule's values are drawn and edited: fractions from 0 to 1, setpoints in °C. */
export interface ScheduleScale { min: number; max: number; step: number; format: (value: number) => string }
export const FRACTION_SCALE: ScheduleScale = { min: 0, max: 1, step: 0.05, format: value => `${Math.round(value * 100)} %` };
export const SETPOINT_SCALE: ScheduleScale = { min: 10, max: 30, step: 0.5, format: value => `${value.toFixed(1)} °C` };
export const scaleOf = (schedule: string): ScheduleScale => schedule.endsWith('setpoint') ? SETPOINT_SCALE : FRACTION_SCALE;

/** Snap a value to the scale's step and keep it inside the scale. */
export function snap(value: number, scale: ScheduleScale): number {
  const stepped = Math.round((value - scale.min) / scale.step) * scale.step + scale.min;
  return Number(Math.min(scale.max, Math.max(scale.min, stepped)).toFixed(4));
}

/** Set hours `from`..`to` (either order, inclusive) of one day to `value`. */
export function paintHours(week: ProgrammeWeek, day: ProgrammeDay, from: number, to: number, value: number): ProgrammeWeek {
  const [low, high] = from <= to ? [from, to] : [to, from];
  return { ...week, [day]: week[day].map((current, hour) => hour >= low && hour <= high ? value : current) };
}
