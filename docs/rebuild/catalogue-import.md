# Pinned EPSM Data catalogue

Studio ships an offline catalogue generated from EPSM Data 0.6.0 at revision
`bc8449402b9e0dbe0ea85ff76c954cf36d209f86`. The committed provenance manifest
is authoritative for the exact source revision, input hashes and output hashes.
The frontend and CI consume these files without a sibling checkout, Python
package installation or a live catalogue service.

The source library includes 109 materials, 152 whole-window definitions and all
97 registry configurations with their construction sets and nested composition.
Configuration identity includes the registry ID, state and variant flag.
Single-configuration references retain an absent state instead of inventing an
existing/standard/advanced designation. Source variants remain inspectable and
are excluded from the default browser filter until explicitly included.

Archetype and construction-set views also filter the sourced climate-zone slot
membership: `SE.Zone1`, `SE.Zone2` and `SE.Zone3`. The current 95 canonical
configurations share their fabric across all three zones, so those zone filters
currently return the same definitions. The two source variants are not canonical
slot members and remain unassigned; historical assessment keys do not establish
zone availability. Private workspace prototypes are also unassigned. Zone
selection persists with the other classification filters when inspecting the
same list. It does not select weather or create a different physical definition.

## Committed artifacts

| File | Purpose |
| --- | --- |
| `frontend/src/data/catalogue-data.json` | Normalized, linked UI catalogue with stable IDs, source metadata and classification |
| `frontend/public/catalogue/epsm-data-native.json` | Complete format-4 archetype definitions, loaded separately from the UI catalogue |
| `frontend/vendor/epsm_data-catalogue/PROVENANCE.json` | Source release/revision, source-file hashes and output SHA-256 hashes/byte counts |
| `frontend/vendor/epsm_data-catalogue/NOTICE.md` | Distribution notice and source qualifications |

Normalized records preserve native identities and source content hashes. Their
evidence panels carry compact source qualifications rather than repeating full
catalogue evidence on every component or element. A 6 MB test budget guards the
normalized display artifact against that repetition; complete source notes and
definitions remain available in the separately loaded native artifact. The
UI composition graph references other imported records rather than replacing
materials or layers with demonstration values. Complete native definitions
retain ordered physical composition, material identities, optional operating,
HVAC and envelope sections, notes and provenance. Native data and normalized UI
records serve different purposes; a UI summary is not a lossless exchange format.

Data exposes whole-window performance definitions, not a raw pane-material
catalogue. The Data Glazing view therefore explains its empty state. Studio does
not infer pane/gas/frame layers, quantities, carbon factors or installed system
properties from a whole-window U-value or SHGC. Unsupported carbon remains
unknown. Source qualifications remain attached to provisional and proxy values.

## Refresh and review

Use Python 3.11 or newer. The pinned Data release declares no runtime
dependencies. The exporter reads that checkout through Data's public API; it
does not install Data into the frontend or import a sibling package at runtime.
Obtain an authorized checkout of
[`SB-Chalmers/epsm_data`](https://github.com/SB-Chalmers/epsm_data), select the
reviewed revision in a clean checkout, then run from `epsm_studio/frontend`:

```sh
python3 scripts/export-data-catalogue.py /path/to/epsm_data
python3 scripts/export-data-catalogue.py /path/to/epsm_data --check
python3 scripts/export-data-catalogue.py --check
npm test
npm run build
```

The first command regenerates committed artifacts. The second repeats the
public-API export, compares the output byte for byte and checks native restore
equality. The third checks committed artifacts offline using Python's standard
library: manifest digests/byte counts, pinned metadata, expected counts,
normalized references and the native format-4 bundle. CI uses this offline mode;
it does not require access credentials for another repository.

Review source release/revision changes, classification coverage, physical
property differences, native identities and source caveats before committing
the artifacts together. Repeating an export from the same reviewed inputs must
produce the same bytes. Scientific/source corrections belong in Data and a
separately reviewed snapshot update; Studio must not quietly repair the pinned
source definitions during rendering.

## Read-only sources and private prototypes

Data-library records cannot be edited or deleted. Duplicate creates a private,
independent Studio prototype in Workspace while retaining pinned source
provenance. Editing that copy does not rewrite the source library or another
account's records. The copy's pinned source identity, base revision, content hash
and qualifications survive edits even if a client input tries to replace or
omit that metadata; its separate authoring note remains editable. Workspace also
contains the earlier demonstration examples;
their Boverket mappings and illustrative quantities remain distinct from the
imported definitions.

Browser persistence and these ownership checks remain prototype behaviour.
They do not establish server authorization or durable shared storage. Private
copies are not automatically written back to Data, exported as native format 4
or applied to project buildings. Core remains responsible for geometry,
reference-area interpretation, calendars, physical validation and model
readiness; the simulation demonstrations continue to use frozen fixtures.
