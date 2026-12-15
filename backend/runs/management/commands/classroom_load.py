# SPDX-License-Identifier: MIT
"""Simulate a class starting studies at the same time, and report how the queue coped.

Creates ``--students`` test accounts (named ``load-student-NN``), gives each a
copy of one existing study's project, and starts runs through the same API the
frontend uses, so per-student limits and the queue are exercised for real.
Most students start a small Compare study; ``--explore`` of them start an
Explore study with ``--samples`` samples, and the first ``--big`` of those
start one with ``--big-samples`` samples. It then waits for every run to end
and prints queue wait and run time per kind of study, and the cases finished
per minute.

Never on production. See docs/deployment/load-test.md.
"""

from __future__ import annotations

import copy
import json
import statistics
import time
from collections import Counter
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.utils import timezone

from runs.models import Run
from workspace.models import Project, Study

PREFIX = "load-student-"
LEAKAGE = "hvac.airflow.envelope_infiltration_l_s_m2"


def compare(document: dict, engines: list[str]) -> dict:
    document = copy.deepcopy(document)
    workflow = document["workflow"]
    workflow.update(
        template="comparative",
        baseline=True,
        sampling={"method": "grid"},
        engines=engines,
        parameters=[{"binding": LEAKAGE, "kind": "categorical", "choices": [0.6, 1.0]}],
    )
    document["metadata"]["name"] = "Load test Compare"
    return document


def explore(document: dict, engines: list[str], samples: int) -> dict:
    document = copy.deepcopy(document)
    workflow = document["workflow"]
    workflow.pop("baseline", None)
    workflow.update(
        template="lhs",
        sampling={"samples": samples},
        engines=engines,
        parameters=[{"binding": LEAKAGE, "min": 0.1, "max": 1.5}],
    )
    document["metadata"]["name"] = f"Load test Explore ({samples} samples)"
    return document


def seconds(start, end) -> float | None:
    return (end - start).total_seconds() if start and end else None


def summary(values: list[float]) -> str:
    if not values:
        return "-"
    values = sorted(values)
    p90 = values[min(len(values) - 1, round(0.9 * (len(values) - 1)))]
    return f"median {statistics.median(values):.0f} s, 90th {p90:.0f} s, max {values[-1]:.0f} s"


