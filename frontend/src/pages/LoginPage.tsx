// SPDX-License-Identifier: MIT
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, CloudSun, Layers3, ChartNoAxesCombined, Building2 } from 'lucide-react';
import { useStudio } from '../state/StudioContext';
import mark from '../../../design/pocket-cad/icons/svg/epsm_studio.svg';
export function LoginPage() {
 const { account, signIn, loading, error } = useStudio(); const navigate = useNavigate();
 const [busy, setBusy] = useState(false); const [failure, setFailure] = useState('');
 if (account && !loading) return <Navigate to="/home" replace />;
 async function enter() { setBusy(true); try { await signIn(); navigate('/home'); } catch(e) { setFailure(e instanceof Error ? e.message : 'Could not open the demonstration.'); } finally { setBusy(false); } }
 return <div className="login-page"><header className="login-header"><a href="/" className="brand"><img src={mark} alt="" /><span>epsm studio</span></a><span className="prototype-pill">Interactive prototype</span></header>
 <main className="login-main"><section className="login-story"><h1>Welcome to<br />EPSM Studio</h1><p className="login-intro">A connected workspace to explore buildings, test renovation ideas and understand their energy and climate impact.</p>
 <div className="explainer" aria-label="A building model connects to weather, simulation and comparison"><div className="drawing-grid"><svg viewBox="0 0 500 250" role="img" aria-label="An assembled building model with a selected wall"><g className="model-lines" fill="none" stroke="#272b2b" strokeWidth="2"><path d="M100 175 250 230 400 175 250 120Z" fill="#f1f0ea"/><path className="model-floor" d="M145 155 250 192 355 155 250 118Z" fill="#dfe2dc"/><path className="model-wall" d="m145 155 105 37v-95L145 60Z" fill="#fff"/><path className="model-wall two" d="m250 192 105-37V60L250 97Z" fill="#e8e9e3"/><path className="model-roof" d="m145 60 105 37 105-37-105-37Z" fill="#fbfbf9"/><path d="m272 129 22-8v28l-22 8Z" fill="#fff"/><path d="m318 113 20-7v29l-20 7Z" fill="#fff"/><path className="active-wall" d="m145 155 34 12V72l-34-12Z" fill="#e9543f" stroke="#272b2b"/></g><path d="M45 203h410M250 240V10" stroke="#858d86" strokeDasharray="3 6" opacity=".5"/></svg></div>
 <div className="explainer-steps">{[[Building2,'Build'],[CloudSun,'Weather'],[Layers3,'Simulate'],[ChartNoAxesCombined,'Compare']].map(([Icon, label], i) => { const Glyph = Icon as typeof Building2; return <div className="explainer-step" key={String(label)} style={{ animationDelay: `${i * .6}s` }}><Glyph size={20}/><span>{String(label)}</span></div>; })}</div></div>
 </section><section className="login-portal" aria-label="Login"><button className="pc-button pc-button--primary login-button" onClick={() => void enter()} disabled={busy || loading}>{busy ? 'Opening your workspace…' : 'Login with Chalmers CID'}<ArrowRight size={18}/></button><div className="portal-note"><span className="status-dot"/>Demo access</div>{(failure || error) && <p role="alert" className="pc-error">{failure || error}</p>}</section></main><footer className="login-footer"><span>Prototype · illustrative data · saved in this browser</span></footer></div>;
}
