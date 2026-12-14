// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { newStudyDocument } from '../study/document';
import { describeLocation, setWeather, studyWeather, syncWeather, weatherCase, weatherYears } from '../study/weather';

const gothenburg: [number, number] = [11.966512, 57.698312];

describe('study weather', () => {
  it('offers the last ten complete years, newest first', () => {
    const years = weatherYears(new Date('2026-12-14'));
    expect(years[0]).toBe(2025);
    expect(years).toHaveLength(10);
    expect(years.at(-1)).toBe(2016);
  });

  it('writes an SMHI measurement-year request at the project location', () => {
    expect(weatherCase(2024, gothenburg)).toEqual({
      id: 'smhi-2024',
      weather: null,
      subjects: null,
      request: {
        kind: 'amy_batch',
        provider: 'smhi',
        years: [2024],
        locations: [{ name: 'site', latitude: 57.69831, longitude: 11.96651, city: 'Study site' }],
      },
      metadata: {},
    });
  });

  it('reads back the chosen year and follows the project when it moves', () => {
    const document = newStudyDocument({ name: 'Walls', template: 'comparative' });
    expect(studyWeather(document)).toBeNull();
    const chosen = setWeather(document, 2023, gothenburg);
    expect(studyWeather(chosen)).toEqual({ year: 2023, location: [11.96651, 57.69831] });
    expect(syncWeather(chosen, gothenburg)).toBe(chosen);
    const moved = syncWeather(chosen, [18.0686, 59.3293]);
    expect(studyWeather(moved)).toEqual({ year: 2023, location: [18.0686, 59.3293] });
    expect(syncWeather(document, gothenburg)).toBe(document);
  });

  it('describes a location in degrees', () => {
    expect(describeLocation(gothenburg)).toBe('57.70° N, 11.97° E');
  });
});
