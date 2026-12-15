"""
Entradas de mundo (lorebooks) y estado de escena.

El mundo deja de ser dos bloques de texto que se recortan: se guarda en trozos
con palabras clave y solo entra al prompt lo que el turno necesita. El estado de
escena dice quién está presente según el último turno, para que el modelo no
tenga que adivinarlo.
"""
import re
import unicodedata
from typing import Optional

MAX_ENTRIES = 6
MAX_BODY_CHARS = 900

# Etiquetas de diálogo soportadas: 💬 Nombre | "..." y @Nombre: ...
DIALOGUE_TAG = re.compile(r"💬\s*([^|:\n]{2,40}?)\s*\|")
AT_DIALOGUE_TAG = re.compile(r"^[ \t]*[@\uFF20]\s*([^:\n\uFF1A]{2,40}?)[ \t]*[:\uFF1A]", re.MULTILINE)
_NARRATOR_SPEAKERS = {"narrador", "narradora", "narrator", "narracion", "narración"}


def _plain(text: str) -> str:
    """Minúsculas y sin acentos, para comparar palabras clave."""
    if not text:
        return ""
    normalizado = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in normalizado if not unicodedata.combining(c))


def split_keywords(raw: str) -> list[str]:
    return [k.strip() for k in re.split(r"[,;|]", raw or "") if k.strip()]


async def load_world_entries(db, world_id: Optional[int]) -> list[dict]:
    """Devuelve todas las entradas del mundo, las fijas primero."""
    if not world_id:
        return []
    cur = await db.execute(
        "SELECT id, entry_title, section, body, keywords, always_on "
        "FROM world_entries WHERE world_id = ? "
        "ORDER BY always_on DESC, id ASC",
        (world_id,),
    )
    return [dict(r) for r in await cur.fetchall()]


def select_entries(entries: list[dict], text: str, limit: int = MAX_ENTRIES) -> list[dict]:
    """Filtra por palabras clave. Las marcadas always_on entran siempre."""
    plano = _plain(text)
    elegidas = []
    for entrada in entries:
        if entrada.get("always_on"):
            elegidas.append(entrada)
            continue
        claves = [k for k in split_keywords(entrada.get("keywords", "")) if len(k) >= 2]
        if any(_plain(k) in plano for k in claves):
            elegidas.append(entrada)
    return elegidas[:limit]


def build_entries_block(entries: list[dict]) -> str:
    """Texto para el prompt. Vacío si no hay entradas seleccionadas."""
    if not entries:
        return ""
    lineas = ["## ENTRADAS DEL MUNDO (solo las que aplican a este turno):"]
    for entrada in entries:
        cabecera = entrada["entry_title"]
        if entrada.get("section"):
            cabecera += f" · {entrada['section']}"
        lineas.append(f"- **{cabecera}**: {entrada['body'][:MAX_BODY_CHARS]}")
    lineas.append("Aplica estas reglas tal cual. Si dos se contradicen, gana la más específica.")
    return "\n".join(lineas)


def detect_present_cast(
    history: list[dict],
    cast_members: Optional[list[dict]] = None,
    ai_name: str = "",
    limit: int = 4,
) -> list[str]:
    """Quién habló en el último turno del asistente, por sus etiquetas 💬 o @Nombre:."""
    presentes: list[str] = []
    for mensaje in reversed(history[-3:]):
        if mensaje.get("role") != "assistant":
            continue
        contenido = mensaje.get("content", "")
        hallados = DIALOGUE_TAG.findall(contenido) or AT_DIALOGUE_TAG.findall(contenido)
        for nombre in hallados:
            nombre = nombre.strip()
            if not nombre or _plain(nombre) in _NARRATOR_SPEAKERS:
                continue
            if nombre not in presentes:
                presentes.append(nombre)
        if presentes:
            break
    if not presentes and ai_name:
        presentes.append(ai_name)
    return presentes[:limit]


def build_presence_block(presentes: list[str]) -> str:
    """Texto para el prompt. Vacío si no hay nadie identificado."""
    if not presentes:
        return ""
    return (
        "## ESTADO DE LA ESCENA\n"
        f"Personajes presentes según el último turno: {', '.join(presentes)}.\n"
        "- Todos los presentes intervienen con su línea 💬 Nombre | \"...\".\n"
        "- No narres que alguien presente se marcha, y no traigas a quien no está.\n"
        "- Si el jugador se dirige a uno en concreto, ese responde primero y el resto reacciona."
    )
