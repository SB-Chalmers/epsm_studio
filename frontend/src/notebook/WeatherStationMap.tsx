// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapInstance } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { FeatureCollection, Point } from 'geojson';
import { locationKey, type WeatherLocationChoice } from './weatherDiscovery';
import 'maplibre-gl/dist/maplibre-gl.css';
import './weather-station-map.css';

maplibregl.setWorkerUrl(workerUrl);
interface Props { stations: WeatherLocationChoice[]; selected: Set<string>; active: string | null; view: 'sweden' | 'world'; onView: (view: 'sweden' | 'world') => void; onSelect: (station: WeatherLocationChoice) => void; }
const sweden: [[number, number], [number, number]] = [[10, 55], [25, 70.5]];
const world: [[number, number], [number, number]] = [[-179, -60], [179, 78]];
/** Source longitude/latitude is passed directly to GeoJSON without projection,
 * averaging, coordinate swapping or changing the retained catalogue metadata. */
export const weatherStationFeatures = (stations: WeatherLocationChoice[]): FeatureCollection<Point> => ({ type: 'FeatureCollection', features: stations.filter(station => Number.isFinite(station.longitude) && Number.isFinite(station.latitude) && Math.abs(station.longitude) <= 180 && Math.abs(station.latitude) <= 90).map(station => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [station.longitude, station.latitude] }, properties: { key: locationKey(station), label: station.label } })) });
/** GeoJSON uses WGS84 longitude/latitude. MapLibre explicitly projects it into
 * Mercator for display; this does not change any owner station coordinates. */
