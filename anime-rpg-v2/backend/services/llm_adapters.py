"""
LLM Adapters - Modular adapters and streaming/completion handlers for
OpenAI, OpenRouter, Anthropic, Ollama, and Gemini.
"""
import os
import json
import httpx
from typing import AsyncGenerator
from dotenv import load_dotenv

load_dotenv()


def _resolve_provider_config(
    provider: str,
    api_key: str,
    base_url: str
) -> tuple[str, str]:
    """Devuelve (effective_key, effective_url) para el provider dado."""
    provider = provider.lower()
    _DEFAULTS = {
        "gemini":     ("GEMINI_API_KEY",     "https://generativelanguage.googleapis.com/v1beta/openai/"),
        "openrouter": ("OPENROUTER_API_KEY", "https://openrouter.ai/api/v1"),
        "omniroute":  ("OMNIROUTE_API_KEY",  "http://localhost:20128/v1"),
        "nvidia":     ("NVIDIA_API_KEY",     "https://integrate.api.nvidia.com/v1"),
        "openai":     ("OPENAI_API_KEY",     ""),
        "anthropic":  ("ANTHROPIC_API_KEY",  ""),
        "ollama":     ("",                   "http://localhost:11434"),
    }
    env_var, default_url = _DEFAULTS.get(provider, ("", ""))
    effective_key = api_key or (os.getenv(env_var, "") if env_var else "")
    effective_url = base_url or default_url
    return effective_key, effective_url


def _normalize_model(provider: str, model: str) -> str:
    """Normaliza el nombre del modelo (ej. Gemini necesita prefijo 'gemini-')."""
    model = (model or "").strip()
    if provider == "gemini":
        model = model.lower().replace(" ", "-")
        if not model.startswith("gemini-"):
            model = f"gemini-{model}"
    return model


async def stream_openai(
    messages: list[dict],
    model: str,
    api_key: str,
    base_url: str,
    temperature: float,
    max_tokens: int
) -> AsyncGenerator[dict, None]:
    """Streams responses from OpenAI-compatible APIs (OpenAI, OpenRouter, OmniRoute, Gemini)."""
    from openai import AsyncOpenAI
    client = AsyncOpenAI(api_key=api_key, base_url=base_url or None)
    headers = {}
    if "openrouter" in (base_url or ""):
        headers = {"HTTP-Referer": "http://localhost:5173", "X-Title": "AnimeRPG Local"}
    extra_params = {}
    if "llama" in model.lower() or "nvidia" in (base_url or "").lower() or "omniroute" in (base_url or "").lower():
        extra_params["frequency_penalty"] = 0.4
        extra_params["presence_penalty"] = 0.25
        extra_params["top_p"] = 0.9

    stream = await client.chat.completions.create(
        model=model, messages=messages, temperature=temperature,
        max_tokens=max_tokens, stream=True,
        extra_headers=headers if headers else None,
        **extra_params,
    )
    async for chunk in stream:
        if not chunk.choices:
            continue
        choice = chunk.choices[0]
        delta = choice.delta
        content = getattr(delta, "content", None)
        reasoning = getattr(delta, "reasoning", None) or getattr(delta, "reasoning_content", None)
        if content:
            yield {"type": "content", "text": content}
        elif reasoning:
            yield {"type": "reasoning", "text": reasoning}

        finish_reason = getattr(choice, "finish_reason", None)
        if finish_reason:
            yield {"type": "finish", "reason": finish_reason}
        elif not content and not reasoning:
            yield {"type": "ping"}


def _prepare_messages_for_anthropic(messages: list[dict]) -> tuple[str, list[dict]]:
    """Converts multimodal messages and system prompt for Anthropic Messages API."""
    system_content = ""
    filtered = []
    for msg in messages:
        if msg["role"] == "system":
            c = msg.get("content", "")
            system_content = c if isinstance(c, str) else "\n".join(part.get("text", "") for part in c if part.get("type") == "text")
            continue

        c = msg.get("content", "")
        if isinstance(c, list):
            parts = []
            for item in c:
                if item.get("type") == "text":
                    parts.append({"type": "text", "text": item.get("text", "")})
                elif item.get("type") == "image_url":
                    url = item.get("image_url", {}).get("url", "")
                    if url.startswith("data:"):
                        try:
                            header, b64 = url.split(";base64,", 1)
                            media_type = header.replace("data:", "")
                            parts.append({
                                "type": "image",
                                "source": {
                                    "type": "base64",
                                    "media_type": media_type,
                                    "data": b64
                                }
                            })
                        except Exception:
                            continue
            filtered.append({"role": msg["role"], "content": parts})
        else:
            filtered.append(msg)
    return system_content, filtered


def _prepare_messages_for_ollama(messages: list[dict]) -> list[dict]:
    """Converts multimodal messages for Ollama chat API."""
    out = []
    for m in messages:
        c = m.get("content", "")
        if isinstance(c, list):
            texts = []
            images = []
            for part in c:
                if part.get("type") == "text":
                    texts.append(part.get("text", ""))
                elif part.get("type") == "image_url":
                    url = part.get("image_url", {}).get("url", "")
                    if ";base64," in url:
                        try:
                            images.append(url.split(";base64,", 1)[1])
                        except Exception:
                            pass
            msg_copy = {"role": m["role"], "content": "\n".join(texts)}
            if images:
                msg_copy["images"] = images
            out.append(msg_copy)
        else:
            out.append(m)
    return out


