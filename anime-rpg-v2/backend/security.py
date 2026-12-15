import os
import time
import secrets
from collections import defaultdict
from fastapi import Header, HTTPException, Request

_limits = defaultdict(list)
_RATE_LIMIT = int(os.getenv("ANIMERPG_RATE_LIMIT", "30"))
_RATE_WINDOW = 60.0
_CLEANUP_INTERVAL = 300.0  # Clean stale IPs every 5 minutes
_last_cleanup = time.monotonic()


def verify_api_key(request: Request, x_api_key: str = Header(default="")) -> None:
    expected = os.getenv("ANIMERPG_API_KEY", "").strip()
    if expected:
        if not secrets.compare_digest(x_api_key, expected):
            raise HTTPException(status_code=401, detail="No autorizado: API key invalida")
    else:
        # If no API key is configured, allow only local loopback calls to avoid exposing the instance on public IPs
        client_host = request.client.host if request.client else ""
        if client_host not in ("127.0.0.1", "::1", "localhost", "testclient"):
            # If accessed from external network without an API key configured, require setting one
            raise HTTPException(
                status_code=401,
                detail="Acceso denegado: Servidor expuesto externamente sin ANIMERPG_API_KEY configurada en .env"
            )


def rate_limit(request: Request) -> None:
    global _last_cleanup
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()

    # Periodic cleanup of inactive IPs to avoid memory leak / RAM exhaustion
    if now - _last_cleanup > _CLEANUP_INTERVAL:
        stale_keys = [ip for ip, timestamps in _limits.items() if not timestamps or (now - timestamps[-1] >= _RATE_WINDOW)]
        for ip in stale_keys:
            del _limits[ip]
        _last_cleanup = now

    # Filter timestamps within the rate window
    valid_times = [t for t in _limits[client] if now - t < _RATE_WINDOW]
    if len(valid_times) >= _RATE_LIMIT:
        raise HTTPException(status_code=429, detail="Demasiadas solicitudes. Intenta de nuevo en un momento.")

    valid_times.append(now)
    _limits[client] = valid_times