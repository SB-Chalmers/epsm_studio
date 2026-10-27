// SPDX-License-Identifier: MIT
import type { Json, JsonRecord, StudyDocument } from '../domain/studyJourney';
import type { BuildingAuthoringResult } from './buildingAuthoring';
import { asList, asRecord, canonicalBinding, editChoices } from './model';

function selects(selector:JsonRecord,subject:JsonRecord):boolean {
 return (!asList(selector.subjects).length||asList(selector.subjects).includes(subject.id!))
  &&(!asList(selector.groups).length||asList(selector.groups).includes(subject.group!));
}

/** Compile owner-authored compatible pairs into one native categorical input.
 * LHS/Monte Carlo sample this package within a design; grid enumerates choices.
 * No scientific sampling, physical compatibility or geometry is computed here. */
export function applyBuildingVariantChoices(spec:StudyDocument,targetId:string,results:BuildingAuthoringResult[]):StudyDocument {
 const subject=asList(spec.workflow.subjects).map(asRecord).find(item=>item.id===targetId);
 if(!subject)throw new Error('Choose an existing target building.');
 const method=asRecord(spec.workflow.sampling).method;
 if(!['lhs','grid','monte_carlo'].includes(String(method)))throw new Error('Geometry choices need Grid, LHS or Monte Carlo. This fixed study retains its method; use an Explore or finite-comparison recipe.');
 if(!results.length)throw new Error('Check at least one compatible footprint and roof pair.');
 const inputs:JsonRecord[]=[...asList(spec.workflow.parameters).map(asRecord),...Object.entries(asRecord(spec.workflow.model_inputs)).map(([binding,value])=>({binding,...asRecord(value)}))];
 const conflicts=inputs.filter(input=>selects(asRecord(input.selector),subject));
 if(conflicts.some(input=>String(input.binding)==='geometry'||String(input.binding).startsWith('geometry.roof')))throw new Error('An existing whole-geometry or shared-roof input overlaps these explicit part roofs. Resolve that input before applying new geometry choices.');
 const prior=inputs.find(input=>input.binding==='geometry.parts');
 if(prior){
  const selector=asRecord(prior.selector), targets=asList(selector.subjects);
  const sameTarget=targets.length===1&&targets[0]===targetId&&Object.entries(selector).every(([key,value])=>key==='subjects'||value===null||Array.isArray(value)&&value.length===0);
  if(!sameTarget)throw new Error('Existing footprint choices use another target or sharing selector. Remove those choices explicitly before replacing them.');
 }
 const choices:Json[]=[];
 for(const result of results){
  const geometry=asRecord(asRecord(asRecord(result.subject.building).building).geometry);
  const parts=asList(geometry.parts);
  if(!parts.length||parts.some(part=>!asRecord(part).roof))throw new Error('Each compatible variant needs complete owner parts with explicit roof definitions. Recheck the geometry choices.');
  if(parts.length>1&&conflicts.some(input=>['geometry.footprint_area_m2','geometry.storeys','geometry.storey_height_m'].includes(canonicalBinding(String(input.binding)))))throw new Error('Multipart variants cannot use the existing single-part area, storey or height inputs. Remove those domains, or omit Multipart from this selection.');
  if(!choices.some(value=>JSON.stringify(value)===JSON.stringify(parts)))choices.push(parts);
 }
 return editChoices(spec,'geometry.parts',choices,{kind:'categorical',unit:'native',scope:'per_building',selector:{subjects:[targetId]}});
}