class Command(BaseCommand):
    help = "Simulate a class starting studies at once and report queue wait and throughput."

    def add_arguments(self, parser):
        parser.add_argument("--from-study", required=True, help="ID of a study whose building and weather to use")
        parser.add_argument("--students", type=int, default=30)
        parser.add_argument("--explore", type=int, default=10, help="Students who start an Explore study")
        parser.add_argument("--samples", type=int, default=10)
        parser.add_argument("--big", type=int, default=1, help="Explore students whose study is large")
        parser.add_argument("--big-samples", type=int, default=200)
        parser.add_argument("--compare-engines", default="epsm_rc,energyplus")
        parser.add_argument("--explore-engines", default="epsm_rc")
        parser.add_argument("--second-run", action="store_true", help="Each student also tries a second and third run")
        parser.add_argument("--timeout", type=float, default=7200, help="Seconds to wait for every run")
        parser.add_argument("--report", help="Write every run's timings to this JSON file")
        parser.add_argument("--cleanup", action="store_true", help="Only delete the load-test accounts and their work")

    def handle(self, *args, **options):
        if settings.STUDIO_ENV == "production":
            raise CommandError("The load test makes test accounts and fills the queue. Use staging, not production.")
        users = get_user_model().objects.filter(username__startswith=PREFIX)
        if options["cleanup"]:
            count = users.count()
            users.delete()
            self.stdout.write(f"Deleted {count} load-test accounts with their projects, studies and runs.")
            return
        source = Study.objects.select_related("project").filter(id=options["from_study"]).first()
        if source is None:
            raise CommandError("No study with that ID.")
        compare_engines = options["compare_engines"].split(",")
        explore_engines = options["explore_engines"].split(",")
        started: list[tuple[str, str]] = []
        refused = 0
        begin = time.monotonic()
        for n in range(options["students"]):
            user, _ = get_user_model().objects.get_or_create(username=f"{PREFIX}{n:02d}")
            project = copy.copy(source.project)
            project.pk = None
            project.id = Project._meta.get_field("id").get_default()
            project.owner = user
            project.name = "Load test"
            project.save()
            if n < options["explore"]:
                big = n < options["big"]
                samples = options["big_samples"] if big else options["samples"]
                document, kind = explore(source.document, explore_engines, samples), "big explore" if big else "explore"
            else:
                document, kind = compare(source.document, compare_engines), "compare"
            study = Study.objects.create(project=project, recipe_id=source.recipe_id, document=document)
            client = Client(HTTP_HOST="localhost")
            client.force_login(user)
            for _ in range(3 if options["second_run"] else 1):
                response = client.post(f"/api/projects/{project.id}/studies/{study.id}/runs")
                if response.status_code == 201:
                    started.append((response.json()["id"], kind))
                elif response.status_code == 409:
                    refused += 1
                else:
                    raise CommandError(f"Starting a run answered {response.status_code}: {response.content[:300]!r}")
        self.stdout.write(
            f"Started {len(started)} runs in {time.monotonic() - begin:.1f} s; the per-student limit refused {refused}."
        )
        ids = [run_id for run_id, _ in started]
        deadline = time.monotonic() + options["timeout"]
        while Run.objects.filter(id__in=ids, status__in=Run.ACTIVE).exists():
            if time.monotonic() > deadline:
                raise CommandError("Timed out waiting for the runs. They keep running; --cleanup removes them.")
            active = Run.objects.filter(id__in=ids, status__in=Run.ACTIVE)
            self.stdout.write(
                f"  {timezone.now():%H:%M:%S} waiting {active.filter(status=Run.QUEUED).count()}, "
                f"running {active.filter(status=Run.RUNNING).count()}"
            )
            time.sleep(15)
        runs = {run.id: run for run in Run.objects.filter(id__in=ids)}
        records = []
        for run_id, kind in started:
            run = runs[run_id]
            records.append(
                {
                    "run": run_id,
                    "kind": kind,
                    "status": run.status,
                    "reason": run.reason,
                    "cases": run.cases_total,
                    "succeeded": run.cases_succeeded,
                    "attempts": run.attempts,
                    "queue_wait_s": seconds(run.created_at, run.started_at),
                    "run_s": seconds(run.started_at, run.finished_at),
                    "total_s": seconds(run.created_at, run.finished_at),
                }
            )
        first = min(run.created_at for run in runs.values())
        last = max((run.finished_at for run in runs.values() if run.finished_at), default=first)
        span = max((last - first) / timedelta(minutes=1), 1e-9)
        cases = sum(record["succeeded"] for record in records)
        self.stdout.write(f"All runs ended after {span:.1f} min: {cases} cases, {cases / span:.1f} cases per minute.")
        for kind in ("compare", "explore", "big explore"):
            group = [record for record in records if record["kind"] == kind]
            if not group:
                continue
            counts = Counter(r["status"] for r in group)
            statuses = ", ".join(f"{status} {count}" for status, count in sorted(counts.items()))
            self.stdout.write(
                f"{kind}: {len(group)} runs ({statuses}), {group[0]['cases']} cases each\n"
                f"  waited  {summary([r['queue_wait_s'] for r in group if r['queue_wait_s'] is not None])}\n"
                f"  ran     {summary([r['run_s'] for r in group if r['run_s'] is not None])}\n"
                f"  in all  {summary([r['total_s'] for r in group if r['total_s'] is not None])}"
            )
        for record in records:
            if record["status"] != Run.COMPLETED:
                self.stdout.write(f"  {record['kind']} run {record['run']} {record['status']}: {record['reason']}")
        if options["report"]:
            with open(options["report"], "w", encoding="utf-8") as handle:
                json.dump(records, handle, indent=2)
