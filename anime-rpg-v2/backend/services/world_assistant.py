"""Turno del asistente de creación de mundos.

Sin base de datos ni HTTP. El LLM entra como función inyectada (llm_call),
así las pruebas simulan al modelo y nunca gastan tokens.
"""
import json
import re

from services.llm_adapters import complete_llm_response

MAX_HISTORIAL = 12
TIPOS_DE_MUNDO = ("story_chat", "visual_novel")
LIMITES = {
    "name": 150,
    "description": 2000,
    "rules": 4000,
    "tone": 300,
    "visual_style": 500,
    "image_prompt": 1000,
}
CAMPOS_BORRADOR = ("name", "description", "rules", "tone", "world_type", "visual_style", "image_prompt")

SYSTEM_PROMPT = """Eres un asistente que ayuda a crear un mundo para un juego de rol.
Haz una pregunta concreta cada vez, o propón un valor para los campos que el usuario ya haya dado.
Responde SOLO con un objeto JSON, sin texto antes ni después, con esta forma:
{"reply": "<texto para el usuario, en español>", "draft": {"name": "...", "description": "...", "rules": "...", "tone": "...", "world_type": "story_chat" o "visual_novel", "visual_style": "...", "image_prompt": "..."}}
En "draft" incluye solo los campos que cambian. world_type solo puede ser "story_chat" o "visual_novel"."""


class AssistantError(Exception):
    """Base de los errores controlados del asistente."""


class AssistantOutputError(AssistantError):
    """El modelo respondió, pero no con el formato esperado."""


class AssistantUnavailableError(AssistantError):
    """El modelo no respondió (red, proveedor caído, tiempo agotado)."""


def _extrae_json(raw: str) -> dict:
    texto = raw.strip()
    bloque = re.search(r"```(?:json)?\s*(\{.*\})\s*```", texto, re.DOTALL)
    if bloque:
        texto = bloque.group(1)
    else:
        inicio = texto.find("{")
        fin = texto.rfind("}")
        if inicio == -1 or fin == -1 or fin < inicio:
            raise AssistantOutputError("La respuesta no contiene JSON.")
        texto = texto[inicio:fin + 1]
    try:
        data = json.loads(texto)
    except json.JSONDecodeError as exc:
        raise AssistantOutputError("JSON inválido en la respuesta.") from exc
    if not isinstance(data, dict):
        raise AssistantOutputError("La respuesta JSON no es un objeto.")
    return data


def parse_assistant_output(raw: str, borrador_previo: dict) -> tuple[str, dict]:
    """Lee la respuesta del modelo y devuelve (texto para el usuario, borrador actualizado).

    Reglas: solo se aceptan los campos del borrador; un tipo de mundo fuera de la lista
    conserva el anterior; los textos se recortan a su límite.
    """
    data = _extrae_json(raw)
    reply = data.get("reply")
    if not isinstance(reply, str) or not reply.strip():
        raise AssistantOutputError("Falta el campo reply.")
    cambios = data.get("draft") or {}
    if not isinstance(cambios, dict):
        raise AssistantOutputError("El campo draft debe ser un objeto.")

    borrador = dict(borrador_previo)
    for campo in CAMPOS_BORRADOR:
        if campo not in cambios:
            continue
        valor = cambios[campo]
        if campo == "world_type":
            if valor in TIPOS_DE_MUNDO:
                borrador[campo] = valor
            continue
        if isinstance(valor, str):
            borrador[campo] = valor[:LIMITES[campo]]
    return reply.strip(), borrador


async def run_assistant_turn(config: dict, historial: list, borrador: dict, llm_call=complete_llm_response):
    """Un turno: envía al modelo el borrador y los últimos mensajes, y devuelve (reply, borrador)."""
    recorte = historial[-MAX_HISTORIAL:]
    system = SYSTEM_PROMPT + "\n\nBORRADOR ACTUAL:\n" + json.dumps(borrador, ensure_ascii=False)
    mensajes = [{"role": "system", "content": system}]
    mensajes += [{"role": m["role"], "content": m["content"]} for m in recorte]
    try:
        raw = await llm_call(
            provider=config["provider"],
            model=config["model"],
            api_key=config.get("api_key") or "",
            base_url=config.get("base_url") or "",
            temperature=config.get("temperature", 0.7),
            max_tokens=config.get("max_tokens", 800),
            messages=mensajes,
        )
    except Exception as exc:
        raise AssistantUnavailableError("El modelo no respondió.") from exc
    return parse_assistant_output(raw, borrador)
