# Contributing to EPSM Studio

Read [how Studio works](docs/architecture.md) before extending the application.
Keep planned capabilities distinct from implemented behaviour.

Follow the [EPSM branch and release policy](https://github.com/SB-Chalmers/epsm_development/blob/main/docs/branches-and-releases.md):
work on a descriptive `feature/<what-it-does>` branch from `dev`, review into
`dev`, then promote a checked release to `main`.

## Issues first

Every change starts with an issue, and every pull request fixes one or more
issues, as in the [EPSM branch and release policy](https://github.com/SB-Chalmers/epsm_development/blob/dev/docs/branches-and-releases.md#start-a-change).

1. **Open or find an issue.** Search the open issues first. If none fits, open one
   with the bug report or feature request template. Say what is wrong or wanted,
   and what "done" looks like. Small fixes such as typos still get a short issue.
2. **Label it and add it to the roadmap.** Give it at least one label (see below),
   and add it to the release roadmap issue so it rolls up into the platform tracker
   in `epsm`.
3. **Branch from `dev`.** Name the branch after the work, for example
   `fix/login-redirect` or `feature/results-export`, and keep it to the issue's
   scope. Unrelated changes get their own issue.
4. **Open a pull request into `dev`.** Fill in the pull request template and link
   every issue it resolves with a closing keyword, one per line:

   ```text
   Closes #123
   Fixes #124
   ```

   Use `Refs #125` for related issues the pull request does not finish. A pull
   request without a linked issue is not ready for review.
5. **Close the issue.** GitHub closes linked issues only when a pull request
   reaches the default branch, `main`. After a merge into `dev`, close each issue
   by hand with a short comment that names the pull request.

If the work turns out larger than the issue, split it into follow-up issues instead
of growing the pull request.

### Labels

Each issue has at least one label for the kind of work and, where it fits, one for
the area:

- Kind: `bug`, `enhancement`, `documentation`, `decision`, `maintenance`, `roadmap`.
- Area: `student journey`, `material database`, `deployment`.
- Status: `package dependency` (blocked on another EPSM package), `phase-1` (this
  release) or `phase-2` (after it).

## Scope and ownership

- `frontend/` is the React/Vite app, `backend/` the Django API and run queue, and
  `worker/` the image that carries out runs with the pinned EPSM packages.
- Studio owns web routes, sessions, user permissions, drafts, scheduling and
  application persistence. Call installed EPSM packages through their public APIs
  for physical models, scientific calculations and prepared workflows.
- Keep agent instruction files, assistant transcripts and links to them
  out of the repository and out of commit messages. Record decisions in the issue
  or pull request instead.
- Keep credentials and private keys outside source and images. Do not restore
  legacy application code, example passwords or deployment scripts to satisfy a
  missing feature. Build the relevant milestone and its checks explicitly.
- Retain the current design kit (`design/`), the design manual (`docs/design/`),
  author attribution and third-party licences. Regenerate derived assets from
  their sources rather than editing them.

## Checks

```sh
cd frontend
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

From the repository root:

```sh
python3 design/pocket-cad/scripts/check_assets.py
python3 design/pocket-cad/scripts/sync_readme_assets.py --repos epsm_studio --check
```

Use Node.js 22 LTS (22.12+) and Python 3.10 or newer for these checks. CI runs unit,
component and browser journeys, the build and design checks without private
services or sibling checkouts. Add
behavioural tests with each implemented account, ownership, persistence or worker
feature; follow the milestone's acceptance gate. There is no production deployment
workflow in this baseline.
