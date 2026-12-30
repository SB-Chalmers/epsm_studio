// SPDX-License-Identifier: MIT
/**
 * Study runs on the Studio server. The browser demo has no server, so there
 * `runClient` is null and the notebook says how to run a study instead.
 */
import { createHttp } from './httpClient';
import { serverMode } from './client';

export type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface Run {
  id: string;
  studyId: string;
  projectId: string;
  status: RunStatus;
  reason: string;
  cancelRequested: boolean;
  attempts: number;
  cases: { total: number; succeeded: number; failed: number };
  versions: Record<string, string>;
  /** "packages" for a package study (rows per package), else "variants". Absent on older runs. */
  kind?: 'packages' | 'variants';
  /** Names of the outputs the run's study records, once each, in its order. */
  outputs: string[];
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface RunCase {
  index: number;
  buildingId: string;
  scenarioId: string;
  /**
   * What the case changes from the building as it is, per input binding: the
   * value, or `{ version_id }` for a construction. Absent on older runs.
   */
  parameters?: Record<string, unknown>;
  engine: string;
  weatherId: string;
  status: 'succeeded' | 'failed' | 'unfinished';
  error: string;
  /**
   * Each output's value for the whole year, by output name: annual outputs and
   * the yearly totals of hourly ones. Empty when the result is not a full year.
   */
  values: Record<string, number>;
  annualDeliveredEnergyKwh: number | null;
  /** What the model still lacks for complete delivered energy, in the packages' words. */
  missing: string[];
  deliveredByCarrierKwh: Record<string, number>;
  complete: boolean | null;
  boundary: string;
  /**
   * Boverket's energy performance number and class from EPSM, or why there is none.
   * Null for cases without a result, and absent on older runs.
   */
  energyClass?: EnergyClass | { unavailable: string } | null;
  hasFiles: boolean;
  /** A package run's rows: the building as it is, then each package's stages. */
  rows?: PackageRow[];
}

/**
 * One row of EPSM's `PortfolioResults`, under EPSM's own column names and
 * units. A null number is one EPSM could not count; it is never 0.
 */
export interface PackageRow {
  building: string;
  package: string;
  package_id: string | null;
  stage: number;
  stage_name: string;
  year: number | null;
  status: 'complete' | 'incomplete' | 'not applicable' | 'not ready' | 'failed';
  measures: string[];
  delivered_kwh: number | null;
  delivered_kwh_m2: number | null;
  energy_saving_kwh: number | null;
  reference_area_m2: number | null;
  carbon_a1_a5_kgco2e: number | null;
  carbon_b4_kgco2e: number | null;
  carbon_b6_kgco2e: number | null;
  carbon_c_kgco2e: number | null;
  carbon_total_kgco2e: number | null;
  carbon_saving_kgco2e: number | null;
  carbon_payback_years: number | null;
  investment: number | null;
  energy_cost_per_year: number | null;
  global_cost: number | null;
  cost_payback_years: number | null;
  currency: string | null;
  /** How fully each part is counted; read by key, the order is not kept. */
  coverage: Record<string, 'covered' | 'incomplete' | 'excluded'>;
  missing: string[];
  not_applicable: string[];
  limits: string[];
}

/** EPSM's `EnergyResult.energy_class`: Etal in kWh/m² Atemp per year and the A to G letter. */
export interface EnergyClass {
  etal_kwh_m2: number;
  letter: string;
  category: string;
  fgeo: number;
  uses: string[];
  not_counted: string[];
}

export interface RunClient {
  list(projectId: string, studyId: string): Promise<Run[]>;
  start(projectId: string, studyId: string): Promise<Run>;
  get(runId: string): Promise<Run>;
  cases(runId: string): Promise<RunCase[]>;
  cancel(runId: string): Promise<Run>;
  retry(runId: string): Promise<Run>;
  /** The results as an Excel workbook: the table, then one sheet per hourly result. */
  workbookUrl(runId: string): string;
}

export const ACTIVE: RunStatus[] = ['queued', 'running'];

export function createRunClient(options: Parameters<typeof createHttp>[0] = {}): RunClient {
  const call = createHttp(options);
  const base = options.base ?? '/api';
  const study = (projectId: string, studyId: string) => `/projects/${encodeURIComponent(projectId)}/studies/${encodeURIComponent(studyId)}/runs`;
  const run = (runId: string) => `/runs/${encodeURIComponent(runId)}`;
  return {
    list: (projectId, studyId) => call<Run[]>('GET', study(projectId, studyId)),
    start: (projectId, studyId) => call<Run>('POST', study(projectId, studyId)),
    get: runId => call<Run>('GET', run(runId)),
    cases: runId => call<RunCase[]>('GET', `${run(runId)}/cases`),
    cancel: runId => call<Run>('POST', `${run(runId)}/cancel`),
    retry: runId => call<Run>('POST', `${run(runId)}/retry`),
    workbookUrl: runId => `${base}${run(runId)}/results.xlsx`,
  };
}

export const runClient: RunClient | null = serverMode ? createRunClient() : null;

/** What a run is doing, in plain words. */
export function describeRun(run: Run): string {
  const { total, succeeded, failed } = run.cases;
  const done = total ? ` ${succeeded + failed} of ${total} cases done.` : '';
  switch (run.status) {
    case 'queued': return 'Waiting for a free worker.';
    case 'running': return run.cancelRequested ? `Stopping after the current case.${done}` : `Running.${done}`;
    // A package run has one case per building and engine, each running every package.
    case 'completed': return run.kind === 'packages' ? 'Finished. Every package ran.' : total === 1 ? 'Finished. The case ran.' : `Finished. All ${total} cases ran.`;
    case 'failed': return run.reason || 'The run stopped.';
    case 'cancelled': return run.reason || 'Cancelled.';
  }
}
