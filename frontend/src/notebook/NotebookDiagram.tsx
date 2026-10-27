// SPDX-License-Identifier: MIT
import { ArrowRight } from 'lucide-react';
import modelIcon from '../../../design/pocket-cad/journey-icons/svg/study-assess.svg';
import designIcon from '../../../design/pocket-cad/journey-icons/svg/study-explore.svg';
import climateIcon from '../../../design/pocket-cad/icons/svg/smhi2epw.svg';
import engineIcon from '../../../design/pocket-cad/icons/svg/epsm_rc.svg';
import type { NotebookStudy } from './model';
import { asRecord } from './model';

/** An explanatory authoring diagram, never a rendered sample or execution trace. */
export function NotebookDiagram({study}:{study:NotebookStudy}) {
 const method=String(asRecord(study.spec.workflow.sampling).method);
 const varied=method==='lhs'||method==='monte_carlo';
 return <figure className="nb-diagram" aria-label="How the selected inputs form the experiment"><div className="nb-diagram-track">{[
  {icon:modelIcon,title:'Building models',note:'Complete starting definitions'},
  {icon:designIcon,title:varied?'Physical designs':method==='grid'?'Finite combinations':'Explicit alternatives',note:varied?'Choices sampled within a design':'Declared inputs stay together'},
  {icon:climateIcon,title:'Weather',note:'Assigned to the same designs'},
  {icon:engineIcon,title:'Engines',note:'Paired on common inputs'},
 ].map((item,i)=><div className="nb-diagram-step" key={item.title}><img src={item.icon} alt=""/><strong>{item.title}</strong><span>{item.note}</span>{i<3&&<ArrowRight size={15} aria-hidden="true"/>}</div>)}</div><figcaption>Conceptual design flow. Realized cases are created by Workflows during owner preparation.</figcaption></figure>;
}
