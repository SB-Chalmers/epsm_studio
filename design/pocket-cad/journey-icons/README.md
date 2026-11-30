# Student journey icons

![Assess, Compare and Explore on the native Pocket CAD grid.](contact-sheet.png)

This separate, MIT-licensed pack gives student study intents their own artwork.
It uses the canonical five-colour palette and 32-pixel grid. Its version is
independent of the twelve repository identities; those assets are unchanged.

Edit `source.json`, then run `python3 design/pocket-cad/scripts/build_journey_icons.py`
from the repository root. Commit the generated SVGs, PNGs, sprite, catalogue and
manifest together. `--check` verifies every export without writing; `--self-test`
checks invalid grids and disconnected red artwork.

Use icons at 32 or 64 CSS pixels next to a visible label, with empty alternative
text. Selection uses a separate rule/check and semantic state. Ordinary action
buttons keep their labelled, quiet glyphs.
