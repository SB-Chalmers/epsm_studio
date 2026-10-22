// SPDX-License-Identifier: MIT
import type { Building, Project } from './types';
import { selectedBuildings } from './types';
import { containsPolygon, polygonError } from './geometry';

const present = (value: unknown) => value !== null && value !== undefined && value !== '';
/** Review the editable browser projection; this does not establish scientific readiness. */
export function getProjectInputIssues(project: Project): string[] {
  const messages: string[] = [];
  const buildings = selectedBuildings(project);
  if (!buildings.length) messages.push('Include at least one building.');
  if (!project.location || project.location.length !== 2 || !project.location.every(Number.isFinite) || Math.abs(project.location[0]) > 180 || Math.abs(project.location[1]) >= 90) messages.push('Choose a valid longitude and latitude away from the poles.');
  for (const [label, boundary] of [['Simulation-target boundary', project.targetBoundary], ['Context boundary', project.contextBoundary]] as const) {
    if (boundary) { const error = polygonError(boundary); if (error) messages.push(`${label}: ${error}`); }
    else if (project.siteType === 'actual') messages.push(`${label}: draw the required boundary for this actual site.`);
  }
  const validContext = project.contextBoundary && !polygonError(project.contextBoundary) ? project.contextBoundary : null;
  if (validContext && project.targetBoundary && !polygonError(project.targetBoundary) && !containsPolygon(validContext, project.targetBoundary)) messages.push('The context boundary must contain the entire simulation-target boundary.');
  function validateGeometry(building: Building, isContext = false) {
    const error = polygonError(building.footprint);
    if (error) messages.push(`${building.name}: ${error}`);
    if (building.coordinateSpace === 'geographic' && building.footprint.some(point => Math.abs(point[0]) > 180 || Math.abs(point[1]) >= 90)) messages.push(`${building.name}: geographic coordinates must be valid longitude and latitude.`);
    if (!isContext && project.siteType === 'actual' && building.coordinateSpace !== 'geographic') messages.push(`${building.name}: place this building in geographic coordinates on the actual site.`);
    if (!isContext && validContext && building.coordinateSpace === 'geographic' && !error && !containsPolygon(validContext, building.footprint)) messages.push(`${building.name}: expand context to contain the full building footprint.`);
    if (!building.components.length) messages.push(`${building.name}: configure at least one physical component.`);
    for (const component of building.components) {
      const componentError = polygonError(component.footprint);
      if (componentError) messages.push(`${building.name} / ${component.name}: ${componentError}`);
      if (component.height === null || !Number.isFinite(component.height) || component.height <= 0) messages.push(`${building.name} / ${component.name}: provide a finite positive component height.`);
    }
  }
  for (const building of buildings) {
    validateGeometry(building);
    for (const key of ['year', 'function', 'height', 'storeys', 'area', 'archetype', 'fabric', 'wall', 'roof', 'floor', 'windows', 'heating', 'ventilation', 'operation'] as const) {
      if (!present(building.fields[key].value)) messages.push(`${building.name}: resolve ${key}.`);
    }
    for (const key of ['year', 'height', 'storeys', 'area'] as const) {
      const value = building.fields[key].value;
      if (present(value) && (!Number.isFinite(Number(value)) || Number(value) <= 0)) messages.push(`${building.name}: ${key} must be finite and positive.`);
    }
    const year = building.fields.year.value, storeys = building.fields.storeys.value;
    if (present(year) && (!Number.isInteger(Number(year)) || Number(year) < 1 || Number(year) > 2100)) messages.push(`${building.name}: construction year must be a whole year between 1 and 2100.`);
    if (present(storeys) && (!Number.isInteger(Number(storeys)) || Number(storeys) < 1)) messages.push(`${building.name}: storeys must be a positive whole number.`);
  }
  project.contextBuildings.forEach(building => validateGeometry(building, true));
  return messages;
}
