# Teacher guide

This guide is for teachers who use EPSM Studio in a course. Students use the
[student guide](student-guide.md), which walks through one study from a drawn
building to downloaded results.

## What Studio is for

Studio lets students ask energy questions about buildings without writing
code: draw a building or pick one on a map, compare versions of it (their own
wall, air tightness, orientation, window properties), vary inputs over a
range, or test how uncertain inputs spread the result. The EPSM packages do
all the modelling, the same packages researchers use from Python. Two engines
calculate every case: EPSM RC, a fast simplified hourly model
(ISO 52016-1), and EnergyPlus, a detailed whole-building simulation.

## Setting up a course assignment

Studio has no course or class objects: every student works in their own
account, and nobody else, teachers included, can see their projects. A course
assignment is therefore a brief that every student follows in their own
workspace. A brief that works well names:

- **The building.** Either "draw a building with these dimensions, type and
  year" on a hypothetical site (the same starting point for everyone), or a
  real site the students pick on the map.
- **The question.** For example: "How much does 200 mm of extra wall
  insulation lower the heating demand of a 1980 apartment block, and how does
  that compare with changing the windows?"
- **The study type.** *Compare versions* for a few chosen alternatives, *Vary
  inputs over a range* for "which input matters most", *Test uncertain inputs*
  for "how sure are we".
- **The weather year**, so that results are comparable between students.
- **What to hand in.** The study bundle (Download step) holds the whole study
  set-up in one file. The results CSV holds the numbers. Ask for both, plus the
  student's own reading of the results.

Try the brief yourself first, with your own account. Studio checks every input
as students enter it, but a brief that asks for something Studio can't do
(an output an engine doesn't calculate, a construction from another building
type) is easier to fix before the course starts.

### Students' own constructions

In the Material Database, students copy a construction and change its layers
(thickness, or a different material) or make a new material. EPSM Data checks
every value and gives the new U-value straight away. A saved construction is
the whole construction set of the building type and age it was copied from,
with the student's one change. Remind students to copy from the same type and
age as their building; otherwise the study changes more than the one part they
edited.

### Limits per student

Each student can have two runs going at a time, and a run can have up to 500
cases (building × version × engine). A case is stopped after an hour. A small
Compare study (one building, a few versions, both engines) finishes in a
minute or two; a range study with hundreds of samples takes longer, and many
students starting large studies at once share the same workers. Keep course
studies small, or ask the Studio administrators ahead of a large class.

## The teaching example

Each epsm_studies release includes a worked example,
`epsm-studies-teaching-example-renovation-paired-<version>.zip`, on the
[epsm_studies releases page](https://github.com/SB-Chalmers/epsm_studies/releases).
It holds a finished, checked study of one synthetic teaching building in
Gothenburg 2023 weather: the building as it is, with replacement windows, and
with windows plus wall insulation, each calculated with both engines (six
evaluations, 8,760 hours each).

Use it to show what a complete study looks like before students start their
own, or as a reference to compare their results with. `downloads/summary.csv`
has the annual numbers, `downloads/hourly-heating.csv` the hourly heating of
every evaluation, and `downloads/README.txt` explains the rest. Annual space
heating demand in the 0.6.0 example:

| Version | EPSM RC (kWh) | EnergyPlus (kWh) |
| --- | --- | --- |
| As it is | 89,496 | 74,991 |
| Replacement windows | 80,483 | 66,945 |
| Windows and wall insulation | 31,535 | 27,200 |

These are retained results from an earlier version of the packages
(October 2026). RC's ground model has changed since, so a fresh run would give
different RC numbers; the validation page below has the current agreement.
The example is still useful for what it shows: both engines rank the three
versions the same way and agree on the size of each step much better than on
the absolute level.

## What the results mean, and where they stop

Make sure students read results as model results:

- **Compare within an engine.** The difference between two versions in one
  engine is what the change does in that model. The difference between RC and
  EnergyPlus shows how much two models of the same building disagree; it does
  not say which one is right.
- **A typical building, not a real one.** Constructions, heating systems and
  use come from the EPSM Data archetype for the building type and age. A real
  building of that age can differ a lot.
- **What is included.** Space heating demand, and delivered energy for space
  heating and ventilation fans. Domestic hot water, household electricity and
  latent cooling are not simulated. An output that an engine can't calculate
  shows as *Not available*, never as zero.
- **One weather year.** A single measured year can be warmer or colder than
  usual; typical years hide a wide spread between years.

[How the results were checked](https://github.com/SB-Chalmers/epsm/blob/dev/docs/validation.md)
summarises the evidence: RC against EnergyPlus, EnergyPlus against the ASHRAE
140 test cases, the weather files against long SMHI records, and the archetype
catalogue against energy performance certificates. It also says where that
evidence stops. It is worth assigning as reading alongside the first study.

## Help and feedback

Report problems and wishes as issues in
[epsm_studio](https://github.com/SB-Chalmers/epsm_studio/issues). Include the
study bundle if a study behaves unexpectedly.
