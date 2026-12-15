# Classroom load test

`manage.py classroom_load` simulates a class starting studies at the same
time, through the same API the frontend uses, and reports how long runs waited
for a worker, how long they ran and how many cases the workers finished per
minute. Use it on staging before a course, and after changing the worker count
or the EPSM pins. It refuses to run on production.

## Running it

It needs one existing study whose building and weather it copies (any Compare
study; the [journey test](journey-test.md) with `STUDIO_JOURNEY_KEEP=1` leaves
one). Take the study's ID from its address in Studio.

```sh
P="docker compose -p studio-staging -f deploy/compose.yml --env-file /etc/studio/staging.env"
$P exec backend python manage.py classroom_load --from-study <study id> --second-run --report /tmp/load.json
$P exec backend python manage.py classroom_load --from-study x --cleanup
```

By default it makes 30 accounts named `load-student-00` to `-29`:

- 20 start a Compare study: the building as it is and two air-leakage values,
  on both engines (6 cases).
- 9 start an Explore study with 10 samples on EPSM RC (10 cases).
- 1 starts an Explore study with 200 samples on EPSM RC (`--big`,
  `--big-samples`), the student who tries a large study in class.

`--second-run` has every student start the same study three times, so the
per-student limit is tested too. `--cleanup` deletes the accounts with their
projects, runs and run files.

## Results, 15 December 2026

A local composed stack on a 4-core, 16 GB cloud machine: PostgreSQL, the
backend and 2 workers × 2 runs at once (4 slots), the worker pins of
15 December, and a local EPW instead of SMHI weather. 30 students with
`--second-run`: 60 runs started, 30 refused by the per-student limit (2 at
once), about 500 cases.

| | Before (old code) | After the fixes below | With the pins of 15 Dec evening (#142) |
| --- | --- | --- | --- |
| Compare runs (40): wait for a worker, median / max | 20 min / 26 min | 14 min / 18 min | 8 min / 11 min |
| Explore runs (18): wait, median / max | 6 min / 11 min | 5 min / 7 min | 3 min / 5 min |
| Run time once started, Compare / Explore | about 65 s / 75 s | about 65 s / 70 s | about 38 s / 36 s |
| Cases per minute, all workers | 18.5 | 20.3 | 24.8 |
| Time per case in the 200-sample study | about 18 s | about 9 s | about 10 s (two such studies at once) |
| Worker process memory, peak | 3.8 GB | 4.2 GB (while preparing a 200-case study) | 2.0 GB |

The last column is the same test after the worker pins moved to the EPSM dev
heads of 15 December evening (#142), on the same kind of machine. Both of the
large student's 200-sample studies ran this time, so the workers carried about 820 cases in 33 minutes
instead of about 500. Shorter cases come from Core preparing and checking each
weather file once ([epsm_core#206](https://github.com/SB-Chalmers/epsm_core/issues/206))
and the faster evaluation in the newer packages.

What the load test found, and what changed:

- **One large study held a worker for hours.** A worker carries out one run
  at a time, case by case. Runs now take turns: after
  `STUDIO_RUN_SLICE_SECONDS` (2 minutes) a run that still has cases goes back
  to the end of the queue if another run is waiting, and carries on where it
  stopped when its turn comes again.
- **Saving progress re-read every case after each case**, which made a
  200-case run spend three quarters of its time on bookkeeping. Only the case
  that finished is read now.
- **Preparing a large study is slow and memory-hungry.** Preparing the
  200-sample study took about 7 minutes and 3 to 4 GB in the worker, mostly
  re-reading the weather file for every case. Core now validates each weather
  file once ([epsm_core#206](https://github.com/SB-Chalmers/epsm_core/issues/206));
  with the pin update (#142) preparing a 200-sample study takes about 2 minutes
  and the worker peaks at 2 GB. Studies above
  `STUDIO_MAX_CASES_PER_RUN` are now refused before preparing, not after.
- **Run files stayed on disk** when a project, study or account was deleted.
  They are removed with the run now. Each case takes about 12 MB, most of it
  the prepared case file, which holds the whole building.

The remaining wait is capacity: about 500 cases on 4 slots. Every Compare
study took about a minute of worker time, so how long the last student waits
depends on how many slots there are (see sizing in the
[cutover runbook](cutover.md#sizing-the-workers)).

Failure handling, checked on the same stack:

- **EnergyPlus fails.** With an EnergyPlus that fails every simulation, each
  EnergyPlus case failed with the engine's reason, the RC cases kept their
  results, and the run ended as "3 of 6 cases failed", ready for **Retry**.
- **A worker is killed** (`kill -9` in the middle of a run). The run was
  picked up again by another worker within 3 minutes (heartbeats stop, and
  `runs.recover_stalled` requeues runs whose worker has been silent for
  `STUDIO_STALLED_AFTER_SECONDS`), and it finished from the case where it
  stopped.
- **EnergyPlus missing.** Runs fail at once with "Studio could not finish this
  run because of an error on the server", and the worker log says which file
  is missing. The worker image check in CI guards against this.
