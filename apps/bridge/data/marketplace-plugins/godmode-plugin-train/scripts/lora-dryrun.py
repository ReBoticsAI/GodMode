#!/usr/bin/env python3
"""Phase-1 LoRA enqueue dry-run for studio dogfood without Unsloth/GPU.

Emits progress markers the host AiTrainingManager parses. Does not produce a
real GGUF; the job still completes so the studio enqueue/status path is
exercisable on Primary Local.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: lora-dryrun.py <spec.json>", file=sys.stderr)
        return 2
    spec_path = Path(sys.argv[1])
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    name = spec.get("adapterName") or spec.get("adapterId") or "adapter"
    print(f"[lora_dryrun] starting dry-run for {name} progress=0%", flush=True)
    for pct in (25, 50, 75, 100):
        time.sleep(0.4)
        print(f"[lora_dryrun] training… progress={pct}%", flush=True)
    print("[lora_dryrun] done (no GGUF written; enable a real backend for adapters)", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
