"""AI explanation: request shape and failure handling, with a fake client (no network, no key)."""

import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import explain as ai
from app.main import app

STATUS = {"id": "x", "name": "Steel 1 kN", "input": {"material": "steel", "load_value": 1000}}
RESULT = {
    "summary": {"tip_deflection_mm": 0.382, "safety_factor": 29.6, "verdict": "ok"},
    "checks": [{"quantity": "Tip deflection (mm)", "fe": 0.382, "analytic": 0.384, "method": "Timoshenko",
                "diff_pct": -0.5, "tolerance_pct": 2.0, "status": "pass", "note": "", "extra": 1}],
    "modes": [{"mode": i, "frequency_hz": 40.0 + i} for i in range(1, 9)],
    "warnings": [],
    "surface": {"x": [0.0] * 5000},  # must not be sent
}
PARSED = ai.Explanation(headline="Safe.", what_happens="Bends.", is_it_safe="SF 30.",
                        can_we_trust_it="Checks pass.", try_next=["Use aluminium."])


class FakeMessages:
    def __init__(self, parsed, stop="end_turn"):
        self.parsed, self.stop, self.kwargs = parsed, stop, None

    def parse(self, **kwargs):
        self.kwargs = kwargs
        return SimpleNamespace(stop_reason=self.stop, parsed_output=self.parsed)


def test_payload_has_facts_but_no_mesh():
    p = ai.build_payload(STATUS, RESULT)
    assert p["summary"]["safety_factor"] == 29.6
    assert "surface" not in p and "extra" not in p["checks"][0]
    assert len(p["modes"]) == 4


def test_explain_sends_run_data_and_returns_sections():
    fake = FakeMessages(PARSED)
    out = ai.explain(STATUS, RESULT, client=SimpleNamespace(messages=fake))
    assert out["headline"] == "Safe." and out["model"] == ai.MODEL
    assert fake.kwargs["model"] == "claude-opus-5-5"
    assert fake.kwargs["output_format"] is ai.Explanation
    sent = json.loads(fake.kwargs["messages"][0]["content"].split("\n", 1)[1])
    assert sent["run_name"] == "Steel 1 kN"


def test_refusal_is_an_error():
    fake = FakeMessages(None, stop="refusal")
    with pytest.raises(RuntimeError):
        ai.explain(STATUS, RESULT, client=SimpleNamespace(messages=fake))


def test_no_key_means_unavailable(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert ai.available() is False
    with pytest.raises(ai.AIUnavailable):
        ai.explain(STATUS, RESULT)
    c = TestClient(app)
    assert c.get("/api/health").json()["ai"] is False
    assert c.post("/api/runs/does-not-exist/explain").status_code in (400, 404)
