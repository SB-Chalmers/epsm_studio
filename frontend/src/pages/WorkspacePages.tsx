// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Plus, Check } from 'lucide-react';
import { RepositoryList } from '../components/RepositoryList';
import { ProjectCard } from '../components/ProjectActions';
import { useStudio } from '../state/StudioContext';
import { studioClient } from '../data/client';
import type { Account, Settings } from '../domain/types';
import { EmptyState, Notice, PageHeading } from '../components/UI';

export function ProjectsPage() {
 const { projects, refresh }=useStudio(); const [search,setSearch]=useState(''); const found=projects.filter(p=>p.name.toLowerCase().includes(search.toLowerCase()));
 return <><PageHeading eyebrow="YOUR WORK" title="Projects" description="One site or portfolio. As many research questions as you need." actions={<Link to="/projects/new" className="pc-button pc-button--primary"><Plus size={16}/>New project</Link>}/><label className="search-field"><span className="visually-hidden">Search projects</span><input className="pc-input" placeholder="Find a project…" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="project-grid">{found.map(p=><ProjectCard key={p.id} project={p} onRefresh={refresh}/>)}</div>{!found.length&&<EmptyState title={search?'No matching projects':'A blank page for your next idea'} action={<Link to="/projects/new" className="pc-button">Create project</Link>}>Name a project and choose how to start modelling.</EmptyState>}</>;
}
export { MaterialsPage } from './MaterialsPage';
export function SettingsPage() {
 const {account,settings,projects,refresh,signIn}=useStudio(); const navigate=useNavigate();
 const [accounts,setAccounts]=useState<Account[]>([]),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState<Partial<Settings>>({});
 useEffect(()=>{void studioClient.getAccounts().then(setAccounts).catch(e=>setError(String(e)));},[]);
 async function save(patch:Partial<Settings>){setBusy(true);setPending(patch);setError('');setMessage('');try{await studioClient.updateSettings(patch);await refresh();setMessage('Preferences saved in this browser.');}catch(e){setError(String(e));}finally{setPending({});setBusy(false);}}
 async function switchAccount(id:string){setBusy(true);try{await signIn(id);navigate('/home');}catch(e){setError(String(e));}finally{setBusy(false);}}
 if(!settings)return <p role="status">Loading preferences…</p>;
 const displaySettings={...settings,...pending};
 const historical=projects.filter(project=>project.baselines.length||project.studies.length);
 return <><PageHeading eyebrow="YOUR WORKSPACE" title="User settings" description="Display preferences and information about your saved work."/>
 {error&&<Notice tone="danger">{error}</Notice>}
 <div className="settings-layout"><section className="settings-section"><h2>Display</h2>
 <label className="setting-row"><span><strong>Display density</strong><small>Space for reading, or a more compact table.</small></span><select className="pc-input" value={displaySettings.density} onChange={e=>void save({density:e.target.value as Settings['density']})} disabled={busy}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
 <label className="setting-row"><span><strong>Reduce motion</strong><small>Your system preference is also respected.</small></span><input type="checkbox" checked={displaySettings.reducedMotion} onChange={e=>void save({reducedMotion:e.target.checked})} disabled={busy}/></label>
 {busy&&<p className="pc-help" role="status">Saving preferences…</p>}{message&&<Notice tone="success"><Check size={16}/>{message}</Notice>}
 <section id="workspace-information"><h2>Saved work and execution</h2><p className="pc-help">Projects and drafts are saved in this browser for the selected demo account. Export study data before clearing browser storage.</p><Notice>Your studies can be authored and exported here. Execution is not connected yet. Verified worked examples open recorded results without starting a new simulation.</Notice><p className="pc-help">Choose engines, weather and assessment periods inside each study. Its saved specification retains these choices.</p></section>
 {historical.length>0&&<details><summary>Earlier prototype records</summary><p className="pc-help">Read-only recovery of previous illustrative studies and unfinished drafts. Their recorded status is historical; no jobs are running.</p><ul>{historical.map(project=><li key={project.id}><Link to={`/projects/${project.id}/legacy-studies`}>{project.name} · {project.baselines.length+project.studies.length} records</Link></li>)}</ul></details>}
 </section><aside className="settings-section"><p className="eyebrow">DEMONSTRATION ACCOUNT</p><h2>{account?.name}</h2><p className="muted">{account?.email}</p><Notice>This is a browser prototype, not authenticated access. Account separation demonstrates the intended interface; it is not a security boundary.</Notice><label className="pc-field"><span>Switch demo account</span><select className="pc-input" value={account?.id} disabled={busy} onChange={e=>void switchAccount(e.target.value)}>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></aside></div></>;
}
export function AboutPage(){return <><PageHeading eyebrow="ABOUT THE WORKSPACE" title="One platform. Connected evidence." description="EPSM Studio helps students author building studies and take their evidence into their own analysis tools."/><div className="about-layout"><section><h2>Start with a question.</h2><p>Create a project, choose Assess, Compare or Explore, then configure buildings, experiment, conditions and outputs. References and alternatives belong inside each study.</p><p>Studio is the interface. The EPSM libraries own physical models, catalogue definitions, weather and scientific evaluation. Results retain their units, assumptions and coverage for inspection and export.</p><h2>Repositories</h2><RepositoryList/></section><aside className="overview-aside"><p className="eyebrow">CURRENT SCOPE</p><h2>Author a study.<br/>Explore a worked example.</h2><p>Guided drafts are saved locally and require platform validation and execution. Verified worked examples contain retained RC and EnergyPlus outputs from a recorded execution, with complete data downloads.</p><p>Project maps and building fields remain illustrative authoring surfaces until connected to the platform. CID access is a demonstration; no identity provider is contacted.</p><p>Projects are stored in this browser. Export work before clearing browser storage.</p><a className="text-link" href="https://github.com/SB-Chalmers/epsm" target="_blank" rel="noreferrer">Explore the EPSM platform <ArrowUpRight size={15}/></a><div className="aside-detail"><span>Developed at</span><strong>Chalmers University of Technology</strong></div><p className="pc-help">EPSM-owned source uses the MIT licence. Local fonts retain their original OFL notices. Pocket CAD is original EPSM artwork.</p></aside></div></>;}
