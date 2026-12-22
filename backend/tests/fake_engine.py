# SPDX-License-Identifier: MIT
"""An engine for tests: each case's outcome comes from the study document."""

from pathlib import Path

from runs import renovation
from runs.engine import CaseOutcome, CaseRecord, NotReady, Progress


def fake_rows(document, index):
    """epsm-like result rows for a package study: baseline, then every package's stages."""
    names = {"envelope": "Envelope", "heat_pump": "Heat pump", "deep": "Deep", "windows_ftx": "Windows and FTX"}
    ids = renovation.package_ids(document, names)

    def row(package, stage, stage_name, year, delivered, carbon, cost, measures):
        return {
            "building": "b1",
            "package": package,
            "stage": stage,
            "stage_name": stage_name,
            "year": year,
            "status": "complete",
            "measures": tuple(measures),
            "engine": "epsm_rc",
            "reference_area_m2": 100.0,
            "delivered_kwh": delivered,
            "delivered_kwh_m2": delivered / 100,
            "energy_saving_kwh": 20000.0 + index - delivered,
            "carbon_a1_a5_kgco2e": carbon,
            "carbon_b4_kgco2e": 0.0,
            "carbon_b6_kgco2e": delivered * 0.05 * 50,
            "carbon_c_kgco2e": float("nan") if carbon else 0.0,
            "carbon_total_kgco2e": None if carbon else delivered * 2.5,
            "carbon_saving_kgco2e": None,
            "carbon_payback_years": None,
            "investment": cost,
            "energy_cost_per_year": delivered * 1.2,
            "global_cost": cost + delivered * 1.2 * 30,
            "cost_payback_years": 12.0 if cost else None,
            "currency": "SEK",
            # epsm rows carry coverage as a dict, with only some keys given here.
            "coverage": {
                "energy": "covered",
                "carbon_a1_a5": "covered",
                "carbon_c": "incomplete" if carbon else "covered",
            },
            "missing": ("C3 factor of mineral wool is missing",) if carbon else (),
            "not_applicable": (),
            "limits": ("uncalibrated costs",),
        }

    rows = [row("Baseline", 0, "Baseline", 2027, 20000.0 + index, 0.0, 0.0, [])]
    for package in renovation.block(document)["packages"]:
        if package["kind"] == "staged":
            for step, stage in enumerate(package["stages"], 1):
                inner = stage["package"]
                label = names.get(inner.get("package_id"), inner.get("name"))
                rows.append(
                    row(
                        package["name"],
                        step,
                        label,
                        stage["year"],
                        20000.0 - 4000 * step,
                        3000.0 * step,
                        400000.0 * step,
                        inner.get("measures", []),
                    )
                )
        else:
            name = names.get(package.get("package_id"), package.get("name"))
            rows.append(row(name, 1, name, 2027, 15000.0, 5000.0, 600000.0, package.get("measures", [])))
    return [renovation.shape_row(r, ids) for r in rows]


class FakeEngine:
    """``document["test"]["cases"]`` lists "ok", "fail" or "slow" per case."""

    calls: list[tuple] = []
    before_case = None

    def __init__(self):
        self.state: dict[Path, dict] = {}

    def prepare(self, document, directory, *, max_cases):
        plan = document.get("test", {})
        if plan.get("not_ready"):
            raise NotReady(plan["not_ready"])
        self.state.setdefault(
            directory, {"cases": list(plan.get("cases", ["ok"])), "results": {}, "document": document}
        )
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
                    rows=fake_rows(self.state[directory]["document"], index)
                    if energy and renovation.block(self.state[directory]["document"]) is not None
                    else None,
                )
            )
        return records

    def versions(self):
        return {"epsm_workflows": "test"}
