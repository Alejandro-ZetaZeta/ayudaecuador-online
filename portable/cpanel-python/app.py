"""
Lightweight pure-stdlib WSGI bridge for ayudaecuador.online on cPanel shared hosting.

Why pure stdlib?
  - Respects cPanel limits: 2 GB RAM, max 30 Entry Processes, short WSGI timeouts.
  - Zero heavy native wheels; cold start < 150 ms; memory footprint < 25 MB.
  - Keeps full AG2 (AutoGen) multi-agent execution off shared hosting, delegating
    optional deep triage to an isolated Easypanel VPS worker via signed HTTPS.

Security invariants:
  - Never approves centers, emergencies, or donations autonomously.
  - Never stores or processes Phase 2 (Personas y mascotas) records.
  - Redacts Ecuadorian phones, C.I./RUC-like numbers, and bank accounts before forwarding.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Callable, Iterable
from urllib.parse import urlparse

MAX_BODY_BYTES = 64 * 1024  # 64 KB cap to protect cPanel RAM

# Basic LOPDP-aligned redaction patterns
PHONE_RE = re.compile(r"(?:\+?593[\s-]?|0)(?:9\d[\s-]?\d{3}[\s-]?\d{4}|[2-7][\s-]?\d{3}[\s-]?\d{4})")
BANK_ACCOUNT_RE = re.compile(r"\b(?:cuenta|cta|ahorros?|corriente)[:\s#°nro.-]{0,16}\d{6,14}\b", re.IGNORECASE)
LONG_ID_RE = re.compile(r"\b\d{10}(?:\d{3})?\b")

CRITICAL_TERMS = (
    "rescate", "atrapad", "herid", "niños", "enferm", "fiebre", "hospital",
    "inundaci", "derrumbe", "puente", "vía cerrada", "via cerrada", "aluvión",
    "aluvion", "sin agua", "desamparad", "emergencia médica", "helicóptero",
)
HIGH_TERMS = ("agua", "medic", "alimento", "colch", "pañal", "albergue", "refugio", "cocina")
PHASE2_BLOCKED_TERMS = ("desaparecid", "persona perdida", "menor extraviad", "mascota perdida", "reunificaci")


def redact_sensitive(text: str) -> tuple[str, list[str]]:
    flags: list[str] = []
    out = text or ""
    if PHONE_RE.search(out):
        out = PHONE_RE.sub("[teléfono oculto]", out)
        flags.append("phone_redacted")
    if BANK_ACCOUNT_RE.search(out):
        out = BANK_ACCOUNT_RE.sub("[cuenta bancaria oculta]", out)
        flags.append("bank_account_redacted")
    if LONG_ID_RE.search(out):
        out = LONG_ID_RE.sub("[documento oculto]", out)
        flags.append("id_number_redacted")
    return out, flags


def rule_triage(text: str) -> dict:
    clean_text, redactions = redact_sensitive(text)
    lower = clean_text.lower()

    if any(term in lower for term in PHASE2_BLOCKED_TERMS):
        return {
            "mode": "phase2_firewall_blocked",
            "severity": "blocked_phase2",
            "route": "/api/v2/reunification/cases (isolated, human only)",
            "redactions": redactions,
            "ai_required": False,
            "human_gate_required": True,
            "note": "Fase 2 (Personas y mascotas) está aislada de WSGI, AG2 y MCP externos.",
        }

    critical_hits = [t for t in CRITICAL_TERMS if t in lower]
    high_hits = [t for t in HIGH_TERMS if t in lower]

    if critical_hits:
        severity = "critical"
        ai_recommended = True
    elif high_hits:
        severity = "high"
        ai_recommended = False
    else:
        severity = "routine"
        ai_recommended = False

    return {
        "mode": "deterministic_rules",
        "severity": severity,
        "matched_terms": (critical_hits + high_hits)[:8],
        "sanitized_text": clean_text[:1000],
        "redactions": redactions,
        "ai_required": ai_recommended,
        "human_gate_required": True,
        "ecu911_reminder": severity == "critical",
    }


def _is_https_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
        return parsed.scheme == "https" and bool(parsed.hostname) and parsed.hostname not in {"localhost", "127.0.0.1", "0.0.0.0"}
    except Exception:
        return False


def forward_to_ag2_vps(payload: dict) -> dict:
    """Forwards sanitized critical payloads to an optional Easypanel VPS AG2 worker."""
    worker_url = os.environ.get("AG2_WORKER_URL", "").strip()
    hmac_secret = os.environ.get("AG2_WORKER_HMAC_SECRET", "").strip()
    if not worker_url or not _is_https_url(worker_url) or not hmac_secret:
        return {
            "forwarded": False,
            "reason": "AG2_WORKER_URL (HTTPS) o AG2_WORKER_HMAC_SECRET no configurados; se mantiene triage por reglas.",
        }

    body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    ts = str(int(time.time()))
    sig = hmac.new(hmac_secret.encode("utf-8"), f"{ts}.".encode("utf-8") + body_bytes, hashlib.sha256).hexdigest()

    req = urllib.request.Request(
        worker_url,
        data=body_bytes,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "X-Ayuda-Timestamp": ts,
            "X-Ayuda-Signature": f"sha256={sig}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = resp.read(MAX_BODY_BYTES).decode("utf-8", errors="replace")
            return {"forwarded": True, "status": resp.status, "worker_response": json.loads(raw) if raw.startswith("{") else raw[:400]}
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        return {"forwarded": False, "reason": f"Worker VPS no disponible (degradación elegante a reglas): {exc.__class__.__name__}"}


def _json_response(start_response: Callable, status: str, payload: dict) -> Iterable[bytes]:
    body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
    headers = [
        ("Content-Type", "application/json; charset=utf-8"),
        ("Content-Length", str(len(body))),
        ("X-Content-Type-Options", "nosniff"),
        ("Cache-Control", "no-store"),
    ]
    start_response(status, headers)
    return [body]


def _read_json(environ: dict) -> tuple[dict | None, str | None]:
    try:
        length = int(environ.get("CONTENT_LENGTH") or "0")
    except ValueError:
        return None, "Content-Length inválido."
    if length < 0 or length > MAX_BODY_BYTES:
        return None, "Cuerpo excede el límite seguro de 64 KB."
    raw = environ["wsgi.input"].read(length) if length > 0 else b"{}"
    try:
        data = json.loads(raw.decode("utf-8"))
        return (data if isinstance(data, dict) else {}), None
    except Exception:
        return None, "JSON inválido."


def application(environ: dict, start_response: Callable) -> Iterable[bytes]:
    method = environ.get("REQUEST_METHOD", "GET").upper()
    path = (environ.get("PATH_INFO") or "/").rstrip("/") or "/"

    if method == "GET" and path in {"/", "/health"}:
        return _json_response(
            start_response,
            "200 OK",
            {
                "ok": True,
                "service": "ayudaecuador-cpanel-python-bridge",
                "runtime": "python-wsgi-stdlib",
                "ag2_worker_configured": bool(os.environ.get("AG2_WORKER_URL", "").strip()),
                "core_api_base": os.environ.get("AYUDA_CORE_API_URL", "https://app.ayudaecuador.online"),
                "phase2_isolated": True,
                "human_gate_enforced": True,
            },
        )

    if method == "GET" and path == "/manifest":
        return _json_response(
            start_response,
            "200 OK",
            {
                "name": "ayudaecuador.online — Bridge Python WSGI (cPanel)",
                "license": "MITNC-1.0",
                "endpoints": [
                    "GET /health",
                    "GET /manifest",
                    "POST /rules/triage",
                    "POST /sources/redact-check",
                    "POST /ag2/enqueue",
                ],
                "notes": [
                    "No ejecutes loops multi-agente AG2 dentro de Passenger WSGI en hosting compartido (2 GB RAM / 30 Entry Processes).",
                    "Usa /ag2/enqueue para delegar solo casos críticos saneados hacia un worker AG2 en VPS/Easypanel.",
                ],
            },
        )

    if method == "POST" and path == "/rules/triage":
        data, err = _read_json(environ)
        if err or data is None:
            return _json_response(start_response, "400 Bad Request", {"error": err})
        text = str(data.get("text", "")).strip()
        if len(text) < 3:
            return _json_response(start_response, "400 Bad Request", {"error": "Envía al menos 3 caracteres en 'text'."})
        return _json_response(start_response, "200 OK", rule_triage(text))

    if method == "POST" and path == "/sources/redact-check":
        data, err = _read_json(environ)
        if err or data is None:
            return _json_response(start_response, "400 Bad Request", {"error": err})
        clean, flags = redact_sensitive(str(data.get("text", "")))
        return _json_response(start_response, "200 OK", {"sanitized_text": clean[:4000], "redactions": flags})

    if method == "POST" and path == "/ag2/enqueue":
        expected_token = os.environ.get("BRIDGE_API_TOKEN", "").strip()
        provided_auth = environ.get("HTTP_AUTHORIZATION", "").strip()
        if expected_token and not hmac.compare_digest(provided_auth, f"Bearer {expected_token}"):
            return _json_response(start_response, "401 Unauthorized", {"error": "Token Bearer requerido."})

        data, err = _read_json(environ)
        if err or data is None:
            return _json_response(start_response, "400 Bad Request", {"error": err})

        triage = rule_triage(str(data.get("text", "")))
        if triage.get("severity") == "blocked_phase2":
            return _json_response(start_response, "403 Forbidden", triage)
        if not triage.get("ai_required"):
            return _json_response(
                start_response,
                "200 OK",
                {
                    "queued": False,
                    "reason": "Resuelto por reglas deterministas para ahorrar cuota de IA.",
                    "triage": triage,
                },
            )

        envelope = {
            "source_ref": str(data.get("source_ref", ""))[:120],
            "province": str(data.get("province", ""))[:80],
            "sanitized_text": triage["sanitized_text"],
            "redactions": triage["redactions"],
            "severity": triage["severity"],
            "human_gate_required": True,
        }
        dispatch = forward_to_ag2_vps(envelope)
        return _json_response(start_response, "202 Accepted" if dispatch.get("forwarded") else "200 OK", {"triage": triage, "dispatch": dispatch})

    return _json_response(start_response, "404 Not Found", {"error": "Ruta no encontrada en el bridge WSGI."})
