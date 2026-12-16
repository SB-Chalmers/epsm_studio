// SPDX-License-Identifier: MIT
const icons = import.meta.glob<string>('../../../design/pocket-cad/icons/svg/*.svg', { eager: true, query: '?url', import: 'default' });
const repositories = [
  ['epsm', 'Building assembly, energy and climate assessment.'],
  ['epsm_core', 'Physical models, geometry and EnergyPlus.'],
  ['epsm_data', 'Materials, constructions and archetypes.'],
  ['epsm_db', 'Building records, sources and EPC evidence.'],
  ['epsm_rc', 'Reduced thermal simulation.'],
  ['epsm_lca', 'Material and operational climate impacts.'],
  ['epsm_workflows', 'Experiment design and prepared execution.'],
  ['epsm_studies', 'Research protocols and comparisons.'],
  ['smhi2epw', 'Weather observations to EPW files.'],
  ['epsm_viewer', 'Interactive building scene inspection.'],
  ['epsm_studio', 'Projects, authoring and simulation interface.'],
  ['epsm_development', 'Engineering guidance and contribution tools.'],
];

export function RepositoryList() {
  return <ul className="repository-list" aria-label="EPSM repositories">
    {repositories.map(([id, description]) => <li key={id}>
      <a href={`https://github.com/SB-Chalmers/${id}`} target="_blank" rel="noreferrer">
        <img src={icons[`../../../design/pocket-cad/icons/svg/${id}.svg`]} width={32} height={32} alt="" />
        <span><strong>{id}</strong><span>{description}</span></span>
      </a>
    </li>)}
  </ul>;
}
