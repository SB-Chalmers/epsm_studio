// SPDX-License-Identifier: MIT
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureCollection, Point } from 'geojson';
import type { WeatherLocationChoice } from './weatherDiscovery';

const state = vi.hoisted(() => ({ instances: [] as MockMap[], fail: false }));
type MockMap = {
  options: Record<string, any>; handlers: Record<string, ((event: any) => unknown)[]>;
  sources: Record<string, { data: FeatureCollection<Point>; setData: ReturnType<typeof vi.fn>; getClusterExpansionZoom: ReturnType<typeof vi.fn> }>;
  rendered: any[]; fitBounds: ReturnType<typeof vi.fn>; easeTo: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>;
};
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '/map-worker.js' }));
vi.mock('maplibre-gl', () => ({
  setWorkerUrl: vi.fn(), NavigationControl: class {}, ScaleControl: class {},
  Map: class {
    options; handlers: MockMap['handlers'] = {}; sources: MockMap['sources'] = {}; rendered: any[] = [];
    fitBounds = vi.fn(); easeTo = vi.fn(); remove = vi.fn(); resize = vi.fn();
    constructor(options: Record<string, any>) { if (state.fail) throw new Error('WebGL unavailable'); this.options = options; state.instances.push(this); }
    on(event: string, layerOrHandler: string | ((event: any) => unknown), handler?: (event: any) => unknown) {
      const callback = typeof layerOrHandler === 'function' ? layerOrHandler : handler!;
      (this.handlers[event] ??= []).push(callback); return this;
    }
    addControl() { return this; }
    addSource(id: string, value: { data: FeatureCollection<Point> }) { this.sources[id] = { data: value.data, setData: vi.fn(), getClusterExpansionZoom: vi.fn().mockResolvedValue(7) }; }
    addLayer() { return this; }
    getSource(id: string) { return this.sources[id]; }
    getCanvas() { return { style: { cursor: '' } }; }
    queryRenderedFeatures() { return this.rendered; }
  },
  LngLatBounds: class { extend() { return this; } },
}));
import { WeatherStationMap, weatherStationFeatures } from './WeatherStationMap';

const station = (id = '71420', latitude = 57.7156, longitude = 11.9924): WeatherLocationChoice => ({ id, provider: 'smhi', label: 'Göteborg A', country: 'SWE', latitude, longitude, sourceUrl: 'https://opendata-download-metobs.smhi.se/', kind: 'amy-source' });
const base = () => ({ stations: [station()], selected: new Set<string>(), active: null, view: 'sweden' as const, onView: vi.fn(), onSelect: vi.fn() });
const fire = async (map: MockMap, type: string, event: any = {}) => { await act(async () => { for (const callback of map.handlers[type] ?? []) await callback(event); }); };
beforeEach(() => { state.instances = []; state.fail = false; });
afterEach(cleanup);

describe('weather station map', () => {
  it('uses unmodified longitude/latitude GeoJSON and a Sweden Mercator extent with an offline basemap', () => {
    const source = station();
    const before = structuredClone(source);
    expect(weatherStationFeatures([source]).features[0].geometry.coordinates).toEqual([11.9924, 57.7156]);
    expect(source).toEqual(before);
    render(<WeatherStationMap {...base()} />);
    const options = state.instances[0].options;
    expect(options.bounds).toEqual([[10, 55], [25, 70.5]]);
    expect(options.style.projection.type).toBe('mercator');
    expect(options.style.sources.land.data).toBe('/weather-catalogue/land.geojson');
    expect(options.style.sources.countries.data).toBe('/weather-catalogue/countries.geojson');
    expect(screen.getByText(/EPSG:4326.*EPSG:3857/)).toBeInTheDocument();
  });

  it('keeps one GPU map source when changing selection and updates only small highlight sources', async () => {
    const props = { ...base(), stations: Array.from({ length: 17_329 }, (_, index) => station(String(index))) };
    const { rerender, container, unmount } = render(<WeatherStationMap {...props} />);
    const instance = state.instances[0];
    await fire(instance, 'load');
    expect(instance.sources['weather-stations'].data.features).toHaveLength(17_329);
    rerender(<WeatherStationMap {...props} selected={new Set(['smhi:0'])} active="smhi:0" />);
    expect(state.instances).toHaveLength(1);
    expect(instance.sources['weather-stations'].setData).not.toHaveBeenCalled();
    const selected = instance.sources['weather-selected'].setData.mock.lastCall![0] as FeatureCollection<Point>;
    const active = instance.sources['weather-active'].setData.mock.lastCall![0] as FeatureCollection<Point>;
    expect(selected.features).toHaveLength(1);
    expect(active.features[0].properties?.key).toBe('smhi:0');
    expect(container.querySelectorAll('circle')).toHaveLength(0);
    expect(screen.getByText('Focused: Göteborg A')).toBeInTheDocument();
    unmount();
    expect(instance.remove).toHaveBeenCalledOnce();
  });

  it('selects an overlapping highlighted point once and safely expands a cluster', async () => {
    const props = base();
    render(<WeatherStationMap {...props} />);
    const instance = state.instances[0];
    await fire(instance, 'load');
    instance.rendered = [
      { properties: { key: 'smhi:71420' }, geometry: { type: 'Point', coordinates: [11.9924, 57.7156] } },
      { properties: { key: 'smhi:71420' }, geometry: { type: 'Point', coordinates: [11.9924, 57.7156] } },
      { properties: { cluster_id: 4 }, geometry: { type: 'Point', coordinates: [12, 58] } },
    ];
    await fire(instance, 'click', { point: { x: 100, y: 100 } });
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith(props.stations[0]);
    instance.rendered = [instance.rendered[2]];
    await fire(instance, 'click', { point: { x: 100, y: 100 } });
    expect(instance.easeTo).toHaveBeenCalledWith({ center: [12, 58], zoom: 7, duration: 200 });
  });

  it('reports a WebGL failure while leaving keyboard station selection to the location list', () => {
    state.fail = true;
    render(<WeatherStationMap {...base()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Select stations from the searchable location list below.');
    expect(screen.getByRole('button', { name: 'Fit listed locations' })).toBeDisabled();
    expect(screen.getByRole('figure', { name: 'Weather station map' })).toBeInTheDocument();
  });
});
