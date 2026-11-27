"""Plain-language explanation of a finished run, written by Claude.

The solver numbers stay the source of truth: Claude only receives the inputs, the summary,
the verification checks and the warnings of a run that already finished, and is asked to
explain them for a non-specialist. It never produces or changes a result.

Needs ANTHROPIC_API_KEY (read from the environment or from a git-ignored `.env` file).
Without a key the feature reports itself unavailable and the rest of the app is unaffected.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from pydantic import BaseModel, Field

from .runner import ROOT

MODEL = "claude-opus-5-5"

SYSTEM = """You explain results of a finite-element analysis of a cantilever beam to a person \
who is not a structural engineer. The analysis was run with the CalculiX solver and checked \
against beam theory. You receive the inputs and the computed results as JSON.

Rules:
- Use only the numbers in the JSON. Never invent, recompute or round a value differently \
than to 2-3 significant figures. Always give units.
- Short, plain sentences. Explain any technical word the first time you use it.
- Be honest: if a check deviates or a warning is present, say what it means for trusting the result.
- Do not give a certification or sign-off. This is a teaching aid, not a design approval."""


class Explanation(BaseModel):
    headline: str = Field(description="One sentence verdict, max 20 words.")
    what_happens: str = Field(description="2-3 sentences: how the beam bends and where it is most stressed.")
    is_it_safe: str = Field(description="2-3 sentences about the safety factor and what it means.")
    can_we_trust_it: str = Field(description="2-3 sentences: why the verification checks pass or deviate.")
    try_next: list[str] = Field(description="2-3 concrete input changes the user could try next, each with the expected effect.")


class AIUnavailable(Exception):
    """No API key or no SDK: the UI hides the feature."""


def _load_dotenv(path: Path = ROOT / ".env") -> None:
    # Minimal .env reader so no extra dependency is needed. Existing env vars win.
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


def available() -> bool:
    try:
        import anthropic  # noqa: F401
    except ImportError:
        return False
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def build_payload(status: dict, result: dict) -> dict:
    """The facts Claude may use. Large arrays (mesh, curves) are left out."""
    s = result["summary"]
    return {
        "run_name": status.get("name"),
        "inputs": status.get("input"),
        "summary": s,
        "checks": [{k: c[k] for k in ("quantity", "fe", "analytic", "method", "diff_pct", "tolerance_pct", "status", "note")}
                   for c in result["checks"]],
        "modes": result["modes"][:4],
        "warnings": result.get("warnings", []),
    }


def explain(status: dict, result: dict, client=None) -> dict:
    if client is None:
        if not available():
            raise AIUnavailable("Set ANTHROPIC_API_KEY in .env to enable AI explanations.")
        import anthropic
        client = anthropic.Anthropic(timeout=60.0)
    payload = build_payload(status, result)
    response = client.messages.parse(
        model=MODEL,
        max_tokens=4000,
        output_config={"effort": "low"},
        system=SYSTEM,
        messages=[{"role": "user", "content": "Explain this run:\n" + json.dumps(payload, default=str)}],
        output_format=Explanation,
    )
    if response.stop_reason == "refusal" or response.parsed_output is None:
        raise RuntimeError("The AI did not return an explanation.")
    return {"model": MODEL, **response.parsed_output.model_dump()}
