# Accessibility

Studio aims to meet WCAG 2.1 level AA on the student journey: signing in,
projects and buildings, the Material Database and the construction editor,
and every step of a study.

## How it is checked

- `frontend/e2e/accessibility.spec.ts` runs [axe-core](https://github.com/dequelabs/axe-core)
  (WCAG 2.1 A and AA rules, plus best practice) on each page of the journey at
  desktop and phone width, in the browser demo. It runs with the other
  Playwright tests (`npm run test:e2e`), so a change that breaks a rule fails
  CI.
- The pages that need the server (construction editor, run and results) were
  checked with axe in a server-mode stack on 15 Dec 2026, with no findings.
- Keyboard: every control on the journey pages can be reached with Tab and
  shows a visible focus ring (checked 15 Dec 2026). Footprints can be drawn
  with numeric fields as well as the mouse, and the skip link jumps to the
  page content.

Automated checks find about a third of accessibility problems. Screen reader
use and zoom still need a person to try them before each release.

## Known gaps

- The map and the 3D preview are visual only. Every value they show is also
  in the Buildings table.
