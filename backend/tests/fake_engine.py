# SPDX-License-Identifier: MIT
"""An engine for tests: each case's outcome comes from the study document."""

from pathlib import Path

from runs.engine import CaseOutcome, CaseRecord, NotReady, Progress


class FakeEngine:
    """``document["test"]["cases"]`` lists "ok", "fail" or "slow" per case."""

    calls: list[tuple] = []
    before_case = None

    def __init__(self):
        self.state: dict[Path, dict] = {}

    def prepare(self, document, directory):
        plan = document.get("test", {})
        if plan.get("not_ready"):
            raise NotReady(plan["not_ready"])
        self.state.setdefault(directory, {"cases": list(plan.get("cases", ["ok"])), "results": {}})
        return len(self.state[directory]["cases"])

    def pending(self, directory, *, retry_failed):
        results = self.state[directory]["results"]
        return [
            i
            for i in range(len(self.state[directory]["cases"]))
            if i not in results or (retry_failed and results[i] == "failed")
        ]

    def run_case(self, directory, index, *, timeout, retry_failed):
        FakeEngine.calls.append((directory.name, index, retry_failed))
        if FakeEngine.before_case:
            FakeEngine.before_case(index)
        kind = self.state[directory]["cases"][index]
        if kind == "slow":
            return CaseOutcome(False, f"Case {index + 1} took longer than {timeout:.0f} seconds and was stopped.")
        self.state[directory]["results"][index] = "failed" if kind == "fail" else "succeeded"
        if kind == "fail":
            self.state[directory]["cases"][index] = "ok"  # a retry succeeds
        return CaseOutcome(True)

    def progress(self, directory):
        values = list(self.state[directory]["results"].values())
        return Progress(len(self.state[directory]["cases"]), values.count("succeeded"), values.count("failed"))

    def cases(self, directory, only=None):
        results = self.state[directory]["results"]
        records = []
        for index, _ in enumerate(self.state[directory]["cases"]):
            if only is not None and index not in only:
                continue
            status = results.get(index, "unfinished")
            energy = None
            if status == "succeeded":
                energy = {
                    "engine": "epsm_rc",
                    "complete": True,
                    "annual": True,
                    "boundary": "space_heating_and_fans",
                    "requirements": [],
                    "annual_delivered_energy_kwh": 1000.0 + index,
                    "delivered_by_carrier": {"district_heating": 1000.0 + index},
                    "scalars": {"space_heating_demand_kwh": 1200.0},
                    "units": {},
                    "energy_class": {"etal_kwh_m2": 98.5, "letter": "D", "uses": ["space_heating", "hot_water"]},
                }
            records.append(
                CaseRecord(
                    index=index,
                    building_id="b1",
                    scenario_id="baseline",
                    engine="epsm_rc",
                    weather_id="smhi-2024",
                    status=status,
                    error="Engine stopped: no heating system" if status == "failed" else "",
                    energy=energy,
                    bundle=f"plan/artifacts/{index}/bundle" if energy else "",
                )
            )
        return records

    def versions(self):
        return {"epsm_workflows": "test"}
