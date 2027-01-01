# How Studio works

Studio is a web app for setting up building energy studies and running them with
the EPSM packages. It has three parts, each shipped as a container image
([images](images.md)):

| Part | Code | What it does |
| --- | --- | --- |
| Frontend | [frontend/](../frontend/README.md) | React app: projects, buildings, the study journey, runs and results |
| Backend | [backend/](../backend/README.md) | Django API under `/api`: accounts and SAML sign-in, private projects and studies, runs, the constructions students make (with epsm_data), checks of the footprints they draw (with epsm_core) and the [open catalogue API](catalogue-api.md) |
| Worker | [worker/](../worker/Dockerfile) | The backend code plus the pinned EPSM packages, carrying out study runs |

A Caddy proxy serves the frontend and forwards `/api` to the backend. PostgreSQL
holds accounts, projects, studies, runs and the run queue.

## Two modes

The frontend is built in one of two modes. **Demo** (`npm run dev`) keeps
everything in IndexedDB in the browser, with a demonstration sign-in and no
server. **Server** (`VITE_STUDIO_API=server`, the image default) saves to the
backend and signs in through SAML. Only server mode can run studies.

## A study is a package document

A study is an epsm_studies `epsm-study-spec/1` document that wraps an
epsm_workflows `epsm-workflow/1` document. Studio writes only what the student
chose and leaves everything else to the packages:

- **Question**: name and research question.
- **Buildings**: each one a `drawn` subject: footprint in metres, storeys,
  storey height and a `model` (building type, construction year, heating, and
  ventilation or fabric state when known). epsm_workflows assembles it with
  epsm's `ubem_v1` record policy, the same route as Database buildings.
- **Versions or inputs** (Compare and Explore studies): `workflow.parameters` on
  bindings that epsm_workflows registers. Compare lists alternative values;
  Explore gives ranges (Latin hypercube) or likely spreads (Monte Carlo).
- **Weather**: an SMHI measurement year at the project location (`amy_batch`),
  which smhi2epw resolves when the run starts.
- **Engines**: EPSM RC, EnergyPlus or both. The worker image has EnergyPlus 24.2.0,
  the official re-release (build 94a887817b) that every EPSM package uses.
- **Outputs**: `workflow.outputs`, picked from Core's output list. Studio can't
  call Python, so `scripts/export_output_catalogue.py` writes the list to
  `frontend/src/study/output-catalogue.json` from the pinned packages: Core's
  labels, units and resolutions, and whether each engine gives each output.
  The step offers only what every chosen engine can give. Run the script again
  whenever the worker pins change; CI checks the EnergyPlus part.

The student can download the document as a study bundle at any point and open
it in the Python packages.

## The Material Database

The Database tab shows EPSM Data's catalogue export (`epsm-catalogue --export`,
the file EPSM Data attaches to each release) at the worker's epsm_data pin,
kept in `frontend/src/data/epsm-data-catalogue.json`. Studio keeps EPSM Data's
IDs, names and values, and adds only plain names for building parts, measure
types and building-type codes (`frontend/src/data/epsmData.ts`). After changing
the epsm_data pin, run `scripts/update_data_catalogue.py`; CI checks that the
file matches the pin.

It lists materials (with their Boverket climate record, or EPSM Data's reason
for having none), constructions, building types by era and state, single
renovation measures and the ready-made renovation packages with their steps.
The building types' U-values come from EPSM Data itself
(`Archetype.envelope_u_values`): the same script writes them to
`frontend/src/data/epsm-data-u-values.json`, so Studio does not compute them.

On the Buildings page, the footprint editor sends the outline, storeys and
storey height to the backend, where EPSM Core reads and extrudes it
(`backend/footprints/`) the same way Workflows does for a drawn building. The
page shows Core's footprint and floor areas, or Core's own reason for refusing
the outline. The browser demo, without a server, checks only that the outline
is a simple polygon.

Students can also make their own constructions in the Material Database. On a construction,
"Copy and edit" starts from the constructions EPSM Data gives one building type
and state (the same ones a drawn building of that type and age is assembled
with) and changes the layers of that building part: thickness, the material of
a single-material layer, or a new material made on the spot. The backend has
epsm_data at the worker's pin and builds and checks each change with it
(`backend/constructions/`), so Studio adds no physics rules; the browser demo,
without a server, can't make constructions. A saved construction is a whole
construction set (`construction_set_to_dict`). In a Compare study's versions
step, the student picks saved ones, and each is a version on the
`envelope.construction_set` binding. The set is written into the study
document, so it travels in the bundle unchanged.

## A run

1. The student starts a run. The backend copies the study document into a
   `Run` row, so later edits don't change it, and queues it (Procrastinate,
   behind the `RunQueue` interface in `backend/runs/queues.py`).
2. A worker claims the run, calls `WorkflowSpec.resolve_inputs()` (weather and
   buildings), `prepare()` and then runs each case with
   `epsm_workflows.execution`. It records progress and one `RunCase` row per
   case, with its energy summary and evaluation bundle.
   EPSM RC refuses to run without explicit settings, so a study that uses it
   carries `engine_settings.epsm_rc`: RC's own defaults
   (`epsm_rc.engine.DEFAULT_SETTINGS`: unlimited supply airflow, ISO 13370
   ground with the slab-edge loss). The engines step says what that leaves out.
3. The frontend polls the run and shows one row per building, version and engine,
   with one column per output the study records (its value for the year), plus
   the Excel download.

Runs have limits (active runs per account, cases per run, time per case). A
periodic task recovers runs whose worker died. Settings are in
[backend/README.md](../backend/README.md#configuration).

## Deployment

[deploy/compose.yml](../deploy/compose.yml) runs staging and production as
separate compose projects on one server, with no shared state. See
[running Studio on a server](deployment/compose.md) and the
[cutover runbook](deployment/cutover.md).

## Not done yet

- A run with real SMHI weather and the worker image has not completed end to
  end. It needs a published worker image and network access to SMHI.
- Delivered energy stays incomplete for mechanically ventilated buildings until
  record models get fan power (SB-Chalmers/epsm#142).
- The Boverket energy class (#24) is not scoped yet.
