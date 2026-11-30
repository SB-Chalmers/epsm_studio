EPSM Studio retained scientific example

These are retained real RC/EnergyPlus results for a synthetic teaching building,
not newly executed results for your current editable draft. The frozen spec and
complete archive describe the exact inputs. The source was tested on 21 Oct 2026.

summary.csv contains absolute owner metrics; design.csv links frozen physical
states and original baseline/engine pairs; coverage.csv separates availability
from execution; attempts.csv retains attempt evidence. hourly-heating.csv keeps
all 8,760 original local-standard-time values per evaluation, with explicit units.
Other native signals, logs, weather, factor evidence and frozen inputs are inside
archive.zip. Extract it and use StudyResults.open('archive') to inspect independently.

Delivered energy covers space heating plus ventilation fans. DHW, cooling and
plug loads are separate. Impacts retain declared modules and a 30-year assessment,
including explicitly assumed teaching carrier/removal factors. Missing data is
unknown, never zero. No ranking, fitting, sensitivity calculation or optimization
has been performed by Studio. Read metadata.json and data-dictionary.json before
combining rows. Potential spreadsheet formulas in text fields are apostrophe-prefixed.
