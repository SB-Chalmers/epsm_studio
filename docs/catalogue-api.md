# The open catalogue API

Studio serves the EPSM Data catalogue to anyone: Swedish building archetypes, their walls,
floors, roofs and windows, the materials in them, how the buildings are operated and which
systems they have. No sign-in or key is needed. Everything is for reading; nothing can be
added, changed or run through these addresses.

On the Chalmers server, put `https://epsm.chalmers.se` in front of the addresses below.
`GET /api/catalogue/` lists them, and `/api/catalogue/openapi.json` describes them for tools.

## Addresses

| Address | What it gives |
| --- | --- |
| `/api/catalogue/archetypes` | All 28 archetypes. `?category=office&year=1972` finds the one for a building type and construction year |
| `/api/catalogue/archetypes/{id}` | One archetype and the renovation states it has |
| `/api/catalogue/archetypes/{id}/{state}` | Everything the archetype ships with in that state, see below |
| `/api/catalogue/construction-sets`, `.../{id}` | The constructions that belong together, such as "Multi-family 1976–1985, existing" |
| `/api/catalogue/constructions`, `.../{id}` | Every construction with its layers. `?role=EXT_WALL` gives one building part |
| `/api/catalogue/materials`, `.../{id}` | Materials, without a thickness |
| `/api/catalogue/windows`, `.../{id}` | Whole windows, frame and glass together |
| `/api/catalogue/operating-profiles` | The operating profile of each building use |
| `/api/catalogue/operating-profiles/{use}` | One profile. `?standard=measured` gives operation as measured in the Swedish stock; homes in multi-family buildings then also need `&era=SE.03` |
| `/api/catalogue/operating-profiles/{use}/schedules` | The hourly schedules of a year: people, equipment, lighting, hot water, set points and ventilation. `?year=2026`; takes `standard` and `era` too |
| `/api/catalogue/hvac`, `.../{id}` | Ventilation systems with their heat recovery |
| `/api/catalogue/renovation-packages`, `/api/catalogue/renovation-measures` | Ready-made renovation packages and the measures in them |
| `/api/catalogue/reference`, `.../{folder}/{name}` | The datasets behind it all: window shares, heating systems and their efficiency, the renovation cost model, service lives, end-of-life carbon, energy carriers and Boverket's energy classes |
| `/api/constructions/`, `/api/materials/` | The same lists the old EPSM had, see [Coming from the old EPSM](#coming-from-the-old-epsm) |

Building types are `multi_family`, `single_family`, `office` and `school`; `preschool` has
an operating profile but no archetype. States are `existing`, `standard` and `advanced`.
Archetypes from 2022 on have one state, `default`.

## What an archetype ships with

`/api/catalogue/archetypes/office_se04/standard` holds:

| Field | Content |
| --- | --- |
| `construction_set` | Every building part's construction, with U-value, embodied carbon and layers |
| `roof` | Cold attic or compact roof, and the outer roof over an attic |
| `boundary_details` | What is on the other side of each part, such as soil or a heated room |
| `envelope_performance` | Air leakage and thermal bridges. `reference_height_m` is the height to use when the air leakage is per TABULA reference volume |
| `window_to_wall_ratio` | The window share of each facade |
| `operating_profile` | Set points, people, electricity, hot water and airflow. The hourly schedules are at `/operating-profiles/{use}/schedules` |
| `hvac`, `hvac_options` | The ventilation system buildings of that age usually have, and the values to use when you know that a building has another |
| `source_references`, `notes` | Where the values come from and what to be careful with |

The heating system is not part of an archetype, because it varies within every age group.
Heating systems and their efficiency are in `/reference/profiles/heating_delivery_v1`.

## Units and meaning

The unit is in the field name: `u_value_w_m2k` is W/(m²·K), `thickness_m` is metres.

- **Layers** go from outside to inside, unless `layer_order` says something else, as it does
  for some floors. Layers of materials side by side, such as studs and insulation, have
  `materials` with the share of each, and average properties for the whole layer.
- **Embodied carbon** is for producing every layer new (modules A1–A3 in EN 15804), in kg
  CO₂e. It uses Boverket's conservative values where Boverket has the product, and public
  Finnish and German databases otherwise. `gwp_source` on a material says which. It does not
  include transport, the building site, replacement or demolition.
- **An empty carbon value means unknown**, not zero. `gwp_unknown_for` names the products
  that have no value. Values from EPD International may not be passed on, so they are never
  served.
- **Schedules** start at 1 January, midnight to 01:00. Where `peak` is given, multiply each
  value by it.

## Versions

Answers come from the EPSM Data version on the server, given in the `X-EPSM-Data-Version`
header and at `/api/catalogue/`. Names can improve between versions, so save the `id`.

Answers may be kept for an hour. They carry an `ETag`, so a repeated request with
`If-None-Match` is answered with an empty `304` when nothing has changed. Web pages on other
sites can read the API directly.

## Coming from the old EPSM

`/api/constructions/` and `/api/materials/`, with the final slash, give the same fields as the
old EPSM. Differences to know about:

- The content is the new catalogue. The old EPSM's own constructions are not there, so a
  saved project that names one has to choose again.
- The first construction of each type is what a new multi-family building has. Programs that
  take the first as their default therefore get a modern wall, floor, roof and window.
- `roof` covers roofs and insulated attic floors. `floor` covers the lowest heated floor, on the
  ground or over a basement, and floors between storeys. Basement walls, partition walls and the
  floors of unheated basements are left out, because the old types can't tell them from external
  walls and heated floors. They are in `/api/catalogue/constructions`.
- A material is a layer with its thickness. `material_id` in a construction's layers refers to it.
- `cost_sek_per_m2` is always empty. Costs depend on the work and not only on the
  construction; see `/api/catalogue/reference/renovation/cost_model`.
- `date_created` and `date_modified` are always empty. `source` gives the EPSM Data version.
- Names can hold commas, `+` and characters such as `²` and `–`. Replace them if you write names into an
  EnergyPlus input file, where a comma ends the field.

`/api/constructions` without the final slash is something else: the constructions a signed-in
person has made in Studio, which stay private.

## Examples

```python
import requests

base = "https://epsm.chalmers.se/api/catalogue"
office = requests.get(f"{base}/archetypes", params={"category": "office", "year": 1972}).json()[0]
built = requests.get(f"{base}/archetypes/{office['id']}/existing").json()
wall = built["construction_set"]["constructions"]["EXT_WALL"]
print(wall["name"], wall["u_value_w_m2k"], wall["gwp_kgco2e_per_m2"])
```
