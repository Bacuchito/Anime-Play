"""
LLM Configuration router — Providers, presets, and model configuration management.
"""
import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException
import aiosqlite

from database import get_db
from models import (
    LLMConfigUpdate, LLMConfigOut,
    LLMPresetCreate, LLMPresetUpdate, LLMPresetOut
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["llm-config"])

AVAILABLE_PROVIDERS = {
    "omniroute": {
        "name": "OmniRoute (Local Gateway)",
        "models": [
            "auto/coding:free",
            "auto/best-free",
            "auto",
            "auto/claude-sonnet",
        ],
        "requires_key": False,
        "base_url": "http://localhost:20128/v1",
    },
    "openrouter": {
        "name": "OpenRouter",
        "models": [
            "google/gemini-2.5-flash",
            "deepseek/deepseek-v4-flash-0731",
            "deepseek/deepseek-chat",
            "openai/gpt-4o-mini",
            "openai/gpt-4o",
            "anthropic/claude-3.5-sonnet",
            "anthropic/claude-3-haiku",
            "meta-llama/llama-3.1-8b-instruct:free",
            "google/gemini-flash-1.5",
            "mistralai/mistral-7b-instruct:free",
        ],
        "requires_key": True,
        "base_url": "https://openrouter.ai/api/v1",
    },
    "openai": {
        "name": "OpenAI",
        "models": ["gpt-4o-mini", "gpt-4o", "gpt-3.5-turbo"],
        "requires_key": True,
        "base_url": "",
    },
    "anthropic": {
        "name": "Anthropic",
        "models": ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"],
        "requires_key": True,
        "base_url": "",
    },
    "ollama": {
        "name": "Ollama (Local / Remoto)",
        "models": [
            "hf.co/cognitivecomputations/Dolphin-2.9.3-Mistral-Nemo-12B-GGUF:Q4_K_M",
            "mistral-nemo",
            "huihui_ai/qwen2.5-abliterate:14b",
            "qwen3.8-27b",
            "llama3.2",
            "llama3.1",
            "mistral",
            "phi3",
            "gemma2",
        ],
        "requires_key": False,
        "base_url": "http://localhost:11434",
    },
    "gemini": {
        "name": "Google Gemini (Directo Oficial)",
        "models": [
            "gemini-3.5-flash-lite",
            "gemini-3.5-flash",
            "gemini-3-flash-preview",
            "gemini-3.6-flash",
            "gemini-3.1-flash-lite",
            "gemini-flash-latest",
        ],
        "requires_key": True,
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai/",
    },
    "nvidia": {
        "name": "NVIDIA NIM (Build Directo)",
        "models": [
            "meta/llama-3.2-11b-vision-instruct",
            "openai/gpt-oss-20b",
            "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
            "z-ai/glm-5.3-flash",
        ],
        "requires_key": True,
        "base_url": "https://integrate.api.nvidia.com/v1",
    },
}


def validate_base_url(url_str: str) -> None:
    if not url_str or not url_str.strip():
        return
    import socket
    import ipaddress
    from urllib.parse import urlparse

    try:
        u = urlparse(url_str.strip())
    except Exception:
        raise HTTPException(status_code=400, detail="base_url malformada")

    if u.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="Esquema no permitido. Solo http y https son válidos.")

    host = (u.hostname or "").lower().strip()
    if not host:
        raise HTTPException(status_code=400, detail="Host no válido en base_url")

    port = u.port or (443 if u.scheme == "https" else 80)

    # Permitir expresamente Ollama local u OmniRoute en puertos autorizados
    if host in ("localhost", "127.0.0.1", "::1"):
        if port in (11434, 20128, 8000, 8080):
            return
        raise HTTPException(status_code=400, detail="Acceso a servicios locales en puertos no autorizados restringido.")

    # Resolver DNS para evitar que dominios o hostnames apunten a redes internas o metadata cloud
    try:
        addr_info = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise HTTPException(status_code=400, detail=f"No se pudo resolver el host: {host}")

    for family, _, _, _, sockaddr in addr_info:
        ip_str = sockaddr[0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            continue

        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or str(ip) == "169.254.169.254"
        ):
            raise HTTPException(
                status_code=400,
                detail="base_url apunta a una red privada, interna o servicio de metadatos no permitido (SSRF protegido)"
            )


def _mask_config(d: dict) -> dict:
    """Enmascara el campo api_key para no exponer credenciales en la respuesta."""
    if d.get("api_key"):
        d["api_key"] = "********"
    return d


@router.get("/api/llm/providers")
async def get_providers():
    return AVAILABLE_PROVIDERS


@router.get("/api/llm/config", response_model=LLMConfigOut)
async def get_config(db: aiosqlite.Connection = Depends(get_db)):
    cursor = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Config no encontrada")
    return _mask_config(dict(row))


@router.put("/api/llm/config", response_model=LLMConfigOut)
async def update_config(
    payload: LLMConfigUpdate, db: aiosqlite.Connection = Depends(get_db)
):
    data = payload.model_dump(exclude_none=True)
    if data.get("api_key") in (None, "", "********"):
        data.pop("api_key", None)
    if data.get("base_url"):
        validate_base_url(data["base_url"])
    if not data:
        cursor = await db.execute("SELECT * FROM llm_config WHERE id = 1")
        return _mask_config(dict(await cursor.fetchone()))

    data["updated_at"] = "datetime('now')"
    set_clause = ", ".join(f"{k} = ?" for k in data if k != "updated_at")
    set_clause += ", updated_at = datetime('now')"
    values = [v for k, v in data.items() if k != "updated_at"] + [1]

    await db.execute(f"UPDATE llm_config SET {set_clause} WHERE id = ?", values)
    await db.commit()

    cursor = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    row = await cursor.fetchone()
    return _mask_config(dict(row))


