// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import type { Scene } from 'epsm_viewer';
import type { JsonRecord, StudyDocument } from '../domain/studyJourney';
import { Notice } from '../components/UI';
import type { NotebookAdapter } from './adapter';
import { asList, asRecord, patchWorkflow, removeInput, type NotebookEditor, type NotebookStudy } from './model';
import { BuildingPreview } from './BuildingPreview';
import { NotebookBuildingVariants } from './NotebookBuildingVariants';
import { shapeLabel, type BuildingAuthoringCatalogue, type BuildingAuthoringRequest, type BuildingAuthoringResult, type BuildingField, type BuildingRoof, type BuildingShape } from './buildingAuthoring';
import './notebook-buildings.css';

interface FormState { id:string; name:string; group:string; shape:BuildingShape; dimensions:Record<string,string>; roof:BuildingRoof; pitch:string; direction:string; editing:boolean }
type Apply = (spec:StudyDocument,editor:NotebookEditor)=>void;
const bufferKey=(id:string)=>`building-authoring:${id}`;
const fieldLabel=(field:BuildingField)=>`${field.label}${field.unit?` (${field.unit==='°'?'deg':field.unit})`:''}`;
function initialForm(request:BuildingAuthoringRequest,id:string,name:string,editing=false):FormState {
 return {id,name,group:request.group??'',shape:request.shape,dimensions:Object.fromEntries(Object.entries(request.dimensions).map(([key,value])=>[key,String(value)])),roof:request.roof.shape,pitch:String(request.roof.pitchDeg??25),direction:request.roof.directionDeg==null?'':String(request.roof.directionDeg),editing};
}
function recover(editor:NotebookEditor,id:string):FormState|null {
 try { const source=editor.buffers[bufferKey(id)];if(!source)return null;const value=JSON.parse(source.text) as FormState;return value.id===id&&typeof value.name==='string'&&typeof value.dimensions==='object'?value:null; }catch{return null;}
}

function AppliedBuilding({subject,presentation,client,onEdit,onRemove,onGroup,locked,canRemove}:{subject:JsonRecord;presentation?:NotebookEditor['buildingModels'];client:NotebookAdapter;onEdit:(request:BuildingAuthoringRequest)=>void;onRemove:()=>void;onGroup:(group:string)=>void;locked:boolean;canRemove:boolean}) {
 const [result,setResult]=useState<BuildingAuthoringResult|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const source=JSON.stringify(subject),id=String(subject.id),saved=presentation?.[id];
 useEffect(()=>{const controller=new AbortController();setResult(null);setError('');void client.inspectBuilding(JSON.parse(source) as JsonRecord,controller.signal).then(value=>{if(!controller.signal.aborted)setResult(value);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:String(e));});return()=>controller.abort();},[source,client,retry]);
 const request=result?.request;const label=saved?.label||result?.label||id;
 return <article className="nb-model-card">
  <div className="nb-model-drawing"><BuildingPreview scene={result?.scene??null} compact caption={label} loading={!result&&!error}/></div>
  <div className="nb-model-description"><p className="eyebrow">{request?shapeLabel(request.shape):'OWNER BUILDING'}</p><h3>{label}</h3>
   {request?<p>{request.dimensions.lengthM} × {request.dimensions.widthM} m · {request.dimensions.storeys} storeys · {({flat:'Flat',mono_pitch:'Mono-pitch',gable:'Gable',hip:'Hip'})[request.roof.shape]} roof</p>:<p>{error?'Preview needs attention.':'Complete building definition · owner geometry'}</p>}
   {!locked&&<div className="nb-model-actions"><button className="pc-button" disabled={!request} aria-label={`Edit building ${id}`} onClick={()=>request&&onEdit(request)}><Pencil size={12}/>Edit dimensions & roof</button><button className="pc-button" disabled={!canRemove} onClick={onRemove}>Remove</button></div>}
   {error&&<><p className="nb-error" role="alert">{error}</p><button className="pc-button" onClick={()=>setRetry(value=>value+1)}><RefreshCw size={12}/>Retry preview</button></>}
   {result?.editable===false&&!locked&&<p className="nb-caption">This imported geometry has details outside this picker. Its complete owner definition is retained; import an updated owner model to change it.</p>}
   <details className="nb-model-details"><summary>Definition & sharing</summary>{!locked&&<label className="nb-field">Sharing group<input aria-label={`Sharing group for ${id}`} defaultValue={String(subject.group??'')} onBlur={e=>onGroup(e.target.value)}/></label>}<p className="nb-caption">Subject identity: {id}</p><pre>{JSON.stringify(subject,null,2)}</pre></details>
  </div>
 </article>;
}

