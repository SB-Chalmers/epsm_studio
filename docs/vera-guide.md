# Run a large study on Vera

Studio runs studies of up to 200 cases at a time (your teacher or the Studio
administrator can raise this limit for your account). A study with more cases,
for example many buildings × many versions × both engines, can run on
[Vera](https://www.c3se.chalmers.se/about/Vera/), Chalmers' computer cluster,
with the same EPSM packages that Studio uses. This guide takes the study bundle
you download from Studio, runs every case on Vera and gives you the results as
a table.

You prepare the study on your own computer, send it to Vera, let Slurm (Vera's
job queue) run the cases in parallel, and fetch the results back. Studio can't
read those results yet; an **Import results** button is planned
([#200](https://github.com/SB-Chalmers/epsm_studio/issues/200)).

> **How this guide was tested.** The scripts below were run as written on
> 16 December 2026 against a local stand-in for Vera: Slurm 23.11 on one
> machine, reached over SSH as Vera is, with Studio's pinned EPSM packages
> (installed with step 1's command) and EnergyPlus 24.2.0 (build 94a887817b).
> Two study bundles downloaded from Studio ran end to end: a *Compare versions*
> study (2 versions × EPSM RC and EnergyPlus, 4 cases) and a *Compare renovation
> packages* study (a ready-made and a staged package). The test used a weather
> file of its own (step 3's second form), because the test machine couldn't
> reach SMHI. **It was not run on Vera itself**: logging in, the Python module
> and your project's account name follow
> [C3SE's documentation](https://www.c3se.chalmers.se/documentation/), so check
> there if something has changed.

## What you need

- A Vera account in a compute project. The project's Slurm account name (for
  example `C3SE2026-1-23`) is shown in [SUPR](https://supr.naiss.se/) and by
  `projinfo` on Vera.
- Your computer on the Chalmers network, or the Chalmers VPN.
- SSH that logs in to Vera **without asking for a password**: the scripts below
  call `ssh` and `rsync` many times. Add your public key to
  `~/.ssh/authorized_keys` on Vera, or keep one connection open with
  `ControlMaster`. Check with `ssh vera1.c3se.chalmers.se true`: it must return
  without a prompt. If your user name on Vera differs from the one on your
  computer, write `CID@vera1.c3se.chalmers.se` wherever this guide writes
  `vera1.c3se.chalmers.se`.
- Python 3.11 or newer, and git, on your computer.

## 1. Install the EPSM packages, the same versions as Studio

Use exactly the package versions Studio runs, on your computer and on Vera, so
your results match Studio's. Studio lists them in
[`worker/epsm-packages.json`](../worker/epsm-packages.json) and installs them
with [`worker/install_epsm.py`](../worker/install_epsm.py). Download both files.

**On your computer**, in a new folder:

```bash
python3 -m venv epsm-env
source epsm-env/bin/activate        # Windows: epsm-env\Scripts\activate
GIT_LFS_SKIP_SMUDGE=1 python install_epsm.py epsm-packages.json
```

The install builds the EPSM RC engine from source, so it needs
[Rust](https://rustup.rs/) and takes about five minutes.

**On Vera**, log in (`ssh vera1.c3se.chalmers.se`), copy the two files there,
and build an environment in your home or project folder. Pick a Python module
of version 3.11 or newer (`module spider Python` lists them):

```bash
module load Python/3.12.3-GCCcore-13.3.0   # or another Python ≥ 3.11 from `module spider Python`
python -m venv ~/epsm-env
GIT_LFS_SKIP_SMUDGE=1 ~/epsm-env/bin/python install_epsm.py epsm-packages.json
```

If the study uses **EnergyPlus**, install EnergyPlus 24.2.0 on Vera too, the
same build Studio uses:

```bash
mkdir -p ~/energyplus
curl -sSfL https://github.com/NatLabRockies/EnergyPlus/releases/download/v24.2.0a/EnergyPlus-24.2.0-94a887817b-Linux-Ubuntu22.04-x86_64.tar.gz \
  | tar -xz -C ~/energyplus --strip-components=1
```

Then make a small start script that every Vera job will use, so that each
case finds the right Python, the modules it was built with and EnergyPlus.
Save it as `~/epsm-python` and make it executable (`chmod +x ~/epsm-python`):

```bash
#!/bin/bash
module load Python/3.12.3-GCCcore-13.3.0 2>/dev/null   # the same module as above
export ENERGYPLUS_EXE="$HOME/energyplus/energyplus"
exec "$HOME/epsm-env/bin/python" "$@"
```

Without `ENERGYPLUS_EXE`, the EnergyPlus cases fail with "EnergyPlus 24.2 was
not found". A study that uses only EPSM RC doesn't need EnergyPlus.

Find the full path of the script with `echo ~/epsm-python`, for example
`/cephyr/users/CID/Vera/epsm-python`. The scripts below need it.

## 2. Download the study bundle

In Studio, open the study and go to the **Download** step. **Download study
bundle** saves a file such as `my-study.study.json`. Put it in the folder on
your computer where you installed the packages.

## 3. Prepare the cases on your computer

Save this as `prepare.py`:

```python
import json
import sys
from pathlib import Path

from epsm_workflows import WorkflowSpec

bundle = json.loads(Path(sys.argv[1]).read_text())
workflow = bundle["workflow"]
if len(sys.argv) > 2:  # your own weather file instead of the SMHI download
    workflow["weather"] = [
        {"id": "own-weather", "request": {"kind": "epw", "path": sys.argv[2], "calendar_year": 2025}}
    ]

spec = WorkflowSpec.from_dict(workflow)
spec = spec.resolve_inputs(directory="study/inputs")  # draws the buildings, fetches the weather
manifest = spec.prepare("study/plan")
print(len(manifest["case_ids"]), "cases prepared in study/plan")
```

and run it:

```bash
python prepare.py my-study.study.json
```

This makes the buildings and fetches the weather year the study asks for from
SMHI, so it needs the internet. It writes one file per case to `study/plan`.
To use a weather file of your own, give its path after the bundle
(`python prepare.py my-study.study.json goteborg.epw`) and set
`calendar_year` in the script to the year the file stands for.

## 4. Run the cases on Vera

Save this as `run_on_vera.py`, and change the four values at the top:

```python
import json
import time

from epsm_workflows import VeraExecutor

HOST = "vera1.c3se.chalmers.se"
REMOTE = "/cephyr/users/CID/Vera/my-study"   # an absolute folder on Vera, one per study
PYTHON = "/cephyr/users/CID/Vera/epsm-python"  # the start script from step 1
ACCOUNT = "C3SE2026-1-23"                      # your project's Slurm account

vera = VeraExecutor(HOST, REMOTE, python=PYTHON)
vera.stage("study/plan")  # copies the cases to Vera
receipt = vera.submit(
    "study/plan",
    account=ACCOUNT,
    time_limit="00:30:00",  # per case; EnergyPlus cases of large buildings may need more
    memory="4G",
    max_concurrent=50,      # how many cases run at the same time
)
print("Slurm job", receipt["job_id"], "with", receipt["submitted"], "cases")

while queue := vera.status(receipt["job_id"]).strip():  # empty once the job has left the queue
    print(queue.splitlines()[0])
    time.sleep(60)

print(vera.retrieve("study/plan"))  # fetches the results back
```

and run it:

```bash
python run_on_vera.py
```

It prints the job number, its state every minute, and at the end a count such
as `{'total': 4, 'succeeded': 4, 'failed': 0, 'unfinished': 0}`. You can stop
the script while the job runs (the job carries on on Vera) and fetch the
results later by running only the last line,
`VeraExecutor(HOST, REMOTE, python=PYTHON).retrieve("study/plan")`.

Each case's log is on Vera in `REMOTE/logs/`.

**Cases that failed or didn't finish.** Running `submit` again only sends the
cases that have no result yet; finished cases are never run twice. To try
failed cases again, pass `retry_failed=True` to `submit`. To cancel, run
`scancel JOBID` on Vera.

**Many cases.** Slurm limits how many tasks one job may have. With more than
about a thousand cases, pass `cases_per_task=10` (or more) to `submit` so each
Slurm task runs several cases in a row.

**Clean up on Vera.** Once `retrieve` has fetched everything, delete the
study's folder on Vera (`ssh vera1.c3se.chalmers.se rm -rf REMOTE`, with your
`REMOTE`). See the next section for why.

### Files on Vera

Cephyr, Vera's storage, limits the **number** of files a project may keep
(C3SE asks users to stay well under it), and that limit is reached long before
the space limit. With the EPSM package versions Studio runs today, every case
leaves about 120 files on Vera (its records, the EnergyPlus run folder and the
saved result). So:

- keep one Vera run to about a thousand cases, and delete its folder after
  `retrieve`;
- check your project's file count with `C3SE_quota` on Vera.

A newer epsm_workflows keeps the whole study in a few archives on Vera (about
two files per Slurm task, see its
[Vera guide](https://github.com/SB-Chalmers/epsm_workflows/blob/dev/docs/vera-batches.md#files-on-the-cluster)).
The scripts here stay the same; this section changes once Studio's
`epsm-packages.json` includes it.

## 5. Read the results

### Compare versions, Vary inputs, Test uncertain inputs

Save this as `results.py`. It writes one row per case with the building, the
version, the engine and the annual energy, like Studio's results table:

```python
import json
from pathlib import Path

import pandas as pd
from epsm.io import load_bundle_metadata
from epsm_workflows import Plan

plan = Path("study/plan")
rows = []
for record in Plan(plan).results():
    case = json.loads((plan / "cases" / f"{record['index']:06d}.json").read_text())
    axes = case["inputs"]["axes"]
    energy = load_bundle_metadata(plan / record["result"]["path"])["energy"]
    rows.append({
        "building": axes.get("building_id"),
        "version": axes.get("scenario_id"),
        "engine": axes.get("engine"),
        "weather": axes.get("weather_id"),
        "space_heating_kwh": energy["scalars"].get("space_heating_demand_kwh"),
        "delivered_kwh": sum((energy.get("delivered_by_carrier") or {}).values()),
    })
table = pd.DataFrame(rows)
print(table.to_string(index=False))
table.to_csv("results.csv", index=False)
```

```bash
python results.py
```

Every case's full result, including the hourly values, is in
`study/plan/artifacts/`; `epsm.io.load_evaluation_bundle(path)` opens one.

### Compare renovation packages

Package studies give energy, climate impact and cost per building, package and
stage, the same table Studio shows:

```python
from epsm_workflows.portfolio import read_portfolio_results

results = read_portfolio_results("study/plan")
print(results.table())
results.export("package-results.csv")
```

For an Excel file, `pip install openpyxl` and export to `package-results.xlsx`.
For charts, `pip install matplotlib`; then `results.plot("carbon")` draws the
climate impact of each package.

## Results that differ from Studio's

With the same package versions, the same study and the same weather, a case
gives the same numbers on Vera as in Studio. If yours differ, check that both
environments were installed from the same `epsm-packages.json` (Studio updates
it from time to time), and that the weather is the same: a weather file of
your own gives different numbers from the SMHI year Studio fetches.
