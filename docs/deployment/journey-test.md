# Journey test

`frontend/e2e-journey/journey.spec.ts` walks the whole student journey on a
running Studio, in a real browser:

1. Create a project with a drawn building on a hypothetical site.
2. In the Material Database, copy an external wall, make its first layer
   100 mm thicker and save it as your own construction.
3. Start a Compare study: the drawn building, the original and the new wall,
   weather for last year, and both engines (EPSM RC and EnergyPlus).
4. Download the study bundle and check its engines and parameters.
5. Run the study on the workers, wait until all 4 cases have finished, and
   check that every case has a number.
6. Download the results CSV and the result files.

The project and the construction are deleted at the end, also when a step
fails. The test fails on any error the page throws. It prints the results
table, so you can see that the numbers are plausible: the thicker wall should
use less energy than the original on both engines.

`frontend/e2e-journey/packages.spec.ts` checks the renovation-package journey
the same way: a drawn building, a "Compare renovation packages" study with
EPSM Data's Envelope package and a staged package (Envelope next year, Heat
pump ten years later), one run on EPSM RC, and four result rows (the building
as it is, Envelope, and both stages). Every energy, climate, cost and payback
value in the table must match the results CSV, and a value the CSV leaves
empty must read "Not known" (or "Never pays back" for a payback), never 0.
`frontend/e2e-journey/programme.spec.ts` checks the programme journey: an
operating programme made in the Material Database (the homes' programme with
the heating at 18 °C from midnight to six), a Compare study with it as a
version, one run on EPSM RC, and two result rows, where the programme's row
carries its name and needs less energy than the building as it is. It deletes
the project and the programme at the end. `npm run test:journey` runs all
three tests.

It is the check to run after a deploy, next to `deploy/smoke.sh`: the smoke
test shows that the services answer, the journey test shows that a study
really runs, including EnergyPlus inside the worker image and the weather
download.

## What you need

A machine with Node.js 22 and a browser for Playwright. It does not have to be
the server:

```sh
git clone https://github.com/SB-Chalmers/epsm_studio && cd epsm_studio/frontend
npm ci
npx playwright install chromium
```

## After a deploy (staging or production)

Staging and production sign in through Chalmers SAML, so save a signed-in
browser state once, then hand it to the test:

```sh
npx playwright open --save-storage=signed-in.json https://epsm.chalmers.se
# sign in in the window that opens, then close it
STUDIO_URL=https://epsm.chalmers.se STUDIO_STORAGE_STATE=signed-in.json npm run test:journey
rm signed-in.json
```

`signed-in.json` holds your session cookie: never commit it or share it
(`frontend/.gitignore` already ignores it), and delete it when you are done.

On staging and production the weather comes from SMHI for the project's
location, so the run needs the worker to reach SMHI. A run takes a few
minutes. The test waits up to 30 minutes; change that with
`STUDIO_JOURNEY_MINUTES`.

For a server that is reachable only through a spare port or an SSH tunnel
with a certificate that doesn't match the address, add `STUDIO_INSECURE=1`.

## On a development or test stack

Development and test servers have a development sign-in, which the test uses
when no storage state is given (`STUDIO_DEV_ACCOUNT` picks the account, default
`demo-alex`). A machine without access to SMHI can use an EPW file instead: set
`STUDIO_WEATHER_EPW` for the backend and the worker to the path of an EPW the
worker can read, and every weather request in a run uses that file. Staging
and production refuse to start with `STUDIO_WEATHER_EPW` set.

```sh
cd frontend
STUDIO_URL=http://localhost:8080 npm run test:journey
```

Set `STUDIO_JOURNEY_SCREENSHOTS=<folder>` to save a screenshot of each step at
twice the pixel density, with plain example names, plus a few extra pages for
the guides (the project's municipality, a study that still needs something,
Reference data, the package step and its results). That is how the pictures
in the [student guide](../student-guide.md) and [teacher
guide](../teacher-guide.md) are made: convert them to WebP into
`docs/assets/guide/` after a change to the journey. The two
`teaching-example` pictures are of Home's teaching example card and the
example it opens.

Set `STUDIO_JOURNEY_KEEP=1` to keep the project and construction for a look
afterwards. Playwright writes screenshots of a failure to
`frontend/test-results/journey/`.
