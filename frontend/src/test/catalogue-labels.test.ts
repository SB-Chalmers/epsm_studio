// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { describeBuildingType, describeCodedName, describeValue } from '../domain/catalogueLabels';

describe('Material Database labels', () => {
  it('shows each value with a plain label and unit', () => {
    expect(describeValue('conductivity', 0.037)).toEqual({ label: 'Thermal conductivity', value: '0.037 W/(m·K)' });
    expect(describeValue('specificHeat', 840)).toEqual({ label: 'Specific heat capacity', value: '840 J/(kg·K)' });
    expect(describeValue('uValue', 0.45)).toEqual({ label: 'U-value', value: '0.45 W/(m²·K)' });
    expect(describeValue('recovery', 0.75)).toEqual({ label: 'Heat recovery', value: '75 %' });
    expect(describeValue('somethingNew', 3)).toEqual({ label: 'somethingNew', value: '3' });
  });

  it('explains building-type codes in words', () => {
    expect(describeBuildingType('MF SE.02')).toBe('Multi-family building, Swedish era 2');
    expect(describeBuildingType('office_se02')).toBe('Office building, Swedish era 2');
    expect(describeBuildingType('generic_custom')).toBeNull();
    expect(describeCodedName('MF SE.02 · external wall')).toBe('External wall of a typical multi-family building, Swedish era 2');
    expect(describeCodedName('Mineral wool')).toBeNull();
  });
});
