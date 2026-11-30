// SPDX-License-Identifier: MIT
import type { Scene } from 'epsm_viewer';
import type { JsonRecord } from '../domain/studyJourney';

export type BuildingShape = 'rectangle'|'l-shape'|'u-shape'|'t-shape'|'h-shape'|'courtyard'|'multipart';
export type BuildingRoof = 'flat'|'mono_pitch'|'gable'|'hip';
export interface BuildingField { key:string; label:string; unit:string; default:number; min:number; max:number; step:number }
export interface BuildingAuthoringRequest {
 shape:BuildingShape; dimensions:Record<string,number>; roof:{shape:BuildingRoof;pitchDeg?:number|null;directionDeg?:number|null};
 id?:string; name?:string; group?:string|null; subject?:JsonRecord;
 partRoofs?:boolean;
}
export interface BuildingShapeDescriptor { id:BuildingShape;label:string;description:string;fields:BuildingField[];defaultRequest:BuildingAuthoringRequest;sceneUrl:string;subjectUrl:string }
export interface BuildingRoofDescriptor { id:BuildingRoof;label:string;description:string;qualification:string;topology:string;pitchDefault:number|null;direction:boolean;sceneUrl?:string }
export interface BuildingAuthoringCatalogue { format:'epsm-studio-building-authoring/1';commonFields:BuildingField[];shapes:BuildingShapeDescriptor[];roofs:BuildingRoofDescriptor[];qualifications:string[];provenance?:JsonRecord }
export interface BuildingAuthoringResult {
 ok:true;format:string;subject:JsonRecord;scene:Scene;request:BuildingAuthoringRequest|null;
 qualifications:string[];summary:Record<string,unknown>;owner:JsonRecord;editable?:boolean;label?:string;
}
export interface BuildingModelPresentation { request:BuildingAuthoringRequest;label:string;owner:JsonRecord }
export class OwnerBuildingError extends Error {
 constructor(message:string,public readonly status:number,public readonly code?:string){super(message);this.name='OwnerBuildingError';}
}
export function shapeLabel(shape:BuildingShape):string { return ({rectangle:'Rectangle','l-shape':'L-shape','u-shape':'U-shape','t-shape':'T-shape','h-shape':'H-shape',courtyard:'Courtyard',multipart:'Multipart'})[shape]; }

// Limit local interpreter work across all model cards. A student's active form
// goes ahead of queued inspections; abandoned forms never start owner work.
let activeRequests=0;
const pendingRequests:Array<{start:()=>void}>=[];
function drainOwnerRequests(){while(activeRequests<2&&pendingRequests.length)pendingRequests.shift()!.start();}
function scheduleOwnerRequest<T>(task:()=>Promise<T>,signal:AbortSignal|undefined,priority:boolean):Promise<T>{
 return new Promise((resolve,reject)=>{
  const aborted=()=>new DOMException('The building preview was cancelled.','AbortError');
  if(signal?.aborted){reject(aborted());return;}
  const cancel=()=>{const index=pendingRequests.indexOf(entry);if(index>=0)pendingRequests.splice(index,1);reject(aborted());};
  const entry={start:()=>{signal?.removeEventListener('abort',cancel);activeRequests+=1;void task().then(resolve,reject).finally(()=>{activeRequests-=1;drainOwnerRequests();});}};
  signal?.addEventListener('abort',cancel,{once:true});
  if(priority)pendingRequests.unshift(entry);else pendingRequests.push(entry);
  drainOwnerRequests();
 });
}

/** A prototype transport to public owner geometry authoring, never an engine. */
export async function requestOwnerBuilding(input:BuildingAuthoringRequest|{operation:'inspect';subject:JsonRecord},signal?:AbortSignal):Promise<BuildingAuthoringResult>{
 return scheduleOwnerRequest(async()=>{
 const response=await fetch('/__notebook/building-author',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal});
 let result:unknown;try{result=await response.json();}catch{throw new Error('The local building authoring service is unavailable. Your applied building is unchanged.');}
 if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('The building authoring service returned an invalid response. Your applied building is unchanged.');
 const record=result as Record<string,unknown>;
 if(!response.ok||record.ok!==true)throw new OwnerBuildingError(typeof record.error==='string'?record.error:'The geometry owner could not create this building.',response.status,typeof record.code==='string'?record.code:undefined);
 if(record.format!=='epsm-studio-building-authoring/1'||!record.subject||typeof record.subject!=='object'||Array.isArray(record.subject)||!record.scene||typeof record.scene!=='object'||(record.scene as Record<string,unknown>).schema!=='epsm.scene/1'||!Array.isArray(record.qualifications))throw new Error('The authoring service returned an incomplete owner response.');
 return result as BuildingAuthoringResult;
 },signal,!('operation' in input));
}