export function WeatherStationMap(props: Props) {
  const host = useRef<HTMLDivElement>(null), map = useRef<MapInstance>(), latest = useRef(props), loaded = useRef(false);
  const [warning, setWarning] = useState(''), [unavailable, setUnavailable] = useState(false);
  latest.current = props;
  const features = () => weatherStationFeatures(latest.current.stations);
  const selectedFeatures = () => weatherStationFeatures(latest.current.stations.filter(station => latest.current.selected.has(locationKey(station))));
  const activeFeatures = () => weatherStationFeatures(latest.current.stations.filter(station => latest.current.active === locationKey(station)));
  const updateHighlights = () => { (map.current?.getSource('weather-selected') as GeoJSONSource | undefined)?.setData(selectedFeatures()); (map.current?.getSource('weather-active') as GeoJSONSource | undefined)?.setData(activeFeatures()); };
  const fit = () => {
    const points = features().features.map(feature => feature.geometry.coordinates as [number, number]);
    if (points.length) map.current?.fitBounds(points.reduce((bounds, point) => bounds.extend(point), new maplibregl.LngLatBounds(points[0], points[0])), { padding: 38, maxZoom: 10, duration: 0 });
  };
  useEffect(() => {
    if (!host.current) return;
    try {
      const instance = new maplibregl.Map({ container: host.current, bounds: latest.current.view === 'world' ? world : sweden, fitBoundsOptions: { padding: 18 }, attributionControl: { compact: false }, style: {
        version: 8, projection: { type: 'mercator' }, sources: { land: { type: 'geojson', data: '/weather-catalogue/land.geojson', attribution: '<a href="https://www.naturalearthdata.com/about/terms-of-use/" target="_blank" rel="noreferrer">Made with Natural Earth · public domain</a>' }, countries: { type: 'geojson', data: '/weather-catalogue/countries.geojson' } }, layers: [
          { id: 'water', type: 'background', paint: { 'background-color': '#edf1ed' } },
          { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#e0e5d7' } },
          { id: 'sweden', type: 'fill', source: 'countries', filter: ['==', ['get', 'ISO_A3'], 'SWE'], paint: { 'fill-color': '#d5dfc8' } },
          { id: 'country-borders', type: 'line', source: 'countries', paint: { 'line-color': '#a8b29e', 'line-width': .65, 'line-dasharray': [3, 2] } },
          { id: 'coast', type: 'line', source: 'land', paint: { 'line-color': '#a8b29e', 'line-width': .7 } },
        ],
      } });
      map.current = instance;
      instance.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
      instance.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
      instance.on('load', () => {
        loaded.current = true;
        instance.addSource('weather-stations', { type: 'geojson', data: features(), cluster: true, clusterRadius: 30, clusterMaxZoom: 8 });
        instance.addSource('weather-selected', { type: 'geojson', data: selectedFeatures() });
        instance.addSource('weather-active', { type: 'geojson', data: activeFeatures() });
        instance.addLayer({ id: 'station-clusters', type: 'circle', source: 'weather-stations', filter: ['has', 'point_count'], paint: { 'circle-color': '#849377', 'circle-stroke-color': '#f9faf6', 'circle-stroke-width': 1, 'circle-radius': ['step', ['get', 'point_count'], 8, 30, 11, 150, 15], 'circle-opacity': .85 } });
        instance.addLayer({ id: 'station-points', type: 'circle', source: 'weather-stations', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 4, 'circle-color': '#67785b', 'circle-stroke-color': '#fbfbf9', 'circle-stroke-width': 1 } });
        instance.addLayer({ id: 'selected-stations', type: 'circle', source: 'weather-selected', paint: { 'circle-radius': 6, 'circle-color': '#c66d49', 'circle-stroke-color': '#623a2a', 'circle-stroke-width': 1.2 } });
        instance.addLayer({ id: 'active-station', type: 'circle', source: 'weather-active', paint: { 'circle-radius': 9, 'circle-color': '#272b2b', 'circle-opacity': 0, 'circle-stroke-color': '#272b2b', 'circle-stroke-width': 2 } });
        // One dispatch avoids toggling a selected point twice when its highlight
        // overlaps the ordinary point layer or a cluster underneath it.
        instance.on('click', async event => {
          const feature = instance.queryRenderedFeatures(event.point, { layers: ['active-station', 'selected-stations', 'station-points', 'station-clusters'] })[0];
          if (!feature) return;
          const id = feature.properties?.cluster_id;
          if (id !== undefined && feature.geometry.type === 'Point') {
            try {
              const zoom = await (instance.getSource('weather-stations') as GeoJSONSource).getClusterExpansionZoom(Number(id));
              if (map.current === instance && loaded.current) instance.easeTo({ center: feature.geometry.coordinates as [number, number], zoom, duration: 200 });
            } catch { /* A catalogue filter may replace clusters during expansion. */ }
          } else {
            const station = latest.current.stations.find(item => locationKey(item) === feature.properties?.key);
            if (station) latest.current.onSelect(station);
          }
        });
        for (const layer of ['station-points', 'selected-stations', 'active-station', 'station-clusters']) {
          instance.on('mouseenter', layer, () => { instance.getCanvas().style.cursor = 'pointer'; });
          instance.on('mouseleave', layer, () => { instance.getCanvas().style.cursor = ''; });
        }
      });
      instance.on('error', () => setWarning('The simple basemap is unavailable. Station coordinates and the searchable location list remain usable.'));
      instance.on('webglcontextlost', () => { setUnavailable(true); setWarning('The interactive map lost its graphics context. Select stations from the searchable location list below.'); });
      const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => instance.resize());
      resize?.observe(host.current);
      return () => { resize?.disconnect(); loaded.current = false; instance.remove(); map.current = undefined; };
    } catch { setUnavailable(true); setWarning('Interactive map unavailable on this device. Select stations from the searchable location list below.'); }
  // Keep one map instance while source selections change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (loaded.current) { (map.current?.getSource('weather-stations') as GeoJSONSource | undefined)?.setData(features()); updateHighlights(); } }, [props.stations]);
  useEffect(() => { if (loaded.current) updateHighlights(); }, [props.selected, props.active]);
  useEffect(() => { map.current?.fitBounds(props.view === 'sweden' ? sweden : world, { padding: 18, duration: 0 }); }, [props.view]);
  const active = props.stations.find(station => locationKey(station) === props.active);
  return <figure className="nb-weather-map" aria-label="Weather station map"><div className="nb-weather-map-tools" role="group" aria-label="Map extent"><button aria-pressed={props.view === 'sweden'} onClick={() => { props.onView('sweden'); map.current?.fitBounds(sweden, { padding: 18, duration: 0 }); }}>Sweden</button><button aria-pressed={props.view === 'world'} onClick={() => { props.onView('world'); map.current?.fitBounds(world, { padding: 18, duration: 0 }); }}>World</button><button onClick={fit} disabled={unavailable}>Fit listed locations</button></div><div className="nb-weather-map-canvas" ref={host} aria-label="Selectable station locations on a simple basemap"/>{warning && <p className="nb-weather-map-warning" role="status">{warning}</p>}<figcaption><span><i/>Source locations · click clusters to zoom<i className="is-selected"/>Selected{active && <span className="nb-weather-map-active" aria-live="polite">Focused: {active.label}</span>}</span><span>WGS84 station coordinates (EPSG:4326) → Mercator map (EPSG:3857). Use the location list for keyboard selection.</span></figcaption></figure>;
}
