"""Validate and unblind the M4 score sheet without changing the submitted ratings."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
from statistics import mean
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
DIMENSIONS = {
    "correctness": "correctness_1_to_5",
    "traceability": "traceability_1_to_5",
    "scope_sufficiency": "scope_sufficiency_1_to_5",
    "actionability": "actionability_1_to_5",
}


def load_scores(raw):
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def summarize():
    paths = {
        "score_sheet": ROOT / "reviewer" / "scores.csv",
        "private_mapping": ROOT / "private-arm-map.json",
        "frozen_cases": ROOT / "cases.json",
        "run_summary": ROOT / "execution-summary.json",
        "original_packet": ROOT / "reviewer-packet.zip",
    }
    mapping = json.loads(paths["private_mapping"].read_text(encoding="utf-8"))
    if len(mapping) != 4 or set(mapping.values()) != {"A", "B", "C", "D"}:
        raise ValueError("Mapping must identify each of the four arms exactly once")
    cases = json.loads(paths["frozen_cases"].read_text(encoding="utf-8"))
    holdouts = [case["id"] for case in cases]
    if len(holdouts) != 7 or len(set(holdouts)) != 7 or "decision" in holdouts:
        raise ValueError("Expected the seven unique frozen holdout questions")
    expected = {(submission, unit) for submission in mapping for unit in ["decision", *holdouts]}
    rows = load_scores(paths["score_sheet"].read_bytes())
    actual = [(row["submission"], row["unit"]) for row in rows]
    if len(actual) != len(expected) or set(actual) != expected:
        raise ValueError("Each frozen submission and unit must be scored once")
    with ZipFile(paths["original_packet"]) as archive:
        blank = load_scores(archive.read("scores.csv"))
    if {(row["submission"], row["unit"]) for row in blank} != expected or any(
        row[column] for row in blank for column in DIMENSIONS.values()
    ):
        raise ValueError("Delivered blank score template does not match the submitted identifiers")

    grouped = {}
    for row in rows:
        is_decision = row["unit"] == "decision"
        grades = {}
        for dimension, column in DIMENSIONS.items():
            value = row[column].strip()
            if dimension == "actionability" and not is_decision:
                if value:
                    raise ValueError("Actionability must be blank outside the decision")
            else:
                if value not in {"1", "2", "3", "4", "5"}:
                    raise ValueError(f"Invalid score for {row['submission']} {row['unit']} {column}")
                grades[dimension] = int(value)
        severe = row["severe_error"].strip().lower()
        if severe not in {"yes", "no"}:
            raise ValueError("Every result must explicitly record whether it has a severe error")
        grouped.setdefault(mapping[row["submission"]], {})[row["unit"]] = {
            "scores": grades,
            "severe_error": severe == "yes",
            "notes": row["notes"],
        }

    execution = json.loads(paths["run_summary"].read_text(encoding="utf-8"))
    cost = {row["arm"]: row for row in execution["rows"]}
    result = {}
    for arm in sorted(grouped):
        units = grouped[arm]
        study = [units[key] for key in holdouts]
        dimensions = [d for d in DIMENSIONS if d != "actionability"]
        result[arm] = {
            "submission": next(submission for submission, assigned in mapping.items() if assigned == arm),
            "decision": units["decision"]["scores"],
            "decision_unweighted_mean": mean(units["decision"]["scores"].values()),
            "holdout_mean_by_dimension": {d: mean(row["scores"][d] for row in study) for d in dimensions},
            "holdout_unweighted_mean": mean(row["scores"][d] for row in study for d in dimensions),
            "severe_errors": [unit for unit, row in units.items() if row["severe_error"]],
            "measured_run": {key: cost[arm][key] for key in
                             ("modelCalls", "totalTokens", "elapsedMs", "effectiveReuse")},
            "units": units,
        }
    return {
        "submitted_score_sheets": 1,
        "scored_units": len(rows),
        "holdout_units_per_arm": len(holdouts),
        "basis_release": execution["basisReleaseId"],
        "score_interpretation": "Decision and holdouts evaluated separately; equal-weight means are descriptive only.",
        "input_sha256": {key: hashlib.sha256(path.read_bytes()).hexdigest() for key, path in paths.items()},
        "arms": result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--aggregate-only", action="store_true", help="omit private mapping and verbatim reviewer notes")
    result = summarize()
    if parser.parse_args().aggregate_only:
        for arm in result["arms"].values():
            del arm["submission"]
            del arm["units"]
        result["input_sha256"].pop("score_sheet")
        result["input_sha256"].pop("private_mapping")
    print(json.dumps(result, ensure_ascii=False, indent=2))
