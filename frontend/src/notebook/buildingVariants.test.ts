// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyBuildingVariantChoices } from './buildingVariants';
import type { BuildingAuthoringResult } from './buildingAuthoring';
import type { JsonRecord, StudyDocument } from '../domain/studyJourney';
import { asList, asRecord } from './model';
const source=()=>JSON.parse(readFileSync('public/study-authoring/notebook/studies/training-pilot.study.json','utf8')) as StudyDocument;
function result(shape='rectangle',roof='flat'):BuildingAuthoringResult {
 const subject=JSON.parse(readFileSync(`public/building-authoring/${shape}.subject.json`,'utf8')) as JsonRecord;
 const geometry=asRecord(asRecord(asRecord(subject.building).building).geometry);
 const roofSource=JSON.parse(readFileSync(`public/building-authoring/roof-${roof}.scene.json`,'utf8'));
 const roofSpec=roof==='flat'?{shape:'flat',topology:'compact',pitch_deg:null,direction_deg:null,attic_height_m:null}:{shape:roof,topology:'cold_attic',pitch_deg:30,direction_deg:null,attic_height_m:null};
 geometry.parts=asList(geometry.parts).map(part=>({...asRecord(part),roof:roofSpec}));
 return {ok:true,format:'epsm-studio-building-authoring/1',subject,scene:roofSource,request:null,qualifications:[],summary:{},owner:{}};
}
describe('compatible footprint and roof parameter packages',()=>{
 it('preserves sampling, numeric domains, other subjects and baseline while adding one targeted categorical input',()=>{
  const study=source(),before=JSON.stringify(study);
  const variants=['rectangle','l-shape'].flatMap(shape=>['flat','gable','hip'].map(roof=>result(shape,roof)));
  const next=applyBuildingVariantChoices(study,'rectangle',variants);
  expect(JSON.stringify(study)).toBe(before);
  expect(next.workflow.sampling).toEqual(study.workflow.sampling);
  expect(next.workflow.subjects).toEqual(study.workflow.subjects);
  expect(next.workflow.baseline).toBe(false);
  expect(next.workflow.scenarios).toEqual(study.workflow.scenarios);
  const params=asList(next.workflow.parameters).map(asRecord);
  expect(params.slice(0,-1)).toEqual(study.workflow.parameters);
  expect(params.at(-1)).toMatchObject({binding:'geometry.parts',kind:'categorical',scope:'per_building',selector:{subjects:['rectangle']}});
  expect(asList(params.at(-1)!.choices)).toHaveLength(6);
 });
 it('keeps Monte Carlo categorical rather than inventing an extra evaluation axis',()=>{
  const study=source();asRecord(study.workflow.sampling).method='monte_carlo';
  const next=applyBuildingVariantChoices(study,'rectangle',[result('rectangle','gable')]);
  expect(asRecord(asList(next.workflow.parameters).at(-1))).toMatchObject({distribution:{kind:'categorical',probabilities:null}});
 });
 it('deduplicates identical complete parts and replaces its own previously targeted choices',()=>{
  const first=applyBuildingVariantChoices(source(),'rectangle',[result(),result()]);
  expect(asList(asRecord(asList(first.workflow.parameters).at(-1)).choices)).toHaveLength(1);
  const next=applyBuildingVariantChoices(first,'rectangle',[result('l-shape','hip')]);
  expect(asList(next.workflow.parameters).filter(value=>asRecord(value).binding==='geometry.parts')).toHaveLength(1);
  asRecord(asList(next.workflow.parameters).at(-1)).selector={subjects:['rectangle'],groups:null};
  expect(()=>applyBuildingVariantChoices(next,'rectangle',[result()])).not.toThrow();
 });
 it('does not silently change a fixed study method or accept incomplete roof packages',()=>{
  const fixed=source();asRecord(fixed.workflow.sampling).method='explicit';
  expect(()=>applyBuildingVariantChoices(fixed,'rectangle',[result()])).toThrow(/retains its method/);
  const incomplete=result();asRecord(asList(asRecord(asRecord(asRecord(incomplete.subject.building).building).geometry).parts)[0]).roof=null;
  expect(()=>applyBuildingVariantChoices(source(),'rectangle',[incomplete])).toThrow(/explicit roof/);
 });
 it('makes incompatible multipart shortcuts and overlapping roof bindings explicit',()=>{
  expect(()=>applyBuildingVariantChoices(source(),'rectangle',[result('multipart')])).toThrow(/single-part/);
  const study=source();asRecord(study.workflow.model_inputs)['geometry.roof.pitch_deg']={value:30,selector:{subjects:['rectangle']}};
  expect(()=>applyBuildingVariantChoices(study,'rectangle',[result()])).toThrow(/overlaps/);
 });
 it('does not erase another building selector or reject an unrelated roof input',()=>{
  const other=source();asRecord(other.workflow.model_inputs)['geometry.roof.pitch_deg']={value:30,selector:{subjects:['l-shape']}};
  expect(()=>applyBuildingVariantChoices(other,'rectangle',[result()])).not.toThrow();
  const prior=applyBuildingVariantChoices(source(),'rectangle',[result()]);
  expect(()=>applyBuildingVariantChoices(prior,'l-shape',[result()])).toThrow(/another target/);
 });
});
