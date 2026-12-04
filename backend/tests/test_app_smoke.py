"""Cheap smoke test: the real app answers a CORS preflight and a quote.

Catches framework/dependency breakage that crashes every request before our code runs, e.g.
opentelemetry-api 1.46.0 with FastAPI's built-in telemetry (500 on OPTIONS /v1/quotes).
Run it against any new environment: `python -m pytest -q tests/test_app_smoke.py`.
"""

import importlib.metadata as metadata

from fastapi.testclient import TestClient

from app.db import Base, engine
from app.main import app


def test_preflight_and_quote_do_not_crash():
    Base.metadata.create_all(engine)  # startup sweep needs the tables when this test runs alone
    with TestClient(app, raise_server_exceptions=False) as client:
        preflight = client.options(
            "/v1/quotes",
            headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
        )
        assert preflight.status_code == 200, preflight.text

        quote = client.post("/v1/quotes", json={"items": [{"sku": "immunity-shield", "quantity": 1}]})
        assert quote.status_code == 200, quote.text
        assert quote.json()["merchandise_total_mad"] == 240


def test_installed_versions_match_the_pins():
    """The environment running the tests is the pinned one (fails if pip resolved something else)."""
    pinned = {
        "fastapi": "0.162.4",
        "starlette": "1.10.0",
        "opentelemetry-api": "1.45.2",
        "uvicorn": "0.55.0",
        "pydantic": "2.14.3",
    }
    assert {name: metadata.version(name) for name in pinned} == pinned
