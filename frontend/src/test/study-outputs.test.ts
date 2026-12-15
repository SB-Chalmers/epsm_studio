// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { newStudyDocument } from '../study/document';
import { setEngine } from '../study/engines';
import { outputGroups, outputProblems, resultColumns, setOutput, STUDY_OUTPUTS, studyOutputNames, studyOutputs, unavailableBecause } from '../study/outputs';

describe('study outputs', () => {
  const study = newStudyDocument({ name: 'Heating', template: 'comparative' });
  const energyPlus = setEngine(setEngine(study, 'energyplus', true), 'epsm_rc', false);

  it("lists Core's outputs with Core's labels and resolutions", () => {
    const heating = outputGroups.find(group => group.name === 'space_heating_demand_kwh');
    expect(heating).toMatchObject({ label: 'Space heating demand', unit: 'kWh', resolutions: ['hourly', 'annual'] });
    expect(outputGroups.find(group => group.name === 'space_heating_demand_eui_kwh_m2')?.resolutions).toEqual(['annual']);
  });

  it('starts every study with outputs both engines can record', () => {
    expect(study.workflow.outputs).toEqual(STUDY_OUTPUTS);
    expect(outputProblems(study)).toEqual([]);
    expect(outputProblems(energyPlus)).toEqual([]);
  });

  it('offers an output only when every engine of the study gives it', () => {
    expect(unavailableBecause('space_heating_demand_eui_kwh_m2', 'annual', ['energyplus'])).toBeNull();
    expect(unavailableBecause('space_heating_demand_eui_kwh_m2', 'annual', ['epsm_rc', 'energyplus'])).toBe("EPSM RC doesn't calculate this.");
  });

  it("counts heating delivery as met, because every Studio building names its heating, and says plainly what else is missing", () => {
    expect(unavailableBecause('space_heating_carrier_input_kwh', 'annual', ['epsm_rc', 'energyplus'])).toBeNull();
    expect(unavailableBecause('ventilation_fan_electricity_kwh', 'annual', ['energyplus'])).toBe("Needs the power of the ventilation fans, which Studio's buildings don't describe yet.");
    expect(unavailableBecause('delivered_energy', 'annual', ['energyplus'])).toMatch(/ventilation fans as well as the heating system/);
  });

  it('writes OutputRequirement entries in Core order, and refuses what the study cannot record', () => {
    const more = setOutput(energyPlus, 'cooling_demand_kwh', 'annual', true);
    expect(more.workflow.outputs).toEqual([
      { name: 'space_heating_demand_kwh', resolution: 'hourly', unit: 'kWh' },
      { name: 'cooling_demand_kwh', resolution: 'annual', unit: 'kWh' },
      { name: 'space_heating_carrier_input_kwh', resolution: 'annual', unit: 'kWh' },
    ]);
    expect(setOutput(energyPlus, 'ventilation_fan_electricity_kwh', 'annual', true)).toBe(energyPlus);
    expect(setOutput(study, 'space_heating_demand_eui_kwh_m2', 'annual', true)).toBe(study);
    expect(setOutput(more, 'cooling_demand_kwh', 'annual', true)).toBe(more);
  });

  it('keeps at least one output', () => {
    const one = setOutput(study, 'space_heating_carrier_input_kwh', 'annual', false);
    expect(studyOutputs(one)).toEqual([{ name: 'space_heating_demand_kwh', resolution: 'hourly' }]);
    expect(setOutput(one, 'space_heating_demand_kwh', 'hourly', false)).toBe(one);
  });

  it('flags an output the engines can no longer give after the engines change', () => {
    const eui = setOutput(energyPlus, 'space_heating_demand_eui_kwh_m2', 'annual', true);
    const both = setEngine(eui, 'epsm_rc', true);
    expect(outputProblems(both)).toEqual([{ output: { name: 'space_heating_demand_eui_kwh_m2', resolution: 'annual' }, label: 'Space heating demand per floor area', reason: "EPSM RC doesn't calculate this." }]);
    expect(setOutput(both, 'space_heating_demand_eui_kwh_m2', 'annual', false).workflow.outputs).toEqual(STUDY_OUTPUTS);
  });

  it('shows each recorded output once in the results, as a value for the year', () => {
    const both = setOutput(study, 'space_heating_demand_kwh', 'annual', true);
    expect(resultColumns(studyOutputNames(both))).toEqual([
      { name: 'space_heating_demand_kwh', title: 'Space heating demand (kWh/year)' },
      { name: 'space_heating_carrier_input_kwh', title: 'Energy bought for space heating (kWh/year)' },
    ]);
  });
});
