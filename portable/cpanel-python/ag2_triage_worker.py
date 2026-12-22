"""
Optional AG2 (AutoGen) multi-agent triage microservice for Easypanel VPS.

WARNING:
  Do NOT run this inside cPanel shared hosting WSGI workers (2 GB RAM / 30 Entry Processes).
  Deploy it as a separate container on Easypanel VPS behind HTTPS + HMAC signature verification.

Compatible with:
  - AG2 v1.0+ (`pip install "ag2[openai]"`, Python >= 3.11)
  - Optional legacy fallback note: AG2 Classic (`pip install "autogen[openai]"`) uses
    ConversableAgent / GroupChatManager from `autogen`.

Hard safety invariants:
  - Agents are strictly ADVISORY: they never approve entities, release donations, publish
    fact-checks, or access Phase 2 (Personas y mascotas).
  - Always call GET /api/v1/ai/budget on ayudaecuador.online before invoking paid LLM rounds.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.request
from typing import Any

CORE_API_BASE = os.environ.get("AYUDA_CORE_API_URL", "https://app.ayudaecuador.online").rstrip("/")
HMAC_SECRET = os.environ.get("AG2_WORKER_HMAC_SECRET", "").strip()
LLM_MODEL = os.environ.get("AG2_MODEL", "gpt-4o-mini")


def verify_hmac(timestamp: str, raw_body: bytes, signature_header: str) -> bool:
    if not HMAC_SECRET or not timestamp or not signature_header.startswith("sha256="):
        return False
    try:
        if abs(time.time() - int(timestamp)) > 300:
            return False
    except ValueError:
        return False
    expected = "sha256=" + hmac.new(
        HMAC_SECRET.encode("utf-8"),
        f"{timestamp}.".encode("utf-8") + raw_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature_header)


def fetch_ai_budget() -> dict[str, Any]:
    url = f"{CORE_API_BASE}/api/v1/ai/budget"
    try:
        with urllib.request.urlopen(url, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return {"available": False, "reserve_only_critical": True}


def run_advisory_triage(sanitized_text: str, province: str = "", source_ref: str = "") -> dict[str, Any]:
    """
    Runs a bounded 4-role advisory review:
      1. TriageAgent            — classifies severity (life/access/water/shelter/supplies)
      2. SourceCrossrefAgent    — lists official sources to check (SNGR, ECU 911, MTDH, Asamblea)
      3. PiiFraudRedactorAgent  — flags fraud signals, bank accounts, unverified claims
      4. HumanGateSummaryAgent  — produces a short Spanish checklist for a human reviewer
    """
    budget = fetch_ai_budget()
    if budget.get("ai_blocked") is True:
        return {
            "status": "deferred_budget_gate",
            "human_gate_required": True,
            "summary": "Cuota de IA alcanzada en core. Se escala directamente a revisión humana.",
        }

    # Check if AG2 package is installed in this VPS container
    ag2_available = False
    try:
        import ag2  # type: ignore  # noqa: F401
        ag2_available = True
    except ImportError:
        ag2_available = False

    if not ag2_available or not os.environ.get("OPENAI_API_KEY"):
        return {
            "status": "advisory_stub_ready",
            "ag2_installed": ag2_available,
            "llm_configured": bool(os.environ.get("OPENAI_API_KEY")),
            "human_gate_required": True,
            "province": province,
            "source_ref": source_ref,
            "roles_pipeline": [
                "TriageAgent (clasifica urgencia humanitaria)",
                "SourceCrossrefAgent (contrasta contra MTDH / Asamblea / SNGR / RSS)",
                "PiiFraudRedactorAgent (detecta cuentas bancarias, teléfonos y suplantación)",
                "HumanGateSummaryAgent (resume checklist para aprobador humano)",
            ],
            "note": "Instala requirements-ag2-vps.txt y define OPENAI_API_KEY en el VPS Easypanel para activar llamadas LLM reales.",
        }

    # AG2 v1.0+ execution scaffold (strictly bounded max_turns, no autonomous write tools)
    # Keep MCP connectors strictly READ-ONLY against ayudaecuador.online:
    #   - GET /api/v1/public/centers.geojson
    #   - GET /api/v1/sources?tier=1
    #   - GET /api/v1/intelligence/feeds
    # Never expose Phase 2 (/api/v2/reunification/*) or mutation endpoints to AG2.
    return {
        "status": "ready_for_ag2_v1_mcp_toolkit",
        "model": LLM_MODEL,
        "ag2_installed": True,
        "mcp_read_only_tools": [
            f"{CORE_API_BASE}/api/public/centers",
            f"{CORE_API_BASE}/api/v1/sources?tier=1",
            f"{CORE_API_BASE}/api/v1/intelligence/feeds",
            f"{CORE_API_BASE}/api/v1/agent-playbook.json",
        ],
        "human_gate_required": True,
        "sanitized_preview": sanitized_text[:400],
    }


# Optional FastAPI server entrypoint for Easypanel VPS (`uvicorn ag2_triage_worker:app --port 8080`)
try:
    from fastapi import FastAPI, Header, HTTPException, Request  # type: ignore

    app = FastAPI(title="ayudaecuador AG2 Advisory Triage Worker", version="1.0.0")

    @app.get("/health")
    async def health() -> dict[str, Any]:
        return {"ok": True, "service": "ag2-triage-worker", "phase2_isolated": True}

    @app.post("/triage")
    async def triage(
        request: Request,
        x_ayuda_timestamp: str = Header(default=""),
        x_ayuda_signature: str = Header(default=""),
    ) -> dict[str, Any]:
        raw = await request.body()
        if not verify_hmac(x_ayuda_timestamp, raw, x_ayuda_signature):
            raise HTTPException(status_code=401, detail="Firma HMAC inválida o vencida.")
        payload = json.loads(raw.decode("utf-8"))
        return run_advisory_triage(
            sanitized_text=str(payload.get("sanitized_text", "")),
            province=str(payload.get("province", "")),
            source_ref=str(payload.get("source_ref", "")),
        )
except ImportError:
    app = None
