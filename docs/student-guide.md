# Student guide

EPSM Studio lets you describe a building, ask a question about its energy use,
and have the EPSM packages calculate the answer. This guide walks through one
study from start to finish: does thicker wall insulation lower the heating
demand of a 1980 apartment block, and by how much?

You need a Chalmers account. Open Studio (your teacher gives you the address)
and sign in with Chalmers.

If your teacher gives you a link to the **teaching example**, or you choose
**Open the teaching example** on Home, Studio makes a project with a 1980
apartment block and a renovation package study that is ready to run: press
**Run study** and go to [Compare renovation packages](#compare-renovation-packages)
to read the results. The rest of this guide builds a study from scratch.

## 1. Make a project with your building

Choose **New project**, then **Draw your own building** and **Hypothetical
site**. Give the project a name and choose **Create project and check
buildings**.

![The New project page with "Draw your own building" and "Hypothetical site" chosen](assets/guide/01-new-project.webp)

Studio opens the **Buildings** page with one building. Check its values in the
table: construction year, function (building type) and height. Studio picks the
building's walls, roof, windows and heating from the Swedish building type and
age you give, so these values matter. Values marked *override* are ones you
set; you can change them here.

![The Buildings page with the drawn building in the table](assets/guide/02-buildings.webp)

To study buildings that already exist, choose **Select from map** instead. Draw
the area with the buildings to study, and a larger area around it for the
buildings that cast shade. Studio finds the real buildings there and fills in
their outline, height, construction year and use, where records have them. It
estimates the storeys from the height. Values marked *missing* are yours to fill
in. If the page says the buildings are made up, your Studio isn't connected to
the building data, and the buildings are only for practice.

The project page (**Overview**) shows the project's **Municipality**. Studio
picks it from the site's location; change it if it's wrong. Once you choose
one yourself, Studio keeps your choice, even if the site moves. The
municipality sets the climate adjustment in Boverket's energy class (see
[Run it and read the results](#4-run-it-and-read-the-results)).

![The project page with the municipality set to Göteborg](assets/guide/project-municipality.webp)

## 2. Make your own construction

Open the **Material Database**, choose the **Constructions** view and pick
*External wall* as the category. Find a wall used by your building's type and
age (for the 1980 block: *Multi-family building, Swedish era 3, as built*),
open it and choose **Copy and edit**. The record draws the wall as a
cross-section to scale, outside on the left: hover over a layer to read its
material and thickness, or click it to open the material. A building type in
the **Building types** view is drawn as a whole building, each part coloured
by its U-value, so you can see where the heat leaves before you change
anything.

Change what you want to study. Here the stone wool layer goes from 100 mm to
200 mm. Studio asks EPSM Data for the new U-value every time you change a
value, shows it next to the original, and redraws the section as you go.
You can also add a layer (**Add a layer**: choose where it goes, its material
and thickness), take one out, or move it outwards or inwards with the arrows.
**Undo** takes back your last change. Give the construction a name and
choose **Save construction**. It now appears under **Your constructions**.

![The construction editor with the stone wool layer at 200 mm and the new U-value](assets/guide/03-construction.webp)

The **Operating schedules** view draws how a building is used hour by hour:
when people are home or at work, and how equipment, hot water and ventilation
follow, for each kind of building. Point at an hour to read every schedule.

To study a different way of using the building, choose **Copy and edit this
programme**. Change the values (people per m², heat per person, equipment,
lighting, hot water), then pick a schedule and a day and drag across the hourly
bars, or tab to an hour and use the arrow keys. The dashed line is the copied
day. EPSM Core checks every change, and the table below adds up what a year of
your programme gives. Your programme repeats the same week all year. Save it
and it appears under **Your programmes**; a Compare study offers it as a
version next to your constructions.

The **Reference data** view of the Material Database shows the assumptions
behind a run that are not materials: operating profiles (Sveby), ventilation
and heating systems, the renovation cost model, service lives, end-of-life
factors, energy carriers and the energy-class rules. Each one lists its sources.

![The Reference data view showing the Sveby operating profile for homes](assets/guide/reference-data.webp)

A saved construction is the whole set of constructions of the building type it
was copied from, with your one change. Use it with buildings of that same type
and age; otherwise the other parts (roof, windows, floor) change too.

## 3. Set up a study

From **Home**, choose **Compare**, then **Compare versions of a building**.
Studio takes you through the study one step at a time. You can go back to any
step from the list on the left. A tick in the list means a step is done; a
round mark means it still needs something. Download and Run and results list
what is missing, with a link to each step, and **Run study** waits until
nothing is.

![Run and results listing what the study still needs, with Run study turned off](assets/guide/readiness.webp)

1. **Your question.** Name the study and write the question it answers.

   ![The first study step: study name and question](assets/guide/04-question.webp)

2. **Buildings.** Tick the buildings the study covers.

   ![The Buildings step with the drawn building ticked](assets/guide/05-buildings.webp)

3. **Versions.** Choose what changes between the versions. Tick your
   construction under **Your constructions**. Studio always includes the
   building *as it is*, so this study has two versions.

   ![The Versions step with the student's construction ticked](assets/guide/06-versions.webp)

4. **Weather.** Choose a year of measured weather. Studio takes it from the
   SMHI stations nearest your project.

   ![The Weather step](assets/guide/07-weather.webp)

5. **Simulation engines.** *EPSM RC* is a fast simplified model; *EnergyPlus*
   is a detailed one. Pick both to see how much they agree.

   ![The Simulation engines step with both engines ticked](assets/guide/08-engines.webp)

6. **Outputs.** Choose what to record for each case. Space heating demand is
   chosen for you.
7. **Download.** **Download study bundle** saves the whole study as one file
   that you can hand in, keep, or open in the EPSM Python packages.

   ![The Download step](assets/guide/09-download.webp)

## 4. Run it and read the results

In **Run and results**, choose **Run study**. Every combination of building,
version and engine is one *case*: here 1 × 2 × 2 = 4 cases. The page shows how
far the run is and fills in the table when it finishes, usually within a few
minutes. You can leave the page and come back.

Studio runs at most 200 cases at a time. A bigger study (many buildings,
versions and both engines) says so on this step: pick fewer, ask your teacher
for a higher limit, or download the study and [run it on Vera](vera-guide.md).

![Run and results with all four cases finished](assets/guide/10-results.webp)

Each row is one case: the building, the version (*As it is* or your
construction's name), the engine and one column per output, for the whole
year. In this example:

| Version | EPSM RC (kWh/year) | EnergyPlus (kWh/year) |
| --- | --- | --- |
| As it is | 53,855 | 52,713 |
| Wall with 200 mm stone wool | 48,459 | 47,842 |

Both engines show about a 10 % lower heating demand with the thicker
insulation. Compare versions *within* one engine: that difference is what your
change does. The gap *between* engines shows how much two models of the same
building disagree, not which one is right.

When the project has a municipality (on the project page), the table also
gives each case's **energy class**: Boverket's A to G scale from 1 October 2026,
and the energy performance number behind it in kWh/m² per year. Here the block
is class B both as it is (about 73 kWh/m²) and with the thicker wall (about
68 kWh/m²). It is an
estimate from the simulated year, not an energy declaration. It counts space
heating, hot water and ventilation fans, but not cooling or lighting in shared
spaces, which the model doesn't include, so a declaration can come out one class
worse. Hot water is assumed to be heated by the same system and energy carrier as the
space heating; a building with a separate electric water heater would get a different
number.

If a case failed, its row says why. *Not available* means an engine can't
calculate that output, not that it is zero.

## 5. Download the results

**Download Excel** gives one workbook with everything you need to make your own
tables and charts:

- **Results**: the table on the page, one row per building, version and engine.
- One sheet for each hourly result, such as **Heating demand (kWh)** and
  **Indoor temperature (°C)**. The hours of the year run down the
  first column and each building has its own column. A study with several
  versions or engines has a column for each combination.
- **About**: what every sheet holds and its unit.

A study of renovation packages has no hourly values, so its workbook has the
results table only.

## Compare renovation packages

From **Home**, choose **Compare**, then **Compare renovation packages**. Instead
of versions, the third step is **Renovation packages**:

- Tick any of EPSM Data's ready-made packages (deep renovation, envelope, heat
  pump, windows and FTX). **Its measures** shows what each one does in the
  Material Database.
- **Pick your own measures** makes a package from single measures.
- **Renovate in stages** does packages one after another, in the years you
  choose, for example the envelope now and a heat pump ten years later.
- **Period** and **discount rate** set how many years climate impact and costs
  are counted over, and how future costs are discounted.

![The Renovation packages step with Envelope ticked and a staged package of the student's own](assets/guide/packages.webp)

The results have one row per building, engine and package (and stage):
delivered energy, the saving against the building as it is, climate impact
over the period, investment, global cost and payback. A number EPSM could not
count says *Not known*, and **Notes** says what a row leaves out. Treat those
rows as incomplete, not as zero. Tick **Energy**, **Climate impact** and
**Cost** above the table to show only some of the columns. Costs are in SEK at
2024 prices, without VAT; the cost model is in the Material Database's
**Reference data**.

![Package results: the building as it is, Envelope, and both stages of the staged package](assets/guide/package-results.webp)

A staged package has one row per stage: the second stage's numbers include
the first. In this example the envelope alone saves about 30 % of delivered
energy, and adding the heat pump ten years later brings it to under a third of
the building as it is.

## Good to know

- Your projects, studies and constructions are saved with your account. Only
  you can see them.
- You can run two studies at a time, and one study can have up to 500 cases.
- **Run again** recalculates the study as it is now. Change a step first to
  compare a new idea.
- The results are model results for a typical building of the type you chose,
  not a measurement of a real building. [How the results were
  checked](https://github.com/SB-Chalmers/epsm/blob/dev/docs/validation.md)
  explains how far to trust them.
