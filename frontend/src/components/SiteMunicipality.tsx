// SPDX-License-Identifier: MIT
import { useState } from 'react';
import municipalities from '../data/municipalities.json';
import { studioClient } from '../data/client';
import type { Project } from '../domain/types';

/** The site's municipality, which Boverket's energy class needs for its geographic factor. */
export function SiteMunicipality({ project, onSaved }: { project: Project; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(code: string) {
    setBusy(true);
    try { await studioClient.updateProject(project.id, { municipalityCode: code }, project.revision); setError(''); await onSaved(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The municipality could not be saved.'); }
    finally { setBusy(false); }
  }
  return <label className="pc-field">
    <span>Municipality</span>
    <select className="pc-input" value={project.municipalityCode ?? ''} disabled={busy} onChange={event => void choose(event.target.value)}>
      <option value="">Not chosen</option>
      {municipalities.municipalities.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
    </select>
    {project.municipalitySource === 'location' && project.municipalityCode && <small className="pc-help municipality-picked" role="note">Picked from the project's location. Change it if the buildings stand in another municipality.</small>}
    <small className="pc-help">Where the buildings stand. Results use it for the energy class: Boverket's limits depend on the local climate.</small>
    {error && <small className="spatial-error" role="alert">{error}</small>}
  </label>;
}
export default SiteMunicipality;
