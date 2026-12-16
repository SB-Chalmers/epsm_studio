// SPDX-License-Identifier: MIT
/** Portable Data definitions. These do not instantiate a Core building or infer defaults. */
export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export interface JsonObject { [key: string]: JsonValue; }
export type OperatingProfileDefinition = JsonObject & { profile_id: string; values: JsonObject; source_references?: string[]; notes?: string[] };
export type HVACTemplateDefinition = JsonObject & { template_id: string; values: JsonObject; source_references?: string[]; notes?: string[] };
export type InfiltrationReferenceBasis = 'conditioned_volume' | 'tabula_reference_volume' | 'Atemp' | 'conditioned_floor_area';
export type EnvelopePerformanceDefinition = JsonObject & {
  infiltration_ach?: number | null;
  infiltration_l_s_m2?: number | null;
  infiltration_reference_basis?: InfiltrationReferenceBasis | null;
  thermal_bridge_uplift_fraction?: number | null;
  source_references?: string[];
  notes?: string[];
};
export type ArchetypeBuildingSpecs = JsonObject & {
  operating_profile?: OperatingProfileDefinition;
  hvac_template?: HVACTemplateDefinition;
  envelope_performance?: EnvelopePerformanceDefinition;
};
export interface ArchetypeSpecIssue { field: string; message: string; }
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const own = (value: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const basisValues: InfiltrationReferenceBasis[] = ['conditioned_volume', 'tabula_reference_volume', 'Atemp', 'conditioned_floor_area'];
interface ScheduleView { daily: number[]; weekly?: number[][]; annual?: number[]; year?: number; periods: { start: string; end: string; values: number[] }[]; all: number[]; years: Set<number>; }

/** Validate supplied known inputs without adding missing values, changing metadata or claiming readiness. */
export function validateArchetypeSpecs(specs: unknown): ArchetypeSpecIssue[] {
  const issues: ArchetypeSpecIssue[] = [];
  const issue = (field: string, message: string) => issues.push({ field, message });
  if (specs === undefined) return issues;
  function portable(value: unknown, path: string, ancestors = new Set<object>()) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
    if (typeof value === 'number') { if (!Number.isFinite(value)) issue(path, 'Use a finite JSON number.'); return; }
    if (typeof value !== 'object' || value === undefined) { issue(path, 'Use portable JSON values; undefined, functions and other runtime objects are not supported.'); return; }
    if (ancestors.has(value)) { issue(path, 'Cyclic values cannot be saved as portable JSON.'); return; }
    if (!Array.isArray(value) && !object(value)) { issue(path, 'Use a plain JSON object or array.'); return; }
    if (Object.getOwnPropertySymbols(value).length) issue(path, 'Symbol metadata is not portable JSON.');
    const next = new Set(ancestors).add(value);
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (descriptor?.get || descriptor?.set) issue(`${path}.${index}`, 'Accessor properties are not portable JSON.');
        else portable(descriptor?.value, `${path}.${index}`, next);
      }
    } else for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
      if (descriptor.get || descriptor.set) issue(`${path}.${key}`, 'Accessor properties are not portable JSON.');
      else portable(descriptor.value, `${path}.${key}`, next);
    }
  }
  portable(specs, 'buildingSpecs');
  if (!object(specs)) return [...issues, { field: 'buildingSpecs', message: 'Building specifications must be an object.' }];
  if (issues.length) return issues;
  function numeric(record: Record<string, unknown>, key: string, path: string, min = 0, exclusiveMin = false, max = Infinity, exclusiveMax = false) {
    if (!own(record, key)) return;
    const value = record[key];
    if (!finite(value) || (exclusiveMin ? value <= min : value < min) || (exclusiveMax ? value >= max : value > max)) issue(`${path}.${key}`, `Use a finite number ${exclusiveMin ? 'greater than' : 'at least'} ${min}${max !== Infinity ? ` and ${exclusiveMax ? 'less than' : 'at most'} ${max}` : ''}.`);
  }
  function metadata(record: Record<string, unknown>, path: string) {
    for (const key of ['source_references', 'notes']) if (own(record, key) && (!Array.isArray(record[key]) || !(record[key] as unknown[]).every(value => typeof value === 'string' && value.trim()))) issue(`${path}.${key}`, 'Use an array of nonempty text entries.');
  }
  function identity(record: Record<string, unknown>, key: string, path: string) {
    if (typeof record[key] !== 'string' || !(record[key] as string).trim()) issue(`${path}.${key}`, 'Supply a nonempty definition identity.');
  }
  function enumValue(record: Record<string, unknown>, key: string, values: readonly string[], path: string) {
    if (own(record, key) && (typeof record[key] !== 'string' || !values.includes(record[key] as string))) issue(`${path}.${key}`, `Choose ${values.join(', ')}.`);
  }
  function dateValue(value: unknown): string | null {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
  }
  function schedule(raw: unknown, path: string, bounds?: 'fraction' | 'positive'): ScheduleView | null {
    const startIssues = issues.length;
    if (!object(raw)) { issue(path, 'Use a Core schedule object with 24 daily values.'); return null; }
    const checkValues = (values: unknown, count: number, field: string): number[] | undefined => {
      if (!Array.isArray(values) || values.length !== count || !values.every(finite)) { issue(field, `Supply exactly ${count} finite numeric values.`); return undefined; }
      if (bounds === 'fraction' && values.some(value => value < 0 || value > 1)) issue(field, 'Fraction schedule values must lie between 0 and 1.');
      if (bounds === 'positive' && values.some(value => value <= 0)) issue(field, 'Schedule values must be strictly positive.');
      return values;
    };
    if (raw.source !== undefined && raw.source !== null && typeof raw.source !== 'string') issue(`${path}.source`, 'Use schedule source text or null.');
    const daily = checkValues(raw.values, 24, `${path}.values`);
    let weekly: number[][] | undefined;
    if (raw.weekday_values !== undefined && raw.weekday_values !== null) {
      if (!Array.isArray(raw.weekday_values) || raw.weekday_values.length !== 7) issue(`${path}.weekday_values`, 'Supply seven 24-hour profiles, Monday first.');
      else weekly = raw.weekday_values.map((day, index) => checkValues(day, 24, `${path}.weekday_values.${index}`) ?? []);
    }
    let year: number | undefined;
    if (raw.calendar_year !== undefined && raw.calendar_year !== null) {
      if (!Number.isInteger(raw.calendar_year) || (raw.calendar_year as number) < 1900 || (raw.calendar_year as number) > 2200) issue(`${path}.calendar_year`, 'Use a whole calendar year from 1900 to 2200.');
      else year = raw.calendar_year as number;
    }
    const periods: ScheduleView['periods'] = [];
    if (raw.periods !== undefined) {
      if (!Array.isArray(raw.periods)) issue(`${path}.periods`, 'Use an array of dated schedule periods.');
      else raw.periods.forEach((period, index) => {
        const field = `${path}.periods.${index}`;
        if (!object(period)) { issue(field, 'Each period must be a dated schedule object.'); return; }
        const start = dateValue(period.start_date), end = dateValue(period.end_date);
        if (!start || !end || start > end || start.slice(0, 4) !== end.slice(0, 4)) issue(field, 'Use valid ordered dates within one calendar year.');
        if (typeof period.source !== 'string' || !period.source.trim()) issue(`${field}.source`, 'Document the source of the dated period.');
        const values = checkValues(period.values, 24, `${field}.values`);
        if (start && end && values) periods.push({ start, end, values });
      });
    }
    const ordered = [...periods].sort((a, b) => a.start.localeCompare(b.start));
    if (ordered.some((period, index) => index > 0 && ordered[index - 1].end >= period.start)) issue(`${path}.periods`, 'Dated schedule periods must not overlap.');
    const years = new Set(periods.map(period => Number(period.start.slice(0, 4))));
    if (years.size > 1) issue(`${path}.periods`, 'Schedule periods must refer to the same calendar year.');
    let annual: number[] | undefined;
    if (raw.annual_values !== undefined && raw.annual_values !== null) {
      if (year === undefined) issue(`${path}.calendar_year`, 'An annual vector requires an explicit calendar year.');
      const count = year !== undefined && (year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0)) ? 8784 : 8760;
      annual = checkValues(raw.annual_values, count, `${path}.annual_values`);
      if (weekly || periods.length) issue(path, 'An annual vector cannot also use weekday or dated rules.');
    } else if (year !== undefined) issue(`${path}.calendar_year`, 'calendar_year is reserved for an explicit annual vector.');
    if (year !== undefined) years.add(year);
    if (issues.length !== startIssues || !daily) return null;
    return { daily, weekly, periods, annual, year, years, all: annual ?? [...daily, ...(weekly?.flat() ?? []), ...periods.flatMap(period => period.values)] };
  }
  function expanded(scheduleView: ScheduleView, year?: number): number[] {
    if (scheduleView.annual) return scheduleView.annual;
    if (year === undefined) return scheduleView.weekly?.flat() ?? Array.from({ length: 7 }, () => scheduleView.daily).flat();
    const values: number[] = [];
    for (let day = new Date(Date.UTC(year, 0, 1)); day.getUTCFullYear() === year; day = new Date(day.getTime() + 86400000)) {
      const iso = day.toISOString().slice(0, 10), weekday = (day.getUTCDay() + 6) % 7;
      const period = scheduleView.periods.find(candidate => candidate.start <= iso && candidate.end >= iso);
      values.push(...(period?.values ?? scheduleView.weekly?.[weekday] ?? scheduleView.daily));
    }
    return values;
  }
  function use(values: Record<string, unknown>, path: string) {
    for (const key of ['occupant_density_per_m2', 'equipment_gain_w_m2', 'lighting_gain_w_m2', 'dhw_kwh_m2_year']) numeric(values, key, path);
    numeric(values, 'occupant_activity_w', path, 0, true);
    numeric(values, 'equipment_heat_fraction', path, 0, false, 1);
    enumValue(values, 'occupancy_category', ['unspecified', 'residential', 'non_residential'], path);
    if (own(values, 'cooling_enabled') && typeof values.cooling_enabled !== 'boolean') issue(`${path}.cooling_enabled`, 'Use a boolean; cooling is not inferred.');
    const schedules: Record<string, ScheduleView> = {};
    for (const key of ['occupancy_fraction', 'equipment_fraction', 'lighting_fraction', 'dhw_fraction', 'heating_setpoint', 'cooling_setpoint', 'occupant_activity_schedule', 'equipment_heat_fraction_schedule']) {
      if (!own(values, key) || (['occupant_activity_schedule', 'equipment_heat_fraction_schedule'].includes(key) && values[key] === null)) continue;
      const parsed = schedule(values[key], `${path}.${key}`, key === 'occupant_activity_schedule' ? 'positive' : ['heating_setpoint', 'cooling_setpoint'].includes(key) ? undefined : 'fraction');
      if (parsed) schedules[key] = parsed;
    }
    if (finite(values.dhw_kwh_m2_year) && values.dhw_kwh_m2_year > 0 && schedules.dhw_fraction && !schedules.dhw_fraction.all.some(value => value > 0)) issue(`${path}.dhw_fraction`, 'Positive DHW demand requires an active schedule.');
    const heating = schedules.heating_setpoint, cooling = schedules.cooling_setpoint;
    if (heating && cooling) {
      const years = new Set([...heating.years, ...cooling.years]);
      if (years.size > 1) issue(`${path}.cooling_setpoint`, 'Heating and cooling calendars must refer to the same year.');
      else { const year = [...years][0]; const heat = expanded(heating, year), cool = expanded(cooling, year); if (heat.some((value, index) => value >= cool[index])) issue(`${path}.cooling_setpoint`, 'Heating must remain strictly below cooling at every hour.'); }
    }
    if (values.gain_partitions !== undefined && values.gain_partitions !== null) {
      if (!object(values.gain_partitions)) issue(`${path}.gain_partitions`, 'Use an explicit gain-partition mapping.');
      else {
        const partitions = values.gain_partitions, partitionPath = `${path}.gain_partitions`;
        enumValue(partitions, 'policy', ['epsm_legacy_v1', 'explicit'], partitionPath);
        const keys = ['people_fraction_radiant', 'people_sensible_heat_fraction', 'equipment_fraction_radiant', 'equipment_fraction_latent', 'lighting_fraction_radiant', 'lighting_fraction_visible', 'lighting_return_air_fraction'];
        for (const key of keys) if (partitions[key] !== undefined && partitions[key] !== null) numeric(partitions, key, partitionPath, 0, false, 1);
        if (partitions.policy === 'epsm_legacy_v1' && keys.some(key => partitions[key] !== undefined && partitions[key] !== null)) issue(partitionPath, 'Custom fractions require the explicit gain-partition policy.');
        const equipment = [partitions.equipment_fraction_radiant, partitions.equipment_fraction_latent];
        if (equipment.every(finite) && (equipment as number[]).reduce((a, b) => a + b, 0) > (finite(values.equipment_heat_fraction) ? values.equipment_heat_fraction : 1) + 1e-12) issue(partitionPath, 'Equipment radiant and latent fractions exceed available heat.');
        const lighting = [partitions.lighting_fraction_radiant, partitions.lighting_fraction_visible, partitions.lighting_return_air_fraction];
        if (lighting.every(finite) && (lighting as number[]).reduce((a, b) => a + b, 0) > 1 + 1e-12) issue(partitionPath, 'Lighting heat fractions must sum to at most 1.');
      }
    }
    return schedules;
  }
  function airflow(values: Record<string, unknown>, path: string) {
    for (const key of ['envelope_infiltration_ach', 'natural_exchange_ach', 'mechanical_vent_l_s_m2']) numeric(values, key, path);
    if (values.envelope_infiltration_l_s_m2 !== undefined && values.envelope_infiltration_l_s_m2 !== null) numeric(values, 'envelope_infiltration_l_s_m2', path);
    for (const key of ['sensible_recovery_effectiveness', 'latent_recovery_effectiveness']) numeric(values, key, path, 0, false, 1);
    for (const key of ['maximum_heating_supply_temperature_c', 'minimum_cooling_supply_temperature_c']) numeric(values, key, path, -Infinity);
    enumValue(values, 'topology', ['S', 'F', 'FT', 'FTX'], path);
    for (const key of ['infiltration_fraction', 'natural_exchange_fraction', 'mechanical_vent_fraction', 'heating_availability', 'cooling_availability']) if (own(values, key)) schedule(values[key], `${path}.${key}`, 'fraction');
    if (values.envelope_infiltration_l_s_m2 !== undefined && values.envelope_infiltration_l_s_m2 !== null && finite(values.envelope_infiltration_ach) && values.envelope_infiltration_ach !== 0) issue(`${path}.envelope_infiltration_ach`, 'Area-based infiltration requires an explicit zero ACH input.');
    if (values.topology === 'S' && finite(values.mechanical_vent_l_s_m2) && values.mechanical_vent_l_s_m2 > 0) issue(`${path}.mechanical_vent_l_s_m2`, 'Natural S ventilation cannot have mechanical outdoor air.');
    if (values.topology !== undefined && values.topology !== 'S' && finite(values.natural_exchange_ach) && values.natural_exchange_ach > 0) issue(`${path}.natural_exchange_ach`, 'Natural self-draught exchange is specific to S ventilation.');
    if (values.topology !== undefined && values.topology !== 'FTX' && ['sensible_recovery_effectiveness', 'latent_recovery_effectiveness'].some(key => finite(values[key]) && values[key] > 0)) issue(`${path}.topology`, 'Air-to-air recovery requires FTX ventilation.');
    if (values.infiltration_coefficients !== undefined && (!Array.isArray(values.infiltration_coefficients) || values.infiltration_coefficients.length !== 4 || !values.infiltration_coefficients.every(value => finite(value) && value >= 0))) issue(`${path}.infiltration_coefficients`, 'Supply four finite nonnegative response coefficients.');
  }
  function hvac(values: Record<string, unknown>, path: string) {
    if (values.airflow !== undefined) { if (!object(values.airflow)) issue(`${path}.airflow`, 'Use an airflow mapping.'); else airflow(values.airflow, `${path}.airflow`); }
    if (values.delivery !== undefined) {
      if (!object(values.delivery)) issue(`${path}.delivery`, 'Use a delivery mapping.');
      else {
        const delivery = values.delivery;
        if (delivery.heating !== undefined && delivery.heating !== null) {
          const heatingPath = `${path}.delivery.heating`;
          if (!object(delivery.heating)) issue(heatingPath, 'Use a heating-delivery mapping or null.');
          else {
            const heating = delivery.heating;
            enumValue(heating, 'carrier', ['district_heat', 'electric_direct', 'fuel', 'heat_pump'], heatingPath);
            numeric(heating, 'efficiency', heatingPath, 0, true, 1);
            numeric(heating, 'net_distribution_loss_kwh_m2_year', heatingPath);
            if (heating.specific_fan_power_w_per_l_s !== null) numeric(heating, 'specific_fan_power_w_per_l_s', heatingPath);
            if (heating.source !== undefined && (typeof heating.source !== 'string' || !heating.source.trim())) issue(`${heatingPath}.source`, 'Document the heating-delivery source.');
            if (heating.heat_pump_cop !== undefined && heating.heat_pump_cop !== null) { schedule(heating.heat_pump_cop, `${heatingPath}.heat_pump_cop`, 'positive'); if (heating.carrier !== undefined && heating.carrier !== 'heat_pump') issue(`${heatingPath}.heat_pump_cop`, 'Only heat-pump delivery accepts a COP schedule.'); }
            if (heating.loss_fraction !== undefined) { const loss = schedule(heating.loss_fraction, `${heatingPath}.loss_fraction`, 'fraction'); if (loss && finite(heating.net_distribution_loss_kwh_m2_year) && heating.net_distribution_loss_kwh_m2_year > 0 && !loss.all.some(value => value > 0)) issue(`${heatingPath}.loss_fraction`, 'Positive distribution losses require an active schedule.'); }
          }
        }
        if (delivery.fvp !== undefined && delivery.fvp !== null) {
          if (delivery.heating !== undefined && delivery.heating !== null) issue(`${path}.delivery`, 'FVP and general heating delivery are mutually exclusive.');
          if (!object(delivery.fvp)) issue(`${path}.delivery.fvp`, 'Use an FVP mapping or null.'); else { numeric(delivery.fvp, 'cop', `${path}.delivery.fvp`, 1, true); numeric(delivery.fvp, 'capacity_kw', `${path}.delivery.fvp`, 0, true); }
          if (object(values.airflow) && values.airflow.topology !== undefined && values.airflow.topology !== 'F') issue(`${path}.airflow.topology`, 'FVP delivery requires F ventilation.');
        }
      }
    }
    if (values.equipment !== undefined) {
      if (!Array.isArray(values.equipment)) issue(`${path}.equipment`, 'Use an array of equipment records.');
      else { const identities = new Set<string>(); values.equipment.forEach((equipment, index) => {
        const equipmentPath = `${path}.equipment.${index}`;
        if (!object(equipment)) { issue(equipmentPath, 'Use an equipment mapping.'); return; }
        for (const key of ['identifier', 'product_id']) if (equipment[key] !== undefined && (typeof equipment[key] !== 'string' || !(equipment[key] as string).trim())) issue(`${equipmentPath}.${key}`, 'Use a nonempty identity when supplied.');
        if (typeof equipment.identifier === 'string') { if (identities.has(equipment.identifier)) issue(`${equipmentPath}.identifier`, 'Equipment identifiers must be unique.'); identities.add(equipment.identifier); }
        numeric(equipment, 'count', equipmentPath, 0, true);
        if (object(equipment.factor_refs) && Object.values(equipment.factor_refs).some(value => typeof value !== 'string' || !value.trim())) issue(`${equipmentPath}.factor_refs`, 'Factor references must contain nonempty text identities.');
        if (equipment.factor_refs !== undefined && !object(equipment.factor_refs) && !(Array.isArray(equipment.factor_refs) && equipment.factor_refs.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(value => typeof value === 'string' && value.trim())))) issue(`${equipmentPath}.factor_refs`, 'Use a factor-reference mapping or pairs of nonempty text.');
      }); }
    }
    if (values.renewables !== undefined) {
      if (!object(values.renewables)) issue(`${path}.renewables`, 'Use a renewable-systems mapping.');
      else if (values.renewables.pv_systems !== undefined) {
        if (!Array.isArray(values.renewables.pv_systems)) issue(`${path}.renewables.pv_systems`, 'Use an array of explicit PV systems.');
        else values.renewables.pv_systems.forEach((pv, index) => {
          const pvPath = `${path}.renewables.pv_systems.${index}`;
          if (!object(pv)) { issue(pvPath, 'Use a PV input mapping.'); return; }
          for (const key of ['dc_capacity_kw', 'dc_ac_ratio']) numeric(pv, key, pvPath, 0, true);
          numeric(pv, 'tilt_deg', pvPath, 0, false, 90); numeric(pv, 'azimuth_deg', pvPath, 0, false, 360, true);
          numeric(pv, 'inverter_efficiency_pct', pvPath, 0, true, 100); numeric(pv, 'system_losses_pct', pvPath, 0, false, 100, true);
          for (const [key, max] of [['array_type', 4], ['module_type', 2]] as const) if (pv[key] !== undefined && (!Number.isInteger(pv[key]) || (pv[key] as number) < 0 || (pv[key] as number) > max)) issue(`${pvPath}.${key}`, `Use a whole category from 0 to ${max}.`);
        });
      }
    }
  }
  for (const key of ['operating_profile', 'hvac_template', 'envelope_performance'] as const) {
    if (!own(specs, key)) continue;
    const definition = specs[key], path = `buildingSpecs.${key}`;
    if (!object(definition)) { issue(path, 'Use a definition object, or omit the section when unknown.'); continue; }
    metadata(definition, path);
    if (key === 'envelope_performance') {
      for (const field of ['infiltration_ach', 'infiltration_l_s_m2', 'thermal_bridge_uplift_fraction']) if (definition[field] !== undefined && definition[field] !== null) numeric(definition, field, path);
      const ach = definition.infiltration_ach, area = definition.infiltration_l_s_m2, basis = definition.infiltration_reference_basis;
      if (ach !== undefined && ach !== null && area !== undefined && area !== null) issue(`${path}.infiltration_l_s_m2`, 'Supply at most one infiltration rate, including explicit zero rates.');
      if (basis !== undefined && basis !== null && !basisValues.includes(basis as InfiltrationReferenceBasis)) issue(`${path}.infiltration_reference_basis`, 'Choose a supported explicit infiltration reference basis.');
      if (ach !== undefined && ach !== null && basis !== 'conditioned_volume' && basis !== 'tabula_reference_volume') issue(`${path}.infiltration_reference_basis`, 'ACH requires conditioned_volume or tabula_reference_volume.');
      if (area !== undefined && area !== null && basis !== 'Atemp' && basis !== 'conditioned_floor_area') issue(`${path}.infiltration_reference_basis`, 'Area infiltration requires Atemp or conditioned_floor_area.');
      continue;
    }
    identity(definition, key === 'operating_profile' ? 'profile_id' : 'template_id', path);
    if (!object(definition.values)) { issue(`${path}.values`, 'Use a finite JSON property mapping.'); continue; }
    if (key === 'hvac_template') hvac(definition.values, `${path}.values`);
    else if (definition.values.building_assumptions !== undefined) {
      const assumptions = definition.values.building_assumptions, assumptionsPath = `${path}.values.building_assumptions`;
      if (!object(assumptions)) issue(assumptionsPath, 'Use a building-assumptions mapping.');
      else for (const section of ['use', 'common_use', 'airflow', 'facade']) if (assumptions[section] !== undefined) {
        if (!object(assumptions[section])) issue(`${assumptionsPath}.${section}`, 'Use an input mapping.');
        else if (section === 'airflow') airflow(assumptions[section], `${assumptionsPath}.${section}`);
        else if (section === 'use' || section === 'common_use') use(assumptions[section], `${assumptionsPath}.${section}`);
      }
    }
  }
  return issues.filter((value, index) => issues.findIndex(candidate => candidate.field === value.field && candidate.message === value.message) === index);
}
