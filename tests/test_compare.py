"""Cross-machine comparison of two campaigns."""

import json
import shutil
from pathlib import Path

import pytest

from greenbench.analysis.compare import agreement, compare_campaigns, to_markdown, verdict

REPO_RESULTS = Path(__file__).resolve().parents[1] / "results"


def test_verdicts_and_agreement():
    assert verdict({"significant": True, "energy_change_pct": -12}) == "lower"
    assert verdict({"significant": True, "energy_change_pct": 8}) == "higher"
    assert verdict({"significant": False, "energy_change_pct": -30}) == "tie"
    assert agreement("lower", "lower") == "agree"
    assert agreement("lower", "tie") == "partial"
    assert agreement("lower", "higher") == "reversal"


def _committed_campaign() -> Path:
    dirs = sorted(d for d in REPO_RESULTS.glob("*") if (d / "analysis.json").exists())
    if not dirs:
        pytest.skip("no committed campaign with an analysis")
    return dirs[0]


def test_compare_campaign_with_itself_and_a_perturbed_copy(tmp_path):
    src = _committed_campaign()
    a, b = tmp_path / "A", tmp_path / "B"
    for d in (a, b):
        d.mkdir()
        for f in ("campaign.json", "analysis.json"):
            shutil.copy(src / f, d / f)

    same = compare_campaigns(a, a)
    s = same["summary"]
    assert s["comparisons"] > 20 and s["agree"] == s["comparisons"] and s["reversal"] == 0
    assert s["spearman_energy_change"] == pytest.approx(1.0)
    assert s["same_recommendation"] == s["recommendation_groups"] > 0

    # Machine B: flip the first significant comparison and drop significance of another.
    an = json.loads((b / "analysis.json").read_text(encoding="utf-8"))
    sig = [r for st in an["studies"] for g in st["groups"] for r in g["rows"] if r.get("significant")]
    sig[0]["energy_change_pct"] = -sig[0]["energy_change_pct"]
    sig[1]["significant"] = False
    (b / "analysis.json").write_text(json.dumps(an), encoding="utf-8")

    cmp = compare_campaigns(a, b)
    s = cmp["summary"]
    assert s["reversal"] == 1 and s["partial"] == 1 and s["agree"] == s["comparisons"] - 2
    flipped = next(c for c in cmp["comparisons"] if c["agreement"] == "reversal")
    assert flipped["config"] == sig[0]["key"]
    md = to_markdown(cmp)
    assert "Cross-machine comparison" in md and "reversal" in md
    # comparing never writes into the campaign directories
    assert sorted(p.name for p in a.iterdir()) == ["analysis.json", "campaign.json"]
