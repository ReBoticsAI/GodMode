#!/usr/bin/env python3
"""Phase-1 Autoresearch scratch_budget dry-run trainer.

Reads the host job-spec JSON, emits progress=NN% lines, writes metrics.json
under outputDir, and exits 0. Not a real GPU trainer. Replace via a Local
backend when overnight novel-model loops are ready.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: scratch-budget-dryrun.py <spec.json>", file=sys.stderr)
        return 2
    spec_path = Path(sys.argv[1])
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    output_dir = Path(str(spec.get("outputDir") or "."))
    output_dir.mkdir(parents=True, exist_ok=True)
    budget = float(spec.get("budgetSeconds") or 30)
    # Keep dry-run short even when budget is large.
    steps = 4
    sleep_s = min(max(budget / steps, 0.2), 2.0)
    print("[scratch_budget] dry-run scaffold (no GPU). progress=0%", flush=True)
    for i in range(1, steps + 1):
        time.sleep(sleep_s)
        pct = int((i / steps) * 100)
        print(f"[scratch_budget] step {i}/{steps} progress={pct}%", flush=True)
    metrics = {
        "metric": "val_loss",
        "value": 2.5,
        "direction": "lower",
        "dry_run": True,
        "backend": "scratch_budget",
    }
    (output_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps({"ok": True, "metrics": metrics}), flush=True)
    print("progress=100%", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
