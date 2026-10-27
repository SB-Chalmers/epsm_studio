// SPDX-License-Identifier: MIT
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeWeatherCatalogue, readWeatherSelection, validWeatherSelection, weatherSelectionBufferValid } from './weatherDiscovery';

const catalogue = { format: 'epsm-studio-weather-catalogue/1', retrievedAt: '2026-10-22', sources: [{ id: 'smhi', label: 'SMHI', sourceUrl: 'https://opendata.smhi.se/', scope: 'Temperature stations.', qualification: 'Coverage unchecked.' }], stations: [{ id: 'smhi:71420', provider: 'smhi', name: 'Göteborg A', latitude: 57.7, longitude: 11.9, sourceUrl: 'https://opendata.smhi.se/', records: [], candidateYears: [2023] }] };
const bytes = (data: Uint8Array) => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
afterEach(() => vi.unstubAllGlobals());

describe('Weather catalogue HTTP transport and recovery', () => {
  it('accepts JSON bytes already decoded by fetch Content-Encoding without gzip support', async () => {
    vi.stubGlobal('DecompressionStream', undefined);
    const result = await decodeWeatherCatalogue(bytes(new TextEncoder().encode(JSON.stringify(catalogue))));
    expect(result.providers[0].stations[0]).toMatchObject({ id: 'smhi:71420', label: 'Göteborg A', country: 'SWE', years: [2023], files: [] });
  });
  it('decodes raw gzip bytes from a static host exactly once', async () => {
    const result = await decodeWeatherCatalogue(bytes(gzipSync(JSON.stringify(catalogue))));
    expect(result.providers[0].stations[0].label).toBe('Göteborg A');
  });
  it('keeps incomplete future editor documents recoverable without crashing the form', () => {
    const text = JSON.stringify({ format: 'epsm-studio-weather-selection/1', locations: ['smhi:71420'], files: {}, years: {}, future: { enabled: true, family: 'ssp', scenarios: [] } });
    expect(weatherSelectionBufferValid(text)).toBe(false);
    expect(validWeatherSelection(JSON.parse(text))).toBe(false);
    expect(readWeatherSelection(text).future).toMatchObject({ enabled: false, scenarios: [], periods: [2050] });
    expect(text).toContain('smhi:71420');
  });
});
