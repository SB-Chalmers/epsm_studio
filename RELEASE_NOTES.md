# Release notes

## Unreleased

Studio now saves work on a server and runs studies with the EPSM packages.

- **The catalogue is open to other programs.** Anyone can read EPSM Data's
  archetypes, constructions, materials, operating schedules, ventilation systems
  and renovation packages from the server without signing in, for reading only.
  `/api/constructions/` and `/api/materials/` answer as the old EPSM did, now
  with the new catalogue. See [the open catalogue API](docs/catalogue-api.md)
  (#229).
- **Names that say what things are.** Walls, floors, roofs and materials in the
  Material Database have their own descriptive names from EPSM Data
  (epsm_data#231).
- **Building shapes and roofs.** Drawing your own building starts from a
  rectangle, L, U, T or H shape or a courtyard block, sized in metres, and every
  building can have a flat, mono-pitch, gable or hip roof with its pitch and
  direction. Courtyards show on the map and in 3D, and EPSM Core's footprint
  check reports the roof area and the top of the roof. Studies send the roof as
  the drawn building's `geometry.roof`; a pitched roof sits on an unheated attic
  above the heated storeys (#213, epsm_workflows#134).
  The 3D preview sketches the chosen roof over the building, with gable ends
  and walls rising to meet it (#215).
- **Real buildings on the map.** On a server connected to the EPSM data lake,
  **Select from map** finds the real buildings in the area you draw, with their
  outline, measured height, construction year and use. What the lake doesn't
  know is marked as missing, and the chosen buildings are copied into the
  project. Without a lake, the 12 example buildings now say they are made up
  (#226).
- **Results in Excel.** **Download Excel** on the results step gives one
  workbook: the results table, and a sheet for each hourly result with the hours
  down the first column and one column per building. It replaces the CSV and the
  zip of NumPy files on the page; both addresses stay in the API for scripts
  (#225).
- **The same Chalmers sign-in.** Studio answers on the addresses already
  registered for epsm.chalmers.se (`/saml/`), identifies people by `subject-id`,
  and signs with SHA-256, so the switch from the old deployment needs no new
  registration (#223).
- On a phone, the 3D preview's controls sit under the model instead of beside
  it, so the model uses the full width (#216).
- **Your own operating programmes.** Copy a building use's programme, change
  its values and drag its hours for a weekday, a Saturday and a Sunday. EPSM
  Core builds and checks the operation and adds up its year; programmes are
  saved with your account and a Compare study compares them as versions on the
  workflow `operation` binding (#196).
- **Add, remove and reorder layers.** The construction editor can add a
  layer of any catalogue material or a new one, take a layer out and move
  layers outwards or inwards, with undo. EPSM Data rebuilds and checks the
  building part after every step (#194).
- **Operating schedules.** A new Material Database view draws how people,
  equipment, lighting, hot water and ventilation run through a day, a week
  and a year for a multi-family building, a single-family house, an office and
  a school, with the values they scale. The hours are EPSM Core's own, written
  from the pinned packages by `scripts/export_operating_schedules.py` and
  checked in CI (#192).
- **Drawn constructions and building types.** In the Material Database every
  construction is drawn as a cross-section to scale, hatched by material:
  hover over a layer to read it, click it to open its material. Each building
  type is drawn as a building with every part coloured by its U-value, next to
  a drawn card for each part, and the construction editor redraws the section
  as you change layers (#190).
- **Run limit and Vera guide.** A run takes up to 200 cases by default
  (`STUDIO_MAX_CASES_PER_RUN`). A bigger study is refused before any case runs,
  with a message that links the new [Vera guide](docs/vera-guide.md).
  `manage.py run_limit <account> --set N` gives one account its own limit
  (#198, #199).
- **Lighting in homes.** Residential programmes show lighting at 0 W/m², with a
  note that Sveby counts lighting in household electricity (#202).
- **What each measure does.** Each renovation measure lists, step by step, what
  it keeps, adds, removes or replaces in the building, and a package lists its
  measures' changes in order (#206).
- **Thumbnails and drawings.** The Material Database opens in a Cards view with a
  thumbnail for every record and a wider detail panel. Equipment measures such as
  heat pumps, ventilation units, PV and fittings have small isometric drawings
  (#209, #211).
- **Weather cache on the server.** Workers cache SMHI downloads in
  `STUDIO_WEATHER_CACHE` (by default under the runs volume, left out of backups).
  Before, every run with SMHI weather failed with a permission error in the
  worker image (#204).
- **Sign-in and saved work.** Sign in with your organisation's SAML identity.
  Projects, studies and display settings are saved with your account on the
  Studio server (#93, #94, #95).
- **Study journey.** Start a study with one choice and follow a short notebook:
  buildings, weather, simulation engines, versions and varied inputs for Compare
  and Explore studies. Download the study as a bundle at any point
  (#51, #52, #54, #82, #98, #104, #105).
- **Runs and results.** A study runs on workers through EPSM Workflows. The study
  notebook shows each run's status and results. Results download as CSV
  (delivered energy in kWh per year) or as the saved evaluation bundles. Failed
  and unfinished cases can be retried (#96, #100).
- **Guides and accessibility.** A [student guide](docs/student-guide.md) and a
  [teacher guide](docs/teacher-guide.md). Results name each version ("As it is",
  the construction's name or the input value) instead of an internal ID. An
  automated accessibility check runs on every journey page, and a full-journey
  test runs after each deploy (#128, #135, #136, #137).
- **Energy class.** Name the site's municipality on the project page, and each
  case in Run and results shows Boverket's energy class (A to G, the rules from
  1 October 2026) and its energy performance number, from EPSM. The CSV has both
  too. It is an estimate: cooling and lighting in shared spaces are not modelled,
  and hot water is taken as heated by the same system as the space heating, as the
  note beside the class says (#24, #149).
- **Footprint check.** On the Buildings page, EPSM Core checks the footprint
  you draw as you edit it and shows its footprint area, floor area and volume,
  or Core's reason for refusing the outline. An outline Core accepts is one a
  study can run (#55).
- **Worker image.** EnergyPlus 24.2 is now part of the worker image (#129). It is the
  official re-release of 24.2.0 (build 94a887817b), the build every EPSM package uses (#187).
- **Many students at once.** Long runs take turns with waiting runs every
  2 minutes (`STUDIO_RUN_SLICE_SECONDS`), oversized studies are refused before
  they are prepared, progress is saved per case, and run files are deleted with
  their project. `manage.py classroom_load` simulates a class; worker sizing is
  in the cutover runbook, and `STUDIO_WORKERS` sets the number of worker
  containers (#140).
- **Demo mode.** The frontend still runs on its own with example data saved in
  the browser. It no longer simulates runs (#77, #85).
- **Delivery.** Frontend, backend and worker images are published to ghcr.io on
  release tags. Server compose files, a deploy script, a smoke test and runbooks
  for install, upgrade, cutover and rollback are in `deploy/` and
  `docs/deployment/` (#83, #101, #102, #109, #111).
- **Wording.** Plain language across Studio, and Material Database values shown
  with labels and units (#79, #80).
- **Material Database paging and phone layout.** Lists show 25 records a page, the selected record stays in view on desktop, and on a phone rows are stacked cards, tabs scroll sideways and the record has one close control (#159, #160).
- **Clearer results and overview.** The energy class column appears only when a class was worked out; the server-mode project overview says work is saved with the account and includes running the study (#157, #158).
- **More of EPSM Data in the Material Database.** Building types by era and
  state with their constructions and U-values, the renovation packages with
  their steps, and each material's Boverket climate record (#152).
- **New project note.** The new project page says a project is saved with your account on the server, and in this browser only in the demo (#174).
- **What a study still needs.** The step list marks each step as done or as
  needing something. Download and Run and results list what is missing, each
  with a link to its step, and Run study waits until nothing is (#161).
- **Reference data in the Material Database.** A read-only **Reference data**
  tab shows EPSM Data's operating profiles, ventilation and heating templates,
  the renovation cost model (in SEK at 2024 prices, without VAT) and cost index,
  service lives, end-of-life factors, energy carrier scenarios and Boverket's
  energy-class rules, each with its sources (#168).
- **Compare renovation packages.** A new Compare study runs each building as it
  is and with EPSM Data's packages, the student's own measures or a renovation
  in stages, and shows energy, climate impact, cost and payback (#151).
- **Server day rehearsed.** The cutover runbook was run end to end with SAML
  sign-in and real runs, and now starts with a copy-paste checklist of every
  command for the VM. The rehearsal fixed the frontend image build, made the
  SAML key readable by the containers and added the SAML metadata to the smoke
  test. Release verification builds all three images. To rehearse on your own
  machine, see docs/deployment/rehearsal.md (#178).
- **Teaching example.** **Open the teaching example** on Home, or the link
  `/examples/renovation-packages` that a teacher shares, makes a project with a
  1980 apartment block in Gothenburg and a package comparison already set up,
  and opens it ready to run. Opening it again goes back to the same example. A
  signed-out student comes back to the link after signing in (#181).
- **Guides brought up to date.** The student and teacher guides cover the
  teaching example, comparing renovation packages, Reference data, the study
  readiness marks, the municipality picked from the site and the energy class
  with its hot-water assumption, with fresh screenshots (#180). The journey
  tests now delete what they made on an HTTPS server too; before, Django's
  Referer check refused the delete silently (#183).
- **Second accessibility pass.** On a phone, result cards no longer cut off
  their right-hand column; each package's *Its measures* link names its
  package for screen readers; a finished package run says every package ran
  (#185).

## 0.3.0 and earlier

Earlier versions were frontend prototypes. Their notes are on the
[GitHub releases](https://github.com/SB-Chalmers/epsm_studio/releases).