# ─── LLM Presets Management ───────────────────────────────────────────────────

@router.get("/api/llm/presets", response_model=List[LLMPresetOut])
async def list_presets(db: aiosqlite.Connection = Depends(get_db)):
    cursor = await db.execute("SELECT * FROM llm_presets ORDER BY is_active DESC, updated_at DESC")
    rows = await cursor.fetchall()
    results = []
    for r in rows:
        d = dict(r)
        d["is_active"] = bool(d.get("is_active", 0))
        results.append(_mask_config(d))
    return results


@router.post("/api/llm/presets", response_model=LLMPresetOut)
async def create_preset(payload: LLMPresetCreate, db: aiosqlite.Connection = Depends(get_db)):
    data = payload.model_dump()
    if data.get("base_url"):
        validate_base_url(data["base_url"])
    is_act = 1 if data.get("is_active") else 0
    if is_act:
        await db.execute("UPDATE llm_presets SET is_active = 0")

    cur = await db.execute("""
        INSERT INTO llm_presets (name, provider, model, api_key, base_url, temperature, max_tokens, context_messages, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        data["name"].strip(), data["provider"].strip(), data["model"].strip(),
        data.get("api_key", ""), data.get("base_url", ""),
        data["temperature"], data["max_tokens"], data["context_messages"], is_act
    ))
    preset_id = cur.lastrowid

    if is_act:
        await db.execute("""
            UPDATE llm_config SET provider = ?, model = ?, api_key = ?, base_url = ?, temperature = ?, max_tokens = ?, context_messages = ?, updated_at = datetime('now')
            WHERE id = 1
        """, (
            data["provider"].strip(), data["model"].strip(), data.get("api_key", ""),
            data.get("base_url", ""), data["temperature"], data["max_tokens"], data["context_messages"]
        ))
    await db.commit()

    cur2 = await db.execute("SELECT * FROM llm_presets WHERE id = ?", (preset_id,))
    res = dict(await cur2.fetchone())
    res["is_active"] = bool(res.get("is_active", 0))
    return _mask_config(res)


@router.put("/api/llm/presets/{preset_id}", response_model=LLMPresetOut)
async def update_preset(preset_id: int, payload: LLMPresetUpdate, db: aiosqlite.Connection = Depends(get_db)):
    cur = await db.execute("SELECT * FROM llm_presets WHERE id = ?", (preset_id,))
    row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Preset no encontrado")

    data = payload.model_dump(exclude_none=True)
    if data.get("api_key") in (None, "", "********"):
        data.pop("api_key", None)
    if data.get("base_url"):
        validate_base_url(data["base_url"])

    if "is_active" in data and data["is_active"]:
        await db.execute("UPDATE llm_presets SET is_active = 0")
        data["is_active"] = 1
    elif "is_active" in data:
        data["is_active"] = 0

    if data:
        data["updated_at"] = "datetime('now')"
        set_clause = ", ".join(f"{k} = ?" for k in data if k != "updated_at")
        set_clause += ", updated_at = datetime('now')"
        vals = [v for k, v in data.items() if k != "updated_at"] + [preset_id]
        await db.execute(f"UPDATE llm_presets SET {set_clause} WHERE id = ?", vals)

        cur_check = await db.execute("SELECT * FROM llm_presets WHERE id = ?", (preset_id,))
        updated_dict = dict(await cur_check.fetchone())
        if updated_dict.get("is_active"):
            await db.execute("""
                UPDATE llm_config SET provider = ?, model = ?, api_key = ?, base_url = ?, temperature = ?, max_tokens = ?, context_messages = ?, updated_at = datetime('now')
                WHERE id = 1
            """, (
                updated_dict["provider"], updated_dict["model"], updated_dict.get("api_key", ""),
                updated_dict.get("base_url", ""), updated_dict["temperature"], updated_dict["max_tokens"], updated_dict["context_messages"]
            ))
        await db.commit()

    cur2 = await db.execute("SELECT * FROM llm_presets WHERE id = ?", (preset_id,))
    res = dict(await cur2.fetchone())
    res["is_active"] = bool(res.get("is_active", 0))
    return _mask_config(res)


@router.delete("/api/llm/presets/{preset_id}")
async def delete_preset(preset_id: int, db: aiosqlite.Connection = Depends(get_db)):
    cur = await db.execute("SELECT * FROM llm_presets WHERE id = ?", (preset_id,))
    row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Preset no encontrado")
    await db.execute("DELETE FROM llm_presets WHERE id = ?", (preset_id,))
    await db.commit()
    return {"ok": True, "deleted_id": preset_id}


@router.post("/api/llm/presets/{preset_id}/activate", response_model=LLMConfigOut)
async def activate_preset(preset_id: int, db: aiosqlite.Connection = Depends(get_db)):
    cur = await db.execute("SELECT * FROM llm_presets WHERE id = ?", (preset_id,))
    row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Preset no encontrado")
    preset = dict(row)

    await db.execute("UPDATE llm_presets SET is_active = 0")
    await db.execute("UPDATE llm_presets SET is_active = 1 WHERE id = ?", (preset_id,))

    await db.execute("""
        UPDATE llm_config SET provider = ?, model = ?, api_key = ?, base_url = ?, temperature = ?, max_tokens = ?, context_messages = ?, updated_at = datetime('now')
        WHERE id = 1
    """, (
        preset["provider"], preset["model"], preset.get("api_key", ""),
        preset.get("base_url", ""), preset["temperature"], preset["max_tokens"], preset["context_messages"]
    ))
    await db.commit()

    cur_cfg = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    cfg = dict(await cur_cfg.fetchone())
    return _mask_config(cfg)