export function NotebookBuildings({study,client,onApply,onBuffer,onCustomize}:{study:NotebookStudy;client:NotebookAdapter;onApply:Apply;onBuffer:(editor:NotebookEditor)=>void;onCustomize:()=>Promise<void>}) {
 const [catalogue,setCatalogue]=useState<BuildingAuthoringCatalogue|null>(null),[scenes,setScenes]=useState<Record<string,Scene>>({}),[issue,setIssue]=useState(''),[form,setForm]=useState<FormState|null>(null),[candidate,setCandidate]=useState<{key:string;result:BuildingAuthoringResult}|null>(null),[previewError,setPreviewError]=useState(''),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0),[copying,setCopying]=useState(false);
 const [variantsOpen,setVariantsOpen]=useState(false);
 const generation=useRef(0);const locked=study.presetId==='training-data';const subjects=asList(study.spec.workflow.subjects).map(asRecord);
 useEffect(()=>{let live=true;void client.buildingCatalogue().then(async data=>{if(!live)return;setCatalogue(data);const urls=[...data.shapes,...data.roofs].flatMap(item=>item.sceneUrl?[item.sceneUrl]:[]);const results=await Promise.allSettled(urls.map(async url=>{const response=await fetch(url);if(!response.ok)throw new Error('Drawing unavailable');return [url,await response.json() as Scene] as const;}));if(live)setScenes(Object.fromEntries(results.flatMap(result=>result.status==='fulfilled'?[result.value]:[])));}).catch(e=>{if(live)setIssue(String(e));});return()=>{live=false;};},[client]);
 const shape=catalogue?.shapes.find(item=>item.id===form?.shape);const roof=catalogue?.roofs.find(item=>item.id===form?.roof);
 const fields=useMemo(()=>catalogue&&shape?[...catalogue.commonFields,...shape.fields]:[],[catalogue,shape]);
 const baseSubject=form?.editing?subjects.find(subject=>subject.id===form.id):undefined;
 const request=useMemo(()=>{
  if(!form||!fields.length||!form.name.trim())return null;
  const dimensions:Record<string,number>={};for(const field of fields){const text=form.dimensions[field.key];if(text===undefined||!text.trim()||!Number.isFinite(Number(text)))return null;dimensions[field.key]=Number(text);}
  if(form.roof!=='flat'&&(!form.pitch.trim()||!Number.isFinite(Number(form.pitch))))return null;
  if(form.direction.trim()&&!Number.isFinite(Number(form.direction)))return null;
  return {id:form.id,name:form.name.trim(),group:form.group.trim()||null,shape:form.shape,dimensions,roof:{shape:form.roof,...(form.roof==='flat'?{}:{pitchDeg:Number(form.pitch),...(roof?.direction&&form.direction.trim()?{directionDeg:Number(form.direction)}:{})})},...(baseSubject?{subject:baseSubject}:{})} satisfies BuildingAuthoringRequest;
 },[form,fields,roof,JSON.stringify(baseSubject)]);
 const requestKey=request?JSON.stringify(request):'';
 useEffect(()=>{const token=++generation.current;const controller=new AbortController();setCandidate(null);setPreviewError('');setLoading(Boolean(requestKey));if(!requestKey)return;const timer=setTimeout(()=>{void client.authorBuilding(JSON.parse(requestKey) as BuildingAuthoringRequest,controller.signal).then(result=>{if(token===generation.current){setCandidate({key:requestKey,result});setLoading(false);}}).catch(e=>{if(!controller.signal.aborted&&token===generation.current){setPreviewError(e instanceof Error?e.message:String(e));setLoading(false);}});},350);return()=>{clearTimeout(timer);controller.abort();};},[requestKey,client,retry]);
 function update(value:FormState){setForm(value);onBuffer({...study.editor,buffers:{...study.editor.buffers,[bufferKey(value.id)]:{text:JSON.stringify(value),source:'building-picker',label:`Building geometry: ${value.name||'new building'}`,chapter:'buildings'}}});}
 function openNew(){if(!catalogue)return;setVariantsOpen(false);const pending=Object.keys(study.editor.buffers).find(key=>key.startsWith('building-authoring:')&&!subjects.some(subject=>bufferKey(String(subject.id))===key));const recovered=pending?recover(study.editor,pending.slice('building-authoring:'.length)):null;setForm(recovered??initialForm(catalogue.shapes[0].defaultRequest,`building-${crypto.randomUUID()}`,'Rectangle building'));}
 function openExisting(subject:JsonRecord,actual:BuildingAuthoringRequest){setVariantsOpen(false);setForm(recover(study.editor,String(subject.id))??initialForm({...actual,group:typeof subject.group==='string'?subject.group:null},String(subject.id),study.editor.buildingModels?.[String(subject.id)]?.label||actual.name||String(subject.id),true));}
 function changeShape(id:BuildingShape){if(!form||!catalogue)return;const descriptor=catalogue.shapes.find(item=>item.id===id)!;const common=Object.fromEntries(catalogue.commonFields.map(field=>[field.key,form.dimensions[field.key]??String(field.default)]));update({...form,shape:id,dimensions:{...Object.fromEntries(Object.entries(descriptor.defaultRequest.dimensions).map(([key,value])=>[key,String(value)])),...common},name:form.name===`${shapeLabel(form.shape)} building`?`${shapeLabel(id)} building`:form.name});}
 function discard(){if(!form)return;const buffers={...study.editor.buffers};delete buffers[bufferKey(form.id)];onBuffer({...study.editor,buffers});setForm(null);setCandidate(null);}
 function remove(id:string){const buffers={...study.editor.buffers};delete buffers[bufferKey(id)];const buildingModels={...study.editor.buildingModels};delete buildingModels[id];if(form?.id===id)setForm(null);onApply(patchWorkflow(study.spec,{subjects:subjects.filter(item=>item.id!==id)}),{...study.editor,buffers,buildingModels});}
 function apply(){if(!form||!candidate||candidate.key!==requestKey||!candidate.result.request)return;const result=candidate.result;const nextSubjects=form.editing?subjects.map(subject=>subject.id===form.id?result.subject:subject):[...subjects,result.subject];const buffers={...study.editor.buffers};delete buffers[bufferKey(form.id)];onApply(patchWorkflow(study.spec,{subjects:nextSubjects}),{...study.editor,buffers,buildingModels:{...study.editor.buildingModels,[form.id]:{request:result.request!,label:form.name.trim(),owner:result.owner}}});setForm(null);setCandidate(null);}
 return <div className="nb-building-authoring">
  <p className="nb-lead">Choose the footprint. Set its dimensions. Give it a roof.</p>
  {locked&&<div className="nb-training-geometry"><div><p className="eyebrow">ORIGINAL TRAINING PRESET</p><h3>Three starting models, preserved.</h3><p>Rectangle, L-shape and U-shape retain their supplied geometry, packages and protocol. Explore other forms in a separate copy.</p></div><button className="pc-button" disabled={copying} onClick={()=>{setCopying(true);void onCustomize().catch(e=>{setIssue(String(e));setCopying(false);});}}><Copy size={13}/>Customize a copy</button></div>}
  {!locked&&<div className="nb-model-heading"><h3>Study buildings</h3><div className="nb-model-actions">{['grid','lhs','monte_carlo'].includes(String(asRecord(study.spec.workflow.sampling).method))&&<button className="pc-button pc-button--primary" disabled={!catalogue} onClick={()=>{setForm(null);setVariantsOpen(true);}}><Plus size={14}/>Footprint & roof variants</button>}<button className="pc-button" onClick={openNew} disabled={!catalogue}><Plus size={14}/>Create building model</button></div></div>}
  {issue&&<Notice tone="danger">{issue}</Notice>}
  {!locked&&study.editor.geometryVariants&&<div className="nb-training-geometry"><div><p className="eyebrow">APPLIED GEOMETRY CHOICES</p><h3>Footprints × roofs · {study.editor.geometryVariants.targetId}</h3><p>{study.editor.geometryVariants.labels.join(' · ')}</p><p>Compatible pairs form one complete geometry input. Review uses the existing study method.</p></div><div className="nb-model-actions"><button className="pc-button" onClick={()=>{setForm(null);setVariantsOpen(true);}}>Edit geometry choices</button><button className="pc-button" onClick={()=>{const editor={...study.editor};delete editor.geometryVariants;const buffers={...editor.buffers};delete buffers['building-variants:setup'];editor.buffers=buffers;onApply(removeInput(study.spec,'geometry.parts'),editor);setVariantsOpen(false);}}>Remove geometry choices</button></div></div>}
  {!locked&&variantsOpen&&catalogue&&<NotebookBuildingVariants study={study} catalogue={catalogue} scenes={scenes} client={client} onApply={(spec,editor)=>{if(editor.geometryVariants)editor.geometryVariants.sourceChoices=JSON.stringify(asRecord(asList(spec.workflow.parameters).find(value=>asRecord(value).binding==='geometry.parts')).choices);onApply(spec,editor);}} onBuffer={onBuffer} onClose={()=>setVariantsOpen(false)}/>}

  {!locked&&form&&catalogue&&<section className="nb-building-builder" aria-label="Building model editor">
   <header className="nb-builder-heading"><div><p className="eyebrow">{form.editing?'EDIT STARTING MODEL':'NEW STARTING MODEL'}</p><h3>Shape, dimensions & roof</h3></div><button className="pc-button" aria-label="Close building editor" onClick={()=>setForm(null)}><X size={15}/></button></header>
   <label className="nb-field">Building name<input aria-label="Building name" value={form.name} onChange={e=>update({...form,name:e.target.value})}/></label>
   <h4 className="nb-builder-label">01 / Footprint shape</h4>
   <div className="nb-shape-choices" role="group" aria-label="Footprint shape">{catalogue.shapes.map(item=><button key={item.id} aria-label={shapeLabel(item.id)} aria-pressed={form.shape===item.id} onClick={()=>changeShape(item.id)}><BuildingPreview scene={scenes[item.sceneUrl]??null} caption={shapeLabel(item.id)} compact loading={!scenes[item.sceneUrl]}/><span>{shapeLabel(item.id)}</span></button>)}</div>
   <p className="nb-caption nb-shape-description">{shape?.description}</p>
   <h4 className="nb-builder-label">02 / Dimensions</h4>
   <div className="nb-building-dimensions">{fields.map(field=><label key={field.key} className="nb-field">{fieldLabel(field)}<input aria-label={fieldLabel(field)} type="number" value={form.dimensions[field.key]??''} min={field.min} max={field.max} step={field.step} onChange={e=>update({...form,dimensions:{...form.dimensions,[field.key]:e.target.value}})}/></label>)}</div>
   <h4 className="nb-builder-label">03 / Roof form</h4>
   <div className="nb-roof-choices" role="group" aria-label="Roof form">{catalogue.roofs.map(item=><button key={item.id} aria-label={item.label} aria-pressed={form.roof===item.id} onClick={()=>update({...form,roof:item.id})}><BuildingPreview scene={scenes[item.sceneUrl??'']??null} caption={`${item.label} roof`} compact loading={!scenes[item.sceneUrl??'']}/><span>{item.label}</span></button>)}</div>
   <p className="nb-caption nb-shape-description">{roof?.description}</p>
   {form.roof!=='flat'&&<><div className="nb-fields"><label className="nb-field">Roof pitch (deg)<input aria-label="Roof pitch (deg)" type="number" min="1" max="75" step="1" value={form.pitch} onChange={e=>update({...form,pitch:e.target.value})}/></label>{roof?.direction&&<label className="nb-field">Roof direction (deg)<input aria-label="Roof direction (deg)" type="number" min="0" max="359.9" step="1" placeholder="Owner default" value={form.direction} onChange={e=>update({...form,direction:e.target.value})}/></label>}</div><p className="nb-caption">{roof?.qualification}</p></>}
   <BuildingPreview scene={candidate?.key===requestKey?candidate.result.scene:null} caption={`${form.name||shapeLabel(form.shape)} · ${roof?.label??''} roof`} loading={loading} error={previewError}/>
   {!request&&<p className="nb-caption" role="status">Complete the name and numeric dimensions to preview this building. Your incomplete fields are saved separately.</p>}
   {previewError&&<button className="pc-button" onClick={()=>setRetry(value=>value+1)}><RefreshCw size={13}/>Retry owner preview</button>}
   <details className="nb-details"><summary>Sharing, applicability & owner definition</summary><label className="nb-field">Sharing group<input aria-label="Building sharing group" value={form.group} onChange={e=>update({...form,group:e.target.value})}/></label><p>A shared group controls how per-group study inputs are coupled. It does not merge physical buildings.</p>{candidate?.result.qualifications.map((text,index)=><p key={index}>{text}</p>)}<p>Existing area, storey, height and orientation ranges may override these starting dimensions during owner preparation. Review Inputs & changes when changing the experiment.</p>{candidate&&<pre>{JSON.stringify(candidate.result.subject,null,2)}</pre>}</details>
   <div className="nb-builder-footer"><button className="pc-button" onClick={discard}>Discard changes</button><span>Applied only after the owner returns a complete building.</span><button className="pc-button pc-button--primary" disabled={!candidate||candidate.key!==requestKey||loading||!request} onClick={apply}><Plus size={13}/>{form.editing?'Apply building changes':'Add building'}</button></div>
  </section>}
  <div className="nb-model-list">{subjects.map(subject=><AppliedBuilding key={String(subject.id)} subject={subject} presentation={study.editor.buildingModels} client={client} locked={locked} canRemove={subjects.length>1} onEdit={request=>openExisting(subject,request)} onRemove={()=>remove(String(subject.id))} onGroup={group=>onApply(patchWorkflow(study.spec,{subjects:subjects.map(item=>item.id===subject.id?{...item,group:group||null}:item)}),study.editor)}/>)}</div>
  <details className="nb-details"><summary>What travels with this model?</summary><p>The complete owner Building retains fabric, operation and airflow definitions. The picker changes geometry through the public owner API. Pitched roofs use a cold attic. Courtyard ground settings, multipart inputs and engine compatibility still require owner readiness checks.</p><p>Shape names and saved editor fields are presentation state. Downloaded studies contain the complete owner documents. Import additional geometry in Review when it is outside these seven forms.</p></details>
 </div>;
}