async def stream_anthropic(
    messages: list[dict],
    model: str,
    api_key: str,
    temperature: float,
    max_tokens: int
) -> AsyncGenerator[dict, None]:
    """Streams responses from the Anthropic Claude Messages API."""
    import anthropic
    system_content, filtered = _prepare_messages_for_anthropic(messages)
    client = anthropic.AsyncAnthropic(api_key=api_key)
    async with client.messages.stream(
        model=model, system=system_content, messages=filtered,
        temperature=temperature, max_tokens=max_tokens
    ) as stream:
        async for text in stream.text_stream:
            yield {"type": "content", "text": text}


async def stream_ollama(
    messages: list[dict],
    model: str,
    base_url: str,
    temperature: float,
    max_tokens: int
) -> AsyncGenerator[dict, None]:
    base = (base_url or 'http://localhost:11434').rstrip('/')
    url = f"{base}/api/chat"
    payload = {
        "model": model,
        "messages": _prepare_messages_for_ollama(messages),
        "stream": True,
        "options": {
            "temperature": temperature,
            "num_predict": max_tokens,
            "num_ctx": 16384,
            "repeat_penalty": 1.25,
            "repeat_last_n": 512,
            "stop": ["\n----------------", "\n================", "\n________________", "RequestContext:"],
        }
    }
    async with httpx.AsyncClient(timeout=180.0) as client:
        async with client.stream("POST", url, json=payload) as response:
            if response.status_code >= 400:
                err_bytes = await response.aread()
                try:
                    err_json = json.loads(err_bytes.decode("utf-8", errors="replace"))
                    err_msg = err_json.get("error", err_bytes.decode("utf-8", errors="replace"))
                except Exception:
                    err_msg = err_bytes.decode("utf-8", errors="replace")
                raise ValueError(f"Error de Ollama ({response.status_code}): {err_msg}")

            async for line in response.aiter_lines():
                if line.strip():
                    try:
                        data = json.loads(line)
                        content = data.get("message", {}).get("content", "")
                        if content:
                            yield {"type": "content", "text": content}
                    except json.JSONDecodeError:
                        continue


async def stream_llm_response(
    provider: str,
    model: str,
    api_key: str,
    base_url: str,
    temperature: float,
    max_tokens: int,
    messages: list[dict]
) -> AsyncGenerator[dict, None]:
    """Unified router for streaming responses across supported providers."""
    provider = provider.lower()
    model = _normalize_model(provider, model)
    effective_key, effective_url = _resolve_provider_config(provider, api_key, base_url)

    if provider in ("openai", "openrouter", "omniroute", "gemini", "nvidia"):
        async for chunk in stream_openai(messages, model, effective_key, effective_url, temperature, max_tokens):
            yield chunk
    elif provider == "anthropic":
        async for chunk in stream_anthropic(messages, model, effective_key, temperature, max_tokens):
            yield chunk
    elif provider == "ollama":
        async for chunk in stream_ollama(messages, model, effective_url, temperature, max_tokens):
            yield chunk
    else:
        raise ValueError(f"Provider desconocido: {provider}")


async def complete_llm_response(
    provider: str,
    model: str,
    api_key: str,
    base_url: str,
    temperature: float,
    max_tokens: int,
    messages: list[dict]
) -> str:
    """Non-streaming one-shot completion for background tasks (e.g. memory extraction)."""
    provider = provider.lower()
    model = _normalize_model(provider, model)
    effective_key, effective_url = _resolve_provider_config(provider, api_key, base_url)

    if provider in ("openai", "openrouter", "omniroute", "gemini", "nvidia"):
        from openai import AsyncOpenAI
        client = AsyncOpenAI(api_key=effective_key, base_url=effective_url or None)
        headers = {}
        if "openrouter" in (effective_url or ""):
            headers = {"HTTP-Referer": "http://localhost:5173", "X-Title": "AnimeRPG Local"}
        extra_params = {}
        if "llama" in model.lower() or "nvidia" in (effective_url or "").lower() or "omniroute" in (effective_url or "").lower():
            extra_params["frequency_penalty"] = 0.4
            extra_params["presence_penalty"] = 0.25
            extra_params["top_p"] = 0.9

        resp = await client.chat.completions.create(
            model=model, messages=messages, temperature=temperature,
            max_tokens=max_tokens, stream=False,
            extra_headers=headers if headers else None,
            **extra_params,
        )
        msg_obj = resp.choices[0].message
        return msg_obj.content or getattr(msg_obj, "reasoning", None) or getattr(msg_obj, "reasoning_content", None) or ""
    elif provider == "anthropic":
        import anthropic
        client = anthropic.AsyncAnthropic(api_key=effective_key)
        system_content, filtered = _prepare_messages_for_anthropic(messages)
        resp = await client.messages.create(
            model=model, system=system_content, messages=filtered,
            temperature=temperature, max_tokens=max_tokens
        )
        return resp.content[0].text if resp.content else ""
    elif provider == "ollama":
        base = (effective_url or 'http://localhost:11434').rstrip('/')
        url = f"{base}/api/chat"
        payload = {
            "model": model,
            "messages": _prepare_messages_for_ollama(messages),
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
                "num_ctx": 16384,
                "repeat_penalty": 1.25,
                "repeat_last_n": 512,
                "stop": ["\n----------------", "\n================", "\n________________", "RequestContext:"],
            },
        }
        async with httpx.AsyncClient(timeout=180.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code >= 400:
                try:
                    err_json = resp.json()
                    err_msg = err_json.get("error", resp.text)
                except Exception:
                    err_msg = resp.text
                raise ValueError(f"Error de Ollama ({resp.status_code}): {err_msg}")
            data = resp.json()
            return data.get("message", {}).get("content", "")
    else:
        raise ValueError(f"Provider desconocido: {provider}")
