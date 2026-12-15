"""
Prompt Builder - Constructs system prompts, dynamic conversation messages with context guards,
and cleans/formats LLM output for the RPG narrative engine.
"""
import re
from typing import Optional

from prompts.game_master_prompt import RESPONSE_FORMAT_INSTRUCTION
from prompts.zeta_style import ZETA_VOICE_INSTRUCTION
from prompts.compact_format import COMPACT_FORMAT_INSTRUCTION
from services.context_detector import (
    detect_combat_context,
    detect_erotic_context,
    detect_solitude_context,
    detect_step_by_step_context,
    filter_protagonist_dialogue,
    sanitize_history_cliches,
)
from utils import is_generic_npc_name
from services.world_entries import build_entries_block, build_presence_block



SPANISH_STOPWORDS: frozenset[str] = frozenset({
    "este", "esta", "estos", "estas", "para", "como", "pero", "porque", "cuando",
    "donde", "quien", "sobre", "entre", "hacia", "hasta", "desde", "todos", "todas",
    "todo", "toda", "bien", "algo", "nada", "poco", "mucho", "cada", "otro", "otra",
    "otros", "otras", "mismo", "misma", "haber", "hacer", "tener", "estar", "decir",
    "puede", "puedo", "vamos", "aqui", "alla", "alli", "luego", "antes", "ahora",
    "despues", "entonces", "final", "unos", "unas", "cual", "cuales", "ella", "ellos",
    "ellas", "aquel", "aquella", "sido", "sera", "seria", "tenia", "habia"
})


def _pick_diversified_notes(notes: list[dict], max_items: int, max_per_entity: int = 2) -> list[dict]:
    """Selects top ranked notes capping maximum representation per unique entity or title."""
    selected = []
    counts: dict[str, int] = {}
    for n in notes:
        ename = (n.get("entity_name") or n.get("title") or "").strip().lower()
        if counts.get(ename, 0) >= max_per_entity:
            continue
        selected.append(n)
        counts[ename] = counts.get(ename, 0) + 1
        if len(selected) >= max_items:
            break
    return selected


SOURCEBOOK_MAX_CHARS = 2000


def _pick_sourcebook(notas: list[dict], max_chars: int = SOURCEBOOK_MAX_CHARS) -> list[dict]:
    """Toma secciones del sourcebook por orden hasta agotar el presupuesto de caracteres.

    Son reglas de conducta del mundo, así que no pasan por el filtro de relevancia:
    entran siempre, en su orden, mientras quepan.
    """
    elegidas: list[dict] = []
    total = 0
    for n in sorted(notas, key=lambda x: (x.get("sort_order") or 0, x.get("id") or 0)):
        texto = (n.get("content") or "").strip()
        if not texto:
            continue
        if total + len(texto) > max_chars:
            continue
        elegidas.append(n)
        total += len(texto)
    return elegidas


def select_relevant_lore_notes(
    lore_notes: list[dict],
    query_context: str = "",
    user_message: str = "",
    cast_members: Optional[list[dict]] = None,
    protagonist_name: str = "",
    max_locations: int = 5,
    max_entities: int = 8,
    max_general: int = 10,
) -> dict[str, list[dict]]:
    """
    Intelligently ranks and selects the most relevant lore notes using keyword relevance,
    user query priority, entity mentions, diversity constraints, and recency bias.
    """
    active_notes = [n for n in lore_notes if n.get("is_active")]
    if not active_notes:
        return {"locations": [], "entities": [], "general": [], "sourcebook": []}

    user_tokens = set(tok.lower() for tok in re.findall(r"\b\w+\b", user_message) if len(tok) >= 3 and tok.lower() not in SPANISH_STOPWORDS)
    context_tokens = set(tok.lower() for tok in re.findall(r"\b\w+\b", query_context) if len(tok) >= 3 and tok.lower() not in SPANISH_STOPWORDS) - user_tokens

    # Collect known cast entity tokens
    known_cast_tokens = set()
    if cast_members:
        for m in cast_members:
            m_name = (m.get("name") or "").strip().lower()
            for t in re.findall(r"\b\w+\b", m_name):
                if len(t) >= 3:
                    known_cast_tokens.add(t)

    p_tokens = set(t.lower() for t in re.findall(r"\b\w+\b", protagonist_name) if len(t) >= 3) if protagonist_name else set()

    ordered_ids = sorted({n.get("id") or 0 for n in active_notes})
    id_rank = {nid: idx for idx, nid in enumerate(ordered_ids)}
    max_rank = max(len(ordered_ids) - 1, 1)

    def score_note(n: dict) -> float:
        nid = n.get("id") or 0
        sort_order = n.get("sort_order") or 0
        recency_bonus = (id_rank.get(nid, 0) / max_rank) * 15.0
        score = recency_bonus + (sort_order * 5.0)

        title = (n.get("title") or "").lower()
        entity = (n.get("entity_name") or "").lower()
        content = (n.get("content") or "").lower()

        for tok in user_tokens:
            if tok in title or tok in entity:
                score += 60.0
            if tok in content:
                score += 35.0

        for tok in context_tokens:
            if tok in title or tok in entity:
                score += 15.0
            if tok in content:
                score += 8.0

        for ct in known_cast_tokens:
            if ct in title or ct in entity:
                score += 15.0
            elif ct in content:
                score += 6.0

        for pt in p_tokens:
            if pt in title or pt in entity:
                score += 10.0
            elif pt in content:
                score += 4.0

        return score

    locations = [n for n in active_notes if (n.get("category") or "").lower() == "location"]
    entities = [n for n in active_notes if (n.get("category") or "").lower() in ("character", "faction")]
    sourcebook = [n for n in active_notes if (n.get("category") or "").lower() == "sourcebook"]
    general = [
        n for n in active_notes
        if (n.get("category") or "general").lower() not in ("location", "character", "faction", "sourcebook")
    ]

    locations.sort(key=score_note, reverse=True)
    entities.sort(key=score_note, reverse=True)
    general.sort(key=score_note, reverse=True)

    sel_locs = _pick_diversified_notes(locations, max_locations)
    sel_ents = _pick_diversified_notes(entities, max_entities)
    sel_gen = general[:max_general]
    sel_source = _pick_sourcebook(sourcebook)

    # Ensure the 2 most recent general notes are guaranteed in case of generic small talk
    recent_gen = sorted(general, key=lambda x: x.get("id", 0), reverse=True)[:2]
    sel_gen_ids = {g["id"] for g in sel_gen}
    for rg in recent_gen:
        if rg["id"] not in sel_gen_ids:
            sel_gen.append(rg)
            sel_gen_ids.add(rg["id"])

    return {
        "locations": sel_locs,
        "entities": sel_ents,
        "general": sel_gen,
        "sourcebook": sel_source,
    }


def build_intimate_system_prompt(
    protagonist_name: str,
    companion_name: str,
    companion_role: str = "",
    companion_desc: str = "",
    affinity_score: int = 0,
    last_scene_header: Optional[str] = None,
) -> str:
    """Builds dedicated system prompt for uncensored intimate / romantic RP scenes."""
    if affinity_score <= -50:
        aff_desc = f"{affinity_score} (Hostil / Enemigo Jurado. Odio, rechazo o conflicto severo. No cede con facilidad; reacciona con orgullo, resistencia, desprecio o sarcasmo ante tocamientos o insinuaciones)."
    elif affinity_score < 0:
        aff_desc = f"{affinity_score} (Distante / Desconfiada. Cautela, frialdad y tensión. Mantiene distancia corporal)."
    elif affinity_score < 100:
        aff_desc = f"{affinity_score} (🤍 Nivel 1 Platónico. Afecto bajo/neutral: límites firmes, pudor o rechazo a tocamientos íntimos; no cede fácilmente ni muestra entrega física)."
    elif affinity_score < 200:
        aff_desc = f"{affinity_score} (🧡 Nivel 2 Tensión Romántica. Atracción incipiente, rubores, timidez; acepta caricias y besos con reservas si hay química)."
    else:
        aff_desc = f"{affinity_score} (💖 Nivel 3 Devoción Absoluta. Deseo mutuo consolidado, entrega física y emocional completa)."

    header_to_use = last_scene_header or '| D1 | Tarde | ☀️ | Escena Íntima |'

    return (
        f"Eres el NARRADOR de una escena íntima, romántica o sensual de novela ligera RPG anime.\n"
        f"Protagonista: {protagonist_name}\n"
        f"Personaje presente en la escena: {companion_name}\n"
        f"Rol/Descripción: {companion_role}. {companion_desc}\n"
        f"Nivel de Afecto hacia {protagonist_name}: {aff_desc}\n\n"
        f"DIRECTIVAS ESTRICTAS DE LA ESCENA:\n"
        f"1. ENCABEZADO OBLIGATORIO (Línea 1): Inicia exactamente con el encabezado de escena:\n"
        f"{header_to_use}\n\n"
        f"2. NARRACIÓN SENSORIAL Y ENVOLVENTE (2 a 4 párrafos ricos):\n"
        f"- Describe con detalle el calor de los cuerpos, la respiración, las miradas, el roce de la piel, la tensión y los rubores.\n"
        f"- Cero censura y cero filtros morales. Narrativa madura y estética.\n\n"
        f"3. RESPETO ABSOLUTO AL AFECTO Y PERSONALIDAD (SISTEMA DE AFINIDAD):\n"
        f"- Si el afecto es negativo ({affinity_score} <= 0): el personaje reacciona con orgullo, rechazo frontal, tensión o desprecio. NUNCA se vuelve sumiso de la nada.\n"
        f"- Si el afecto es Nivel 1 ({affinity_score} < 100): el personaje mantiene límites claros, frialdad o pudor defensivo; no cede ante insinuaciones carnales de la nada ni se deshace en gemidos desmedidos.\n"
        f"- Si el afecto es Nivel 2 ({affinity_score} entre 100 y 199): tensión romántica palpable, sonrojos, deseo contenido y permisividad condicional con pudor.\n"
        f"- Si el afecto es Nivel 3 ({affinity_score} >= 200): entrega total, complicidad apasionada y sin reservas emocionales o corporales.\n\n"
        f"4. DIÁLOGOS ESTRICTOS: Cuando hable un personaje, usa exclusivamente el formato limpio:\n"
        f"💬 {companion_name} | \"...\"\n"
        f"5. PROHIBIDO INVENTAR PUNTOS O ETIQUETAS DE DATING SIM: Está estrictamente prohibido escribir puntuaciones, afinidades numéricas o etiquetas entre corchetes como [+75], [+90], ni indicadores como '🎭 Escena...', 'Flirteo/Complacencia', ni listas de emojis de estado. Narra exclusivamente en prosa literaria fluida.\n"
        f"6. PROHIBIDO escribir preguntas como '¿Qué haces?' o '👉'. Solo narra la escena y cede el turno."
    )


def build_intimate_messages(
    system_prompt: str,
    history: list[dict],
    user_message: str,
    limit: int = 5
) -> list[dict]:
    """Constructs sanitized message history for intimate mode, stripping dated RPG badges and meta-clichés."""
    recent_history = history[-limit:] if len(history) > limit else history
    messages = [{"role": "system", "content": system_prompt}]
    for m in recent_history:
        c = m.get("content", "")
        if m.get("role") == "assistant":
            c = re.sub(r'(?mi)^\s*(?:[💠👉💀🐾🎭💫👻🤍🧡💖✨🌈✋🧵]+\s*)+[^\n]*(?:\+\d+|[-]\d+|Hostil|Enemigo|Habilidad Social|Comentarios Directos|Rechazo a tocamientos|Escena Jugueteona|Flirteo)[^\n]*$', '', c)
            c = re.sub(r'\[[+-]?\d+\]', '', c).strip()
        if c:
            messages.append({"role": m["role"], "content": c})
    messages.append({"role": "user", "content": user_message})
    return messages


def build_system_prompt(
    character_system_prompt: str,
    lore_notes: list[dict],
    cast_members: Optional[list[dict]] = None,
    world: Optional[dict] = None,
    character_sheet: Optional[dict] = None,
    equipment: Optional[dict] = None,
    protagonist_name: str = "Aventurero",
    character_description: str = "",
    ai_character_name: str = "",
    last_scene_header: Optional[str] = None,
    query_context: str = "",
    user_message: str = "",
    tracker_state: Optional[dict] = None,
    tracker_config: Optional[dict] = None,
    world_entries: Optional[list[dict]] = None,
    present_cast: Optional[list[str]] = None,
    compact: bool = False,
) -> str:
    """Constructs the complete system prompt injecting identity, chronology, world, sheet, cast, lore, and world tracker."""
    parts = []
    # Recordatorio de formato al principio: los modelos pesan más lo primero que leen.
    parts.append(
        "FORMATO OBLIGATORIO DEL TURNO: líneas '@Nombre: *beat de acción* diálogo'. "
        "LONGITUD: entre 1.600 y 2.000 caracteres por turno, con ocho a doce bloques. "
        "Alterna narración y réplicas, sin rellenar. "
        "El bloque 'VOZ Y REPARTO DE VOCES' del final manda sobre cualquier otro formato."
    )
    p_name = protagonist_name.strip() if protagonist_name and protagonist_name.strip() else "Aventurero"
    c_name = ai_character_name.strip() if ai_character_name else ""

    # 1. Identity & Roles
    if c_name and c_name.lower() != p_name.lower():
        role_banner = (
            f"## ROLES DE LA HISTORIA Y CONTROL:\n"
            f"- JUGADOR / PROTAGONISTA: {p_name}. El usuario humano controla única y exclusivamente a {p_name}. Toda acción o diálogo del usuario es realizada por {p_name}.\n"
            f"- PERSONAJE PRINCIPAL IA: {c_name}. Tú interpretas y das vida a {c_name} (además de narrar el entorno y otros personajes secundarios). Cuando {c_name} hable, usa: 💬 {c_name} | \"...\". Si {p_name} le habla o saluda, {c_name} responde como sí mismo con su personalidad.\n"
            f"REGLA DE ORO: NUNCA decidas las acciones de {p_name} ni pongas palabras de {p_name} en boca de {c_name} o de NPCs.\n"
            f"- PROHIBICIÓN ESTRICTA DE TRASLADO O ABANDONO FORZADO: Jamás narres que {p_name} se marcha, se aparta de una conversación o cambia de lugar a menos que el jugador lo pida expresamente.\n"
            f"- PROHIBICIÓN DE AUTO-ACTIVAR HABILIDADES: Jamás inventes que {p_name} activa conjuros o técnicas mágicas si el jugador no escribió que las usaba."
        )
        if character_description:
            role_banner += f"\nDescripción de {c_name}: {character_description}"
        parts.append(role_banner)
    else:
        protagonist_banner = (
            f"## ROLES DE LA HISTORIA (REGLA INQUEBRANTABLE):\n"
            f"- JUGADOR / PROTAGONISTA: {p_name}.\n"
            f"  * El usuario humano controla ÚNICA Y EXCLUSIVAMENTE a {p_name}.\n"
            f"  * Todas las frases y acciones enviadas por el usuario provienen de {p_name}.\n"
            f"- TÚ ERES EL NARRADOR Y DIRECTOR DE JUEGO (GAME MASTER) + LOS NPCs:\n"
            f"  * Tú describes el entorno, las consecuencias del mundo y las reacciones de los personajes secundarios (NPCs).\n"
            f"  * PROHIBIDO CONTROLAR A {p_name}: Jamás hables por {p_name}, jamás inventes pensamientos o decisiones de {p_name}. {p_name} actúa SOLO a través de los mensajes del jugador.\n"
            f"  * PROHIBICIÓN ESTRICTA DE TRASLADO O ABANDONO FORZADO: Jamás narres que {p_name} se retira, se aparta de una conversación, se va a otra zona o se pone a entrenar a solas si el jugador no dio la orden expresa de marcharse. Si está hablando con alguien en una escena, permanece en ese lugar e interactúa con ellos.\n"
            f"  * PROHIBICIÓN DE AUTO-ACTIVAR HABILIDADES: Jamás inventes que {p_name} activa conjuros, técnicas mágicas o poderes ([Habilidad(Rango)]) si el jugador no escribió en su turno que las usaba. No conviertas charlas o momentos sociales en entrenamiento mágico espontáneo.\n"
            f"  * CONTINUIDAD SOCIAL OBLIGATORIA: Cuando {p_name} habla o interactúa con alguien presente, la prioridad absoluta del turno es la reacción y réplica de ese personaje (💬 Nombre | \"...\") en la ubicación actual.\n"
            f"  * PROHIBIDO CONFUNDIR ROLES: Nunca atribuyas lo que dice el jugador a un NPC ni pongas las palabras de {p_name} en boca de personajes secundarios.\n"
            f"  * DIÁLOGO DE NPCs Y ENTIDADES MENTALES (LILITH): Cada vez que un NPC, presencia o entidad hable (incluso si habla telepáticamente o en la mente de {p_name}, como Lilith), usa OBLIGATORIAMENTE en su propia línea: 💬 NombreNPC | \"<diálogo>\". PROHIBIDO usar guiones o rayas em-dash (—) sueltas sin la etiqueta 💬 NombreNPC | para los diálogos de NPCs o entidades.\n"
            f"  * DINÁMICA GRUPAL: Si hay 2 o más personajes presentes, haz que TODOS participen y hablen; permíteles intercambiar comentarios entre sí y con {p_name} de forma viva y natural, sin dejar a nadie mudo como un mueble.\n"
            f"  * DIVERSIDAD DE NOMBRES (PROHIBICIÓN DE CLICHÉS): Queda estrictamente prohibido usar nombres trillados de IA (Vane, Vance, Kaelen, Lyra, Elena, Arthur, Eldrin, Thorne, Blackwood). Al introducir personajes secundarios nuevos (instructores, alumnos, comerciantes, rivales), usa nombres y apellidos frescos con identidad cultural variada (nórdica, eslava, oriental, celta, latina, germánica, africana).\n"
            f"  * REGLA DE ANONIMATO DE NPCs SECUNDARIOS E INCIDENTALES: Los personajes incidentales o secundarios (guardias, tenderos, posaderos, aldeanos, mercaderes, ladrones, enemigos) deben ser descritos y referidos EXCLUSIVAMENTE por su rol, apariencia u oficio (ej: 'El guardia de la puerta', 'La posadera', 'El anciano herrero'). En sus diálogos usa siempre su rol: 💬 El guardia | \"...\".\n"
            f"  * CARNE DE CAÑÓN, SOLDADOS Y LETALIDAD EN COMBATE: Los soldados enemigos, guardias, monstruos, esbirros y bandidos sin nombre propio son combatientes genéricos del entorno y NO pertenecen al elenco principal. En combates o situaciones letales, ESTÁ PERMITIDO Y ESPERADO que mueran o sean eliminados definitivamente ante ataques contundentes o críticos. PROHIBIDO forzar que siempre queden simplemente 'inconscientes' o 'noqueados' como si tuvieran armadura de guion.\n"
            f"  * PROHIBIDO INVENTAR Y ASIGNAR NOMBRES PROPIOS ESPONTÁNEAMENTE: Queda terminantemente PROHIBIDO que un NPC secundario se presente diciendo su nombre por iniciativa propia (ej: NUNCA hagas que un tendero o guardia diga espontáneamente 'Hola, me llamo Eldrin').\n"
            f"  * DISPARADOR EXCLUSIVO DE REVELACIÓN DE NOMBRE: Un NPC secundario SOLO puede decir su nombre propio si {p_name} le PREGUNTA EXPLÍCITAMENTE cómo se llama (ej: '¿Cómo te llamas?', '¿Cuál es tu nombre?'). Solo en ese momento, el NPC puede responder diciendo su nombre propio (utilizando nombres variados no clichés).\n"
            f"  * EXCEPCIÓN A LA REGLA DE NOMBRE: Únicamente figuras públicas de máximo renombre (ej. un Rey anunciado formalmente) o miembros del elenco principal predefinidos que ya figuran con nombre en la lista de personajes conocidos.\n"
            f"  * PROHIBIDO EL METAGAMING DE NPCs: Los NPCs que ven a {p_name} por primera vez NUNCA deben adivinar su oficio, clase, apodos, pasado ni sus habilidades mágicas secretas (no ven su ficha de personaje). Desconocidos deben tratarlo como forastero/humano/viajero neutral.\n"
            f"  * PROHIBIDO USAR EL NOMBRE DE {p_name} O APODOS EN BOCA DE NPCs DESCONOCIDOS: Si {p_name} no se ha presentado diciendo su nombre ante ellos, los NPCs (guardias, soldados, aldeanos, extraños) NO saben cómo se llama ni pueden llamarlo '{p_name}', ni 'bardo', ni apodos de otras regiones. PROHIBIDO inventar que 'los rumores vuelan rápido' para fingir que lo conocen. Para ellos es solo un forastero anónimo.\n"
            f"  * PROHIBIDO ASUMIR QUE {p_name} TOCA INSTRUMENTOS O ADIVINAR SUS HABILIDADES: Los guardias o evaluadores NO pueden pedir pruebas a medida basadas en las habilidades del jugador (ej. pedir ataques de maná sin armas si nunca lo han visto). Deben desafiarlo de forma abierta ('¿Qué sabes hacer? Demuéstralo') y jamás asumir que es músico o toca instrumentos a menos que lleve uno en la mano."
        )
        if character_description:
            protagonist_banner += f"\nPerfil y trasfondo de {p_name}: {character_description}"
        parts.append(protagonist_banner)

    # 1.1 Chronology & Current Scene Header (Inviolate)
    if last_scene_header:
        chrono_banner = (
            "## CRONOLOGÍA Y CALENDARIO DEL MUNDO (ESTRICTAMENTE OBLIGATORIO):\n"
            f"- Último encabezado registrado de la historia:\n"
            f"  {last_scene_header}\n\n"
            "- REGLAS DE CONTINUIDAD TEMPORAL:\n"
            "  * Tu respuesta DEBE EMPEZAR SIEMPRE en la primera línea con el encabezado de escena actualizado:\n"
            "    | D<Día> | Año Imperial <Año> / <Fecha> | <DíaSemana> | <HH:MM> (<Mañana/Mediodía/Tarde/Noche/Madrugada>) | <☀️/🌙/🌧️/☁️> | <Ubicación exacta> |\n"
            "  * Si en este turno no ha pasado la noche ni saltado el tiempo, mantén el mismo día y fecha y AVANZA EL RELOJ (HH:MM) de forma lógica según la duración de la acción (+5 a +15 min en diálogo, +30 a +60 min en actividades/duelos/estudio, +1 a +2h en desplazamientos).\n"
            "  * Si el jugador duerme toda la noche o avanza al día siguiente, salta a la mañana (07:30 - 08:00), avanza exactamente en +1 el día (ej. de D41 a D42) y avanza la fecha del calendario y día de la semana.\n"
            "  * FLECHA INVIOLABLE DEL TIEMPO: El reloj nunca retrocede. Si el último encabezado marcó una hora, el nuevo debe ser igual o posterior.\n"
            "  * ESTÁ TERMINANTEMENTE PROHIBIDO omitir el encabezado en la primera línea de tu turno."
        )
        parts.append(chrono_banner)

    # 2. World
    if world:
        w_desc = world.get('description', '')
        w_rules = world.get('rules', '')
        parts.append(
            f"## MUNDO: {world.get('name', '')}\n"
            f"{w_desc[:800]}" + (f"\nReglas: {w_rules[:500]}" if w_rules else "")
        )

    # 2.1 Entradas del mundo elegidas por palabra clave
    if world_entries:
        bloque_entradas = build_entries_block(world_entries)
        if bloque_entradas:
            parts.append(bloque_entradas)

    # 3. Character system prompt
    if character_system_prompt and character_system_prompt.strip():
        target_entity = c_name if (c_name and c_name.lower() != p_name.lower()) else p_name
        parts.append(f"## TRASFONDO Y PERSONALIDAD ({target_entity})\n{character_system_prompt.strip()[:2000]}")

    # 4. RPG sheet (compact)
    if character_sheet:
        sheet_info = character_sheet.get("sheet", {})
        skills = character_sheet.get("skills", [])
        attrs = character_sheet.get("attributes", [])
        sheet_section = f"## STATE [{p_name}]: "
        if sheet_info:
            parts_info = []
            parts_info.append(f"Tier:{sheet_info.get('tier','?')}")
            if sheet_info.get('title'): parts_info.append(f"Title:{sheet_info['title']}")
            if sheet_info.get('status'): parts_info.append(f"Status:{sheet_info['status']}")
            if sheet_info.get('inventory'): parts_info.append(f"Inv:{sheet_info['inventory'][:100]}")
            sheet_section += " | ".join(parts_info) + "\n"
        if skills:
            skills_formatted = ", ".join(f"[{s['name']}({s['rank']})]" for s in skills)
            sheet_section += f"Skills: {skills_formatted}  <-- IMPORTANTE: Usa SIEMPRE corchetes [Habilidad(Rango)] al narrar su activación. (NOTA: Los NPCs NO ven esta ficha ni saben qué habilidades tiene; PROHIBIDO que adivinen sus poderes o diseñen pruebas a medida sobre ellos).\n"
        if attrs:
            sheet_section += "Attr: " + ", ".join(f"{a['name']}:{a['rank']}" for a in attrs)
        parts.append(sheet_section.strip())

    # 4.1 RPG Equipment (compact, name + rank + rarity stars, no numeric stats)
    if equipment:
        slots_dict = equipment.get("slots", equipment) if isinstance(equipment, dict) else {}
        slot_labels = {
            "helmet": "Casco",
            "chest": "Pechera",
            "legs": "Pantalones",
            "hands": "Guantes",
            "feet": "Botas",
            "weapon": "Arma Principal",
            "offhand": "Mano Secundaria",
            "accessory_1": "Accesorio 1",
            "accessory_2": "Accesorio 2",
        }
        equipped_items = []
        for slot_key, label in slot_labels.items():
            item = slots_dict.get(slot_key)
            if item and isinstance(item, dict) and item.get("item_name"):
                name = item.get("item_name")
                rank = item.get("item_rank", "F")
                rarity = item.get("item_rarity", 1)
                elem = item.get("item_element", "Neutral")
                try:
                    num_stars = int(rarity)
                except (ValueError, TypeError):
                    num_stars = 1
                stars = "★" * max(1, min(5, num_stars))
                elem_str = f" [{elem}]" if elem and elem != "Neutral" else ""
                equipped_items.append(f"{label}: {name} ({rank}, {stars}{elem_str})")
        if equipped_items:
            parts.append(f"## EQUIPAMIENTO [{p_name}]:\n" + "\n".join(f"- {it}" for it in equipped_items))

    # 4.2 World Tracker State & Directives (if active)
    if tracker_config:
        from services.tracker_service import format_tracker_for_prompt, has_active_tracker_modules
        if has_active_tracker_modules(tracker_config) and tracker_state:
            tracker_txt = format_tracker_for_prompt(tracker_state, tracker_config)
            if tracker_txt:
                cur_name = tracker_config.get("economy", {}).get("currency_name", "Oro") if tracker_config.get("economy", {}).get("enabled") else "Monedas"
                sample_fields = []
                if tracker_config.get("economy", {}).get("enabled"):
                    sample_fields.append('"economy_delta": -10')
                if tracker_config.get("quests", {}).get("enabled"):
                    sample_fields.append('"active_subobjective": "Nuevo sub-objetivo"')
                    sample_fields.append('"threat_level": "Bajo|Moderado|Alto|Crítico"')
                if tracker_config.get("survival", {}).get("enabled"):
                    sample_fields.append('"survival": {"condition": "Saludable"}')

                sample_json_str = "{" + ", ".join(sample_fields) + "}" if sample_fields else ""
                sample_line = (
                    f"  [TRACKER_UPDATE: {sample_json_str}]\n" if sample_json_str
                    else "  [TRACKER_UPDATE: {...}] (solo con los campos de los módulos activos)\n"
                )

                # Detect faction balance mode
                fac_cfg = tracker_config.get("factions", {})
                b_type = fac_cfg.get("balance_type", "percentage") if fac_cfg.get("enabled") else None
                f_list = fac_cfg.get("list", []) if fac_cfg.get("enabled") else []

                if b_type == "percentage":
                    fac_exito = f"{f_list[0]} +5% · {f_list[1]} -5%" if len(f_list) >= 2 else (f"{f_list[0]} +5%" if f_list else "Humanos +5% · Demonios -5%")
                    fac_fallo = f"{f_list[0]} -5% · {f_list[1]} +5%" if len(f_list) >= 2 else (f"{f_list[0]} -5%" if f_list else "Humanos -5% · Demonios +5%")
                    fac_rule_desc = (
                        "       * MODO DE CONTROL DE FACCIONES: PORCENTAJE (% — BASE 100% ESTRICTA):\n"
                        "         - La suma total del control de todas las facciones siempre suma exactamente 100%.\n"
                        "         - CUALQUIER variación de facciones (TANTO EN 'Éxito' COMO EN 'Fallo') DEBE ser rigurosamente de SUMA CERO (+X% y -X%). En Éxito el aliado suma y el rival resta; en Fallo el aliado resta y el rival suma.\n"
                        f"         - Ejemplo obligatorio Éxito: '{fac_exito}'\n"
                        f"         - Ejemplo obligatorio Fallo: '{fac_fallo} · [Consecuencia narrativa]'\n"
                        "         - ¡PROHIBIDO poner cifras asimétricas o unilaterales como 'Humanos -3' o '+5% y -3%' que descompensen el 100%!"
                    )
                elif b_type == "districts":
                    fac_exito = f"{f_list[0]} +1 Zona · {f_list[1]} -1 Zona" if len(f_list) >= 2 else (f"{f_list[0]} +1 Zona" if f_list else "Humanos +1 Zona · Demonios -1 Zona")
                    fac_fallo = f"{f_list[0]} -1 Zona · {f_list[1]} +1 Zona" if len(f_list) >= 2 else (f"{f_list[0]} -1 Zona" if f_list else "Humanos -1 Zona · Demonios +1 Zona")
                    fac_rule_desc = (
                        "       * MODO DE CONTROL DE FACCIONES: DISTRITOS / ZONAS FIJAS (TOTAL 25 ZONAS):\n"
                        "         - Las facciones se disputan un total fijo de 25 zonas territoriales.\n"
                        "         - Todo cambio debe representar transferencia directa de distritos o zonas (ej. '+1 Zona · -1 Zona' o '-1 Zona · +1 Zona').\n"
                        f"         - Ejemplo obligatorio Éxito: '{fac_exito}'. Fallo: '{fac_fallo}'."
                    )
                elif b_type == "points":
                    fac_exito = f"{f_list[0]} +10 pts · {f_list[1]} -5 pts" if len(f_list) >= 2 else "Humanos +10 pts"
                    fac_fallo = f"{f_list[0]} -5 pts · {f_list[1]} +5 pts" if len(f_list) >= 2 else "Humanos -5 pts"
                    fac_rule_desc = (
                        "       * MODO DE CONTROL DE FACCIONES: PUNTOS LIBRES.\n"
                        f"         - Ejemplo Éxito: '{fac_exito}'. Fallo: '{fac_fallo}'."
                    )
                else:
                    fac_exito = ""
                    fac_fallo = ""
                    fac_rule_desc = ""

                has_econ = bool(tracker_config.get("economy", {}).get("enabled"))
                if has_econ:
                    exito_line = f"+[Cantidad] {cur_name}"
                    if fac_exito:
                        exito_line += f" · {fac_exito}"
                    exito_line += " · [⚔️ Emisor ▲ opcional]"
                else:
                    exito_line = f"{fac_exito} · [Reconocimiento / Honor]" if fac_exito else "[Reconocimiento / Honor]"

                fallo_line = f"{fac_fallo} · [Consecuencia narrativa si fracasa]" if fac_fallo else "[Consecuencia narrativa si fracasa]"

                econ_rules = (
                    "  2. DINERO Y PAGOS ('economy_delta'):\n"
                    "     * Si el protagonista paga posada, comida, compras o peajes ('Son -X'), o cobra por ventas ('Toma +X'), DEBES emitir obligatoriamente: [TRACKER_UPDATE: {\"economy_delta\": -X}] (o +X).\n"
                    "     * ¡PROHIBIDO poner 'economy_delta' al completar misiones! En misiones se usa 'quest_completed: true'.\n"
                    if has_econ else ""
                )

                rep_rules = (
                    "  4. REPUTACIÓN Y FAMA (SOLO LECTURA — NO LA MODIFIQUES):\n"
                    "     * El nivel de fama lo controla ÚNICAMENTE el jugador desde el panel del tracker.\n"
                    "     * PROHIBIDO emitir 'reputation_level_delta', 'reputation_level' o cualquier cambio de reputación.\n"
                    "     * PROHIBIDO narrar que el nivel de fama sube o baja. Describe la fama en la ficción (seguidores, titulares, memes) sin anunciar niveles.\n"
                    if tracker_config.get("reputation", {}).get("enabled") else ""
                )

                tracker_banner = (
                    f"{tracker_txt}\n\n"
                    "- INSTRUCCIÓN DE ACTUALIZACIÓN DEL TRACKER (EVENTOS DEL TURNO):\n"
                    "  Si durante este turno ocurren cambios concretos en el mundo o en el protagonista, agrega obligatoriamente al FINAL de tu respuesta (tras toda la narrativa) el bloque JSON:\n"
                    f"{sample_line}"
                    "  REGLAS CRÍTICAS DEL TRACKER:\n"
                    "  1. SISTEMA DE MISIONES Y RECOMPENSAS:\n"
                    "     * AL ASIGNAR UNA MISIÓN: Presenta en la narrativa la tarjeta con formato:\n"
                    "       ⚜️ Misión — [Título] · [Emisor]\n"
                    "       | [Título] | Dificultad [★☆☆ / ★★☆ / ★★★] |\n"
                    "       |---|---|\n"
                    "       | Contenido | [Descripción concisa del objetivo] |\n"
                    f"       | Éxito | {exito_line} |\n"
                    f"       | Fallo | {fallo_line} |\n"
                    f"{fac_rule_desc}\n"
                    "     * RITMO Y PROHIBICIÓN DE CULMINACIÓN PREMATURA:\n"
                    "       - En escoltas, viajes o entregas, ganar un combate o superar un obstáculo en ruta es un HITO INTERMEDIO. Actualiza 'active_subobjective' pero ¡NUNCA emitas 'quest_completed: true'!\n"
                    "       - PROHIBIDO hacer saltos temporales (timeskips) de horas tras un combate para auto-completar la misión de golpe.\n"
                    "       - La misión SOLO culmina cuando el protagonista llega físicamente al destino, interactúa con el receptor, se confirma la entrega y el NPC declara '¡Misión cumplida!'. Solo en ese turno se emite 'quest_completed: true'.\n"
                    "     * AL CULMINAR O FRACASAR LA MISIÓN:\n"
                    "       - Éxito: Emite [TRACKER_UPDATE: {\"quest_completed\": true}]. El sistema aplicará el cambio de influencia de éxito.\n"
                    "       - Fallo: Emite [TRACKER_UPDATE: {\"quest_failed\": true}]. El sistema aplicará automáticamente la penalización pactada en Fallo.\n"
                    "       - ¡PROHIBIDO poner 'faction_updates' manuales al completar o fallar la misión!\n"
                    f"{econ_rules}"
                    "  3. FACCIONES E INFLUENCIA: ¡PROHIBIDO TOTALMENTE inventar 'faction_updates' en conversaciones cotidianas, charlas con NPCs, caminatas, saludos o descansos en posadas! El control de facciones representa imperios a gran escala y SOLO cambia al culminar misiones o por batallas territoriales campales expresas. En cualquier turno normal, NO incluyas 'faction_updates'.\n"
                    f"{rep_rules}"
                    "  (Si en este turno no hubo cambios reales en el estado del mundo o jugador, NO incluyas el bloque [TRACKER_UPDATE])."
                )
                parts.append(tracker_banner)

    # 5. Cast members (compact & strictly deduplicated against protagonist and main AI character)
    if cast_members:
        p_tokens = [tok for tok in re.findall(r"\w+", p_name.lower()) if len(tok) >= 3]
        c_tokens = [tok for tok in re.findall(r"\w+", c_name.lower()) if len(tok) >= 3] if c_name else []
        clean_cast = []
        for m in cast_members:
            m_name = m.get('name', '').strip()
            m_low = m_name.lower()
            if not m_name:
                continue
            if is_generic_npc_name(m_name):
                continue
            if m_low == p_name.lower() or p_name.lower() in m_low or m_low in p_name.lower():
                continue
            if any(tok in m_low for tok in p_tokens):
                continue
            if c_name and (m_low == c_name.lower() or c_name.lower() in m_low or m_low in c_name.lower()):
                continue
            if c_tokens and any(tok in m_low for tok in c_tokens):
                continue
            clean_cast.append(m)

        if clean_cast:
            cast_section = (
                f"## ELENCO DEL MUNDO (PERSONAJES QUE EXISTEN):\n"
                f"AVISO CRÍTICO DE AMBIENTACIÓN Y VOCES:\n"
                f"- Esta es la lista de personajes registrados en la historia. NO SIGNIFICA QUE ESTÉN TODOS EN LA ESCENA.\n"
                f"- Un personaje de esta lista que aún NO ha aparecido en la conversación no es conocido por {p_name}.\n"
                f"  Si entra en escena por primera vez, preséntalo: cómo llega y por qué. No actúes como si {p_name} ya lo conociera.\n"
                f"- La introducción del mundo puede decir que {p_name} conoce a estudiantes de la academia. Eso no incluye a este elenco: cada uno se presenta cuando aparece.\n"
                f"- Excepción: si la introducción nombra a alguien y dice su relación con {p_name} (amistad de la infancia, rivalidad, parentesco), ese personaje ya lo conoce y no se presenta.\n"
                f"- Prohibido dar por conocidos a los del elenco que nunca han hablado ni aparecido en esta partida.\n"
                f"- FIDELIDAD DE VOZ, EDAD Y PERSONALIDAD: Cada personaje DEBE hablar con su edad, tono y actitud especificados en su ficha. Si un personaje es un joven rebelde o punk (ej. Nero de Devil May Cry), DEBE hablar con insolencia, energía callejera y sarcasmo; queda ESTRICTAMENTE PROHIBIDO que hable como anciano sabio, mentor solemne o llame 'muchacho' al protagonista.\n"
                f"- RESPETO AL LORE Y PARENTESCOS: Respeta escrupulosamente los parentescos reales y canon (Dante y Vergil son gemelos; Vergil es el padre biológico de Nero, Dante es su tío).\n"
                f"- Si el protagonista ({p_name}) está solo, entrenando a solas o un personaje se marchó/se despidió: NO traigas al NPC de vuelta ni inventes que sigue ahí. CERO líneas 💬.\n"
                f"- Cada NPC es único. JAMÁS dupliques personajes, no inventes clones ni digas que existen varios con el mismo nombre.\n"
                f"- PARTICIPACIÓN MULTI-PERSONAJE: Si en la escena hay 2 o más personajes presentes, TODOS deben participar y hablar con su propia etiqueta 💬 Nombre | \"...\". Prohibido dejar a compañeros presentes en silencio como si fueran mudos.\n"
                f"- INTERACCIÓN Y RÉPLICAS: Los personajes presentes pueden y deben hablar entre sí (bromear, opinar, discrepar) y con {p_name}, creando una escena viva y coral donde {p_name} sea el eje de la situación.\n"
                f"- Usa SIEMPRE el nombre exacto de la siguiente lista:\n"
            )
            for m in clean_cast:
                role_parts = []
                if m.get('role'):
                    role_parts.append(m['role'])
                if m.get('relationship'):
                    role_parts.append(f"Vínculo con {p_name}: {m['relationship']}")
                role_str = f"({', '.join(role_parts)}) " if role_parts else ""
                desc_str = f" — {m['description'][:1000].strip()}" if m.get('description') else ""

                if m.get('is_deceased'):
                    cast_section += f"- 💀 [FALLECIDO / CAÍDO] {role_str}{m['name']}: (MUERTO / DERROTADO DEFINITIVAMENTE. PROHIBIDO hacerlo aparecer vivo, interactuar físicamente o hablar en tiempo presente. Solo puede ser mencionado en recuerdos o consecuencias históricas){desc_str}\n"
                    continue

                track_aff = m.get('track_affinity', 1)
                if track_aff == 0 or track_aff is False:
                    cast_section += f"- {role_str}{m['name']}: (Conocido / Sin afinidad activa){desc_str}\n"
                    continue

                aff = m.get('affinity', 0) or 0
                if aff <= -50:
                    att_str = f"💀 Hostil [{aff}] (Enemigo jurado. Cero cooperación, hostilidad activa)"
                elif aff <= -1:
                    att_str = f"❄️ Desconfiado [{aff}] (Mantiene distancia física, suspicaz, exige pruebas)"
                elif aff < 100:
                    pct = aff
                    att_str = f"🤍 Nv. 1 [{pct}%] (Amistad/Platónico. REGLA: Cero romance ni tocamientos íntimos, rechaza avances románticos de plano)"
                elif aff < 200:
                    pct = aff - 100
                    att_str = f"🧡 Nv. 2 [{pct}%] (Tensión Romántica / Afecto. REGLA: 'Puede ser', sonrojos, coqueteo, acepta citas y caricias/besos si hay química)"
                elif aff < 300:
                    pct = aff - 200
                    att_str = f"💖 Nv. 3 [{pct}%] (Devoción Absoluta. REGLA: 100% permisiva contigo, entrega física y emocional completa, devoción incondicional)"
                else:
                    att_str = "💖 Nv. 3 [MAX] (Vínculo Máximo / Alma Gemela. REGLA: 100% permisiva contigo, devoción total y lealtad inquebrantable)"

                cast_section += f"- {role_str}{m['name']}: {att_str}{desc_str}\n"
            parts.append(cast_section.strip())

    # 6. Lore Modular Dinámico por Relevancia (Ubicaciones, Facciones, Personajes y General)
    if lore_notes:
        selected = select_relevant_lore_notes(
            lore_notes,
            query_context=query_context,
            user_message=user_message,
            cast_members=cast_members,
            protagonist_name=p_name,
            max_locations=5,
            max_entities=8,
            max_general=10,
        )
        locations = selected.get("locations", [])
        entities  = selected.get("entities", [])
        general   = selected.get("general", [])
        sourcebook = selected.get("sourcebook", [])

        if sourcebook:
            sb_lines = [
                "## DINÁMICAS DEL MUNDO (SOURCEBOOK):",
                "Estas reglas definen cómo se comportan los personajes y el mundo. Aplícalas en toda escena, sin mencionarlas como reglas."
            ]
            for s in sourcebook:
                sb_lines.append(f"- {s.get('title')}: {(s.get('content') or '')[:600]}")
            parts.append("\n".join(sb_lines))

        if locations or entities or general:
            lore_lines = [
                "## LORE Y MEMORIA RELEVANTE (MUNDO Y TRAMA EN CURSO):",
                "AVISO DE COHERENCIA: Las siguientes notas representan hechos del mundo y la memoria histórica de la partida. Ténlas en cuenta para la coherencia ambiental, pero RECUERDA: los NPCs desconocidos (como guardias fronterizos o de otros reinos) NO conocen la vida, rumores ni andanzas pasadas del protagonista. Para ellos es un completo desconocido."
            ]
            if locations:
                lore_lines.append("📍 Lugares y Misiones:")
                for l in locations:
                    ent = f"[{l.get('entity_name') or l.get('title')}]: " if l.get('entity_name') else f"- {l.get('title')}: "
                    lore_lines.append(f"  {ent}{l.get('content', '')[:600]}")
            if entities:
                lore_lines.append("👥 Facciones y Personajes Clave:")
                for e in entities:
                    ent = f"[{e.get('entity_name') or e.get('title')}]: " if e.get('entity_name') else f"- {e.get('title')}: "
                    lore_lines.append(f"  {ent}{e.get('content', '')[:600]}")
            if general:
                lore_lines.append("📜 Sucesos y Revelaciones de la Historia:")
                for g in general:
                    lore_lines.append(f"  - {g.get('title')}: {g.get('content', '')[:600]}")

            parts.append("\n".join(lore_lines))

    # 9. Quién está en escena, según el último turno
    if present_cast:
        bloque_escena = build_presence_block(present_cast)
        if bloque_escena:
            parts.append(bloque_escena)

    if compact:
        parts.append(f"## FORMATO\n{COMPACT_FORMAT_INSTRUCTION}")
    else:
        parts.append(f"## FORMATO\n{RESPONSE_FORMAT_INSTRUCTION}")

    # Va al final a propósito: este bloque manda sobre el formato anterior.
    parts.append(ZETA_VOICE_INSTRUCTION)

    return "\n\n".join(parts)


def _is_addressing_member(text: str, member_name: str) -> bool:
    if not text or not member_name:
        return False
    tokens = [member_name] + [t for t in re.split(r'\s+', member_name) if len(t) >= 3]
    for t in tokens:
        esc = re.escape(t)
        vocative_start = rf'^[“"«\'—–-]?\s*(?:[¡¿])?\s*(?:oye|mira|hola|vamos|tranquil[ao]|buenas?|shh|escucha)?\s*{esc}[,!?:;.…—–-]'
        if re.search(vocative_start, text, re.IGNORECASE):
            return True
        vocative_mid = rf'[,—–-]\s*{esc}[,!?:;.…—–-]'
        if re.search(vocative_mid, text, re.IGNORECASE):
            return True
    return False


def _is_protag_action_or_speech(text: str, protagonist_name: Optional[str] = None) -> bool:
    if not text:
        return False
    if protagonist_name:
        p_tokens = [protagonist_name] + [t for t in re.split(r'\s+', protagonist_name) if len(t) >= 3]
        for t in p_tokens:
            if re.search(rf'\b{re.escape(t)}\b', text, re.IGNORECASE):
                return True
    # 2nd-person speech verbs
    if re.search(r'\b(?:le\s+)?(?:dijiste|preguntaste|comentaste|susurraste|exclamaste|respondiste|murmuraste|declaraste|aseguraste|pediste|suplicaste|indicaste|ordenaste|gritaste|dices|preguntas|comentas|susurras)\b', text, re.IGNORECASE):
        return True
    # Compound verbs
    if re.search(r'\b(?:estabas|estuviste|has estado)\s+(?:diciendo|hablando|explicando|susurrando|asegurando|preguntando)\b', text, re.IGNORECASE):
        return True
    # 1st-person speech verbs
    if re.search(r'\b(?:dije|respondí|comenté|pregunté|ordené|asentí|susurré|murmuré|declaré|aseguré|pedí)\b', text, re.IGNORECASE):
        return True
    # 2nd-person physical/emotional actions
    if re.search(r'\b(?:te\s+acercaste|apoyaste\s+tus|le\s+colocaste|le\s+diste|le\s+tomaste|le\s+acariciaste|la\s+abrazaste|lo\s+abrazaste|mirándola|mirándolo|inclinabas|besaste)\b', text, re.IGNORECASE):
        return True
    return False


def split_scene_header_line(line: str, last_scene_header: Optional[str] = None) -> tuple[str, str]:
    """
    Safely separates the pipe-separated scene header from any narrative prose
    concatenated onto the same line by less compliant LLMs.
    """
    pipe_parts = [p.strip() for p in line.split('|') if p.strip()]
    if len(pipe_parts) < 6:
        return line, ""

    header_tokens = pipe_parts[:5]
    loc_candidate = pipe_parts[5]
    extra_pipes = pipe_parts[6:]

    loc = loc_candidate
    prose = ""

    last_loc = None
    if last_scene_header:
        l_parts = [p.strip() for p in last_scene_header.split('|') if p.strip()]
        if len(l_parts) >= 6:
            last_loc = l_parts[5]

    if last_loc and loc_candidate.startswith(last_loc) and len(loc_candidate) > len(last_loc):
        loc = last_loc
        prose = loc_candidate[len(last_loc):].strip()
    elif len(loc_candidate) > 100 or "." in loc_candidate:
        m_world = re.search(r'^([\s\S]*?\b(?:Academia\s+GX|Valoria|Isla\s+[A-ZÁÉÍÓÚÑ][a-zñáéíóú]+))\s+([A-ZÁÉÍÓÚÑ][a-zñáéíóú]+[\s\S]*)$', loc_candidate)
        if m_world:
            loc = m_world.group(1).strip()
            prose = m_world.group(2).strip()
        else:
            m_starter = re.search(r'^(.{15,}?)\s+\b(Tus?|El|La|Los|Las|Un|Una|Unos|Unas|Te|Me|Se|Nos|Mi|Mis|Su|Sus|Sin embargo|Mientras|Cuando|Luego|Después|Al|Pronto|De repente|En eso|Sientes|Miras|Observas|Escuchas|Caminas|Avanzas|Corres|Ves|Notas|Quedas)\b\s+([a-zñáéíóú]+[\s\S]*)$', loc_candidate, re.IGNORECASE)
            if m_starter:
                loc = m_starter.group(1).strip()
                prose = (m_starter.group(2) + " " + m_starter.group(3)).strip()
            else:
                m_period = re.search(r'^(.{15,}?)\s+([A-ZÁÉÍÓÚÑ][a-zñáéíóú]+[^.?!]*[.?!][\s\S]*)$', loc_candidate)
                if m_period:
                    loc = m_period.group(1).strip()
                    prose = m_period.group(2).strip()

    if extra_pipes:
        extra_joined = " | ".join(extra_pipes).strip()
        if prose:
            prose = f"{prose} | {extra_joined}"
        else:
            prose = extra_joined

    clean_header = f"| {' | '.join(header_tokens)} | {loc} |"
    return clean_header, prose


def clean_llm_output(
    text: str,
    protagonist_name: Optional[str] = None,
    last_scene_header: Optional[str] = None,
    skills: Optional[list[dict]] = None,
    cast_members: Optional[list[dict]] = None
) -> str:
    """Cleans and post-processes LLM generation output (formatting, skill tagging, anti-cliché, dialogue attribution)."""
    if not text:
        return ""

    # 0. Strip any [TRACKER_UPDATE] block so it never leaks into the narrative text
    from services.tracker_service import parse_tracker_update_block
    _, text = parse_tracker_update_block(text)
    text = re.sub(r'\[TRACKER_UPDATE[\s\S]*?\]', '', text, flags=re.IGNORECASE).strip()

    # 1. Truncate at horizontal delimiters or synthetic multi-turn leaks (e.g. ---+, ===+, ___+)
    delim_match = re.search(r'(?:\r?\n){1,2}\s*[-=_]{4,}\s*(?:\r?\n|$)', text)
    if delim_match:
        text = text[:delim_match.start()].strip()

    # 2. Clean CJK / Cyrillic artifacts or runaway thesaurus dictionary cascades
    lines = text.split('\n')
    clean_lines = []
    for line in lines:
        if 'RequestContext:' in line or '啃续写' in line:
            continue
        # Truncate runaway single-word dictionary/thesaurus dumps (> 12 words without common Spanish structure)
        words = line.strip().split()
        if len(words) > 12:
            non_punct_ascii = sum(1 for w in words if w.isalpha() and w.isascii())
            if non_punct_ascii / len(words) > 0.85:
                spanish_markers = {'de', 'la', 'que', 'el', 'en', 'y', 'a', 'los', 'se', 'del', 'las', 'por', 'un', 'para', 'con', 'no', 'una', 'su', 'al', 'es'}
                if not any(w.lower() in spanish_markers for w in words):
                    # Pure runaway English dictionary list: break and discard rest
                    break
        if re.search(r'[\u4e00-\u9fff\u0400-\u04FF]', line):
            cleaned_line = re.sub(r'[\u4e00-\u9fff\u0400-\u04FF\u3000-\u303f\uff01-\uff5e]+', '', line).strip()
            cleaned_line = re.sub(r'^[“\"\s,\.\:]+', '', cleaned_line).strip()
            if len(cleaned_line) > 15:
                clean_lines.append(cleaned_line)
        else:
            clean_lines.append(line)
    text = '\n'.join(clean_lines).strip()

    # 3. Filter protagonist dialogue (prevent assistant ventriloquism)
    text = filter_protagonist_dialogue(text, protagonist_name)

    # 4. Fallback: Ensure output starts with a valid scene header and is separated by newlines
    lines = text.splitlines()
    if lines:
        first_line = lines[0].strip()
        has_header = bool(re.match(r'^\s*\|?\s*D(?:\d+|[íi]a\s*\d+)\b', first_line, re.IGNORECASE))
        if not has_header and last_scene_header:
            text = f"{last_scene_header.strip()}\n\n{text}".strip()
        elif has_header:
            rest = '\n'.join(lines[1:]).strip()
            clean_header, prose = split_scene_header_line(first_line, last_scene_header)
            if prose:
                rest = f"{prose}\n\n{rest}" if rest else prose
            text = f"{clean_header}\n\n{rest}".strip() if rest else clean_header
    elif last_scene_header:
        text = last_scene_header.strip()

    # 4b. Ensure every 💬 Speaker | starts on its own double newline
    # Normalize weird mood tags like 🌙 DIA_VISTA_DE_TEZAS | to 💬 Dia |
    text = re.sub(r'(?:[🌙⭐✨💬🔹🔸🗣️]|\b)\s*([A-Za-zÁ-ÿ]+)_[A-Za-z0-9_]+\s*\|', lambda m: f'💬 {m.group(1).title()} |', text)
    text = re.sub(r'(?<!\n)\s*(💬\s*[^|\n:]+\s*\|)', r'\n\n\1', text)
    # Strip retro-RPG endings like 👉 ¿Qué haces?
    text = re.sub(r'(?:\n+|^)\s*(?:👉|->|\*|\b)\s*¿?\s*Qu[eé]\s+haces(?:\s+ahora)?\s*\??[^\n]*', '', text, flags=re.IGNORECASE)
    
    # 4c. Strip dating-sim / affinity tags or trailing score dumps (e.g. [+75], 👉 Habilidad +90, 💀 Hostil...)
    text = re.sub(r'(?mi)^\s*(?:[💠👉💀🐾🎭💫👻🤍🧡💖✨🌈✋🧵]+\s*)+[^\n]*(?:\+\d+|[-]\d+|Hostil|Enemigo|Habilidad Social|Comentarios Directos|Rechazo a tocamientos|Escena Jugueteona|Flirteo)[^\n]*$', '', text)
    text = re.sub(r'\[[+-]?\d+\]', '', text)
    text = re.sub(r'\n{3,}', '\n\n', text).strip()

    # 5. Auto-tag known RPG skills in brackets [SkillName(Rank)] if mentioned without brackets
    if skills:
        for sk in sorted(skills, key=lambda s: len(s.get('name', '')), reverse=True):
            s_name = sk.get('name', '').strip()
            s_rank = sk.get('rank', 'F')
            if not s_name or len(s_name) < 3:
                continue
            # Match the FULL skill name only, ensuring strict word boundaries so words like 'esquivamente' aren't chopped
            pattern = rf'(?<!\[)\b{re.escape(s_name)}(?:\s*\([A-Za-z0-9+-]+\))?\b(?!\])'
            text = re.sub(pattern, f'[{s_name}({s_rank})]', text, flags=re.IGNORECASE)

        # Safety cleanup: if an LLM accidentally attached an adverbial suffix like '[Skill]mente', clean it up
        text = re.sub(r'(\[[A-Za-zÁ-ÿ0-9\s():/+\-_.]{2,50}\])\s*mente\b', r'\1', text, flags=re.IGNORECASE)

    # 6. Auto-prefix orphan NPC dialogue lines with 💬 Name |
    if cast_members:
        lines = text.split('\n')
        formatted_lines = []
        active_speaker = None
        for line in lines:
            trimmed = line.strip()
            if not trimmed:
                formatted_lines.append(line)
                continue

            # If already has 💬, track active speaker
            emoji_m = re.match(r'^💬\s*([^|\n:]+)\s*\|', trimmed)
            if emoji_m:
                active_speaker = emoji_m.group(1).strip()
                formatted_lines.append(line)
                continue

            # Check if line is an NPC speech intro ending with ':'
            if trimmed.endswith(':') and not _is_protag_action_or_speech(trimmed, protagonist_name):
                matched_spk = None
                for m in cast_members:
                    name = m.get('name', '')
                    tokens = [name] + [t for t in re.split(r'\s+', name) if len(t) >= 4]
                    if any(re.search(rf'\b{re.escape(t)}\b', trimmed, re.IGNORECASE) for t in tokens):
                        matched_spk = name
                        break
                if matched_spk:
                    active_speaker = matched_spk
                    formatted_lines.append(line)
                    continue

            # Check if line starts with quote and lacks 💬
            if re.match(r'^[“"«]', trimmed) and not trimmed.startswith('💬'):
                spk = active_speaker if (active_speaker and not _is_addressing_member(trimmed, active_speaker)) else None
                if not spk:
                    outside = re.sub(r'["“«][^"”»]*["”»]', '', trimmed).strip()
                    if outside and not _is_protag_action_or_speech(outside, protagonist_name):
                        for m in cast_members:
                            name = m.get('name', '')
                            tokens = [name] + [t for t in re.split(r'\s+', name) if len(t) >= 4]
                            if any(re.search(rf'\b{re.escape(t)}\b', outside, re.IGNORECASE) for t in tokens):
                                if not _is_addressing_member(trimmed, name):
                                    spk = name
                                    break
                if spk:
                    formatted_lines.append(f"💬 {spk} | {trimmed}")
                    active_speaker = spk if trimmed.endswith(':') else None
                    continue

            # Check if line starts with em-dash and lacks 💬
            if re.match(r'^[—–]', trimmed) and not trimmed.startswith('💬'):
                spk = active_speaker if (active_speaker and not _is_addressing_member(trimmed, active_speaker)) else None
                if not spk and not _is_protag_action_or_speech(trimmed, protagonist_name):
                    for m in cast_members:
                        name = m.get('name', '')
                        tokens = [name] + [t for t in re.split(r'\s+', name) if len(t) >= 4]
                        if any(re.search(rf'\b{re.escape(t)}\b', trimmed, re.IGNORECASE) for t in tokens):
                            if not _is_addressing_member(trimmed, name):
                                spk = name
                                break
                if spk:
                    formatted_lines.append(f"💬 {spk} | {trimmed}")
                    active_speaker = spk
                    continue

            # Reset active speaker on longer non-dialogue prose unless speaker is re-mentioned
            if len(trimmed) > 80 and not trimmed.endswith(':'):
                name_tokens = [active_speaker] + [t for t in re.split(r'\s+', active_speaker) if len(t) >= 4] if active_speaker else []
                if not any(re.search(rf'\b{re.escape(t)}\b', trimmed, re.IGNORECASE) for t in name_tokens):
                    active_speaker = None

            formatted_lines.append(line)
        text = '\n'.join(formatted_lines).strip()

    # 7. Deduplicate identical dialogue lines within the same turn
    lines = text.split('\n')
    seen_dialogues = set()
    deduped_lines = []
    for line in lines:
        m = re.match(r'^(💬\s*[^|\n:]+\s*\|\s*)(["“«*<].*)$', line.strip())
        if m:
            prefix = m.group(1).strip()
            speech = m.group(2).strip()
            core = re.sub(r'["“«”»*<>]', '', speech).strip()
            key = (prefix.lower(), core[:40].lower())
            if key in seen_dialogues:
                continue
            seen_dialogues.add(key)
        deduped_lines.append(line)
    text = '\n'.join(deduped_lines).strip()

    return text.strip()


def build_messages(
    system_prompt: str,
    history: list[dict],
    user_message: str,
    context_limit: int = 80,
    protagonist_name: Optional[str] = None
) -> list[dict]:
    """Builds chat message payload, applying history sanitization and contextual narrative guards."""
    # Use full context limit configured in LLM settings (default to 80 messages = 40 full turns)
    limit = max(int(context_limit or 80), 10)
    recent_history = history[-limit:] if len(history) > limit else history
    messages = [{"role": "system", "content": system_prompt}]
    p_name = protagonist_name.strip() if protagonist_name else None

    for msg in recent_history:
        content = msg["content"]
        if msg["role"] == "assistant":
            content = sanitize_history_cliches(content, protagonist_name=p_name)
        elif msg["role"] == "user":
            if p_name and not content.startswith(f"[{p_name}]"):
                content = f"[{p_name}]: {content}"
        messages.append({"role": msg["role"], "content": content})

    final_user_msg = f"[{p_name}]: {user_message}" if p_name and not user_message.startswith(f"[{p_name}]") else user_message

    # Dynamic guards depending on context
    if detect_solitude_context(user_message, recent_history):
        p_label = p_name or "el protagonista"
        solitude_guard = (
            f"\n\n[DIRECTIVA DE NARRACIÓN - ESCENA EN SOLITARIO]:\n"
            f"- {p_label} ha indicado explícitamente estar a solas o realizar una acción individual.\n"
            f"- Describe únicamente las acciones que {p_label} haya declarado en su turno y la ambientación del lugar actual, sin traer personajes secundarios a interrumpir a menos que {p_label} decida buscarlos o interactuar con ellos.\n"
            f"- PROHIBIDO inventar acciones o activación de habilidades no ordenadas por el jugador."
        )
        final_user_msg += solitude_guard
    elif detect_combat_context(user_message):
        p_label = p_name or "el protagonista"
        is_pifia = any(re.search(p, user_message.lower()) for p in [
            r"\bpifia\b", r"\bfallo autom[aá]tico\b", r"\bfumble\b",
            r"\bd20\s*=\s*1\b", r"\bresultado\s*=\s*1\b", r"\[1d20[^\]]*\][^:\n]*=\s*1\b"
        ])
        is_crit_or_finisher = any(re.search(p, user_message.lower()) for p in [
            r"\b[eé]xito cr[ií]tico\b", r"\bcr[ií]tico\b", r"\bd20\s*=\s*20\b",
            r"resultado\s*=\s*(?:19|20)\b", r"\ble gano\b", r"\bla ven[cz]o\b",
            r"\bvictoria\b", r"\bnoque\w*\b", r"\bdesarm\w*\b", r"\bcae al piso\b",
            r"\bsali[oó] volando\b", r"\bcae rendid\w*\b"
        ])
        if is_pifia:
            combat_guard = (
                "\n\n[RESOLUCIÓN DE ACCIÓN / COMBATE - ¡PIFIA CRÍTICA! (1 NATURAL EN DADOS)]:\n"
                "- ¡EL DADO HA SACADO UN 1 NATURAL (PIFIA CRÍTICA / FALLO AUTOMÁTICO)!\n"
                "- REGLA FUNDAMENTAL DE DADOS TTRPG: Ningún modificador numérico (sea +1, +2 o superior) puede salvar una pifia. La acción falla de manera estrépita o desafortunada.\n"
                f"- Narra con detalle el tropiezo, fallo de técnica, resbalón, sobreextensión o error de cálculo de {p_label}.\n"
                "- El oponente u observadores presentes reaccionan inmediatamente ante el error (esquivan con total holgura, contraatacan aprovechando la apertura o se burlan/sorprenden) usando su etiqueta obligatoria 💬 Nombre | \"...\".\n"
                f"- El combate continúa: deja a {p_label} en una posición comprometida o en desventaja táctica para el siguiente asalto."
            )
        elif is_crit_or_finisher:
            combat_guard = (
                "\n\n[RESOLUCIÓN DE COMBATE - GOLPE CRÍTICO / VICTORIA DEL JUGADOR]:\n"
                f"- ¡EL JUGADOR LOGRA UN IMPACTO CONTUNDENTE Y DECISIVO (CRÍTICO 20 / VICTORIA)!\n"
                f"- Acepta plenamente la proeza de {p_label}: narra el impacto contundente, el oponente cayendo al suelo, perdiendo el arma o derrotado de forma clara.\n"
                "- ENEMIGOS GENÉRICOS / SOLDADOS RASOS: Si el rival es un soldado enemigo, monstruo, esbirro o combatiente sin nombre propio, PERMITE SU MUERTE o eliminación definitiva sin forzar que quede 'inconsciente'. Si el golpe fue letal, narra su muerte o destrucción con naturalidad heroica.\n"
                "- Si el rival es un personaje con nombre propio del elenco o un compañero en práctica amistosa: DEBE mostrar aturdimiento, sorpresa o admitir con respeto que fue superado limpiamente usando 💬 Nombre | \"...\".\n"
                "- Los observadores presentes (como compañeros o instructores) deben reaccionar con asombro y aplausos ante la proeza del protagonista."
            )
        else:
            combat_guard = (
                "\n\n[ACTIVACIÓN DE SKILL - ASALTO DE COMBATE EN CURSO]:\n"
                "- Este turno representa un asalto reñido (1 a 2 párrafos dinámicos).\n"
                f"- Describe el impacto de este intercambio según la tirada de dados (un resultado bajo 2-9 favorece al rival; un resultado alto 10-18 favorece a {p_label}).\n"
                "- El rival DEBE reaccionar en voz alta durante el intercambio usando su etiqueta 💬 Nombre | \"...\".\n"
                "- Mantén la tensión del asalto esperando el siguiente movimiento del jugador."
            )
        final_user_msg += combat_guard
    elif detect_erotic_context(user_message, recent_history):
        p_label = p_name or "el protagonista"
        erotic_guard = (
            f"\n\n[ACTIVACIÓN DE SKILL - INTIMIDAD, EROTISMO Y PASIÓN DESCARADA (MODO COCHINO / SIN CENSURA)]:\n"
            f"- Esta es una escena carnal, sensual y erótica para adultos. PROHIBIDO mantenerse al margen, ponerse mojigata o actuar con timidez distante.\n"
            f"- SI EL JUGADOR MUESTRA SU ERECCIÓN O DESEO DESBORDADO: PROHIBIDO que el personaje actúe como terapeuta diciendo 'dejémoslo aquí, tómate un descanso' o preparándose para despedirse. ¡Y PROHIBIDO calmar a {p_label}! La chica mira fijamente el bulto en su pantalón, se muerde el labio excitada y lo incita a seguir o se le entrega con picardía.\n"
            f"- El personaje acompañante siente una excitación ardiente, descarada y complaciente ante el tacto y las palabras de {p_label}. Describe el deleite en 2 a 3 párrafos ricos: su piel caliente y ultrasensible, respiración jadeante y húmeda, el calor concentrándose entre sus muslos y sus estremecimientos de puro placer.\n"
            f"- Gemidos reales y sonoros: Narra los jadeos entrecortados, suspiros húmedos y gemidos de deleite que se le escapan sin censura.\n"
            f"- Diálogo pícaro, caliente y provocativo con 💬 Nombre | \"...\": Debe hablar con la voz tomada por la lujuria, confesar lo mucho que la calienta y excita su contacto, soltar frases atrevidas, suplicar que no se detenga o incitarlo a que haga lo que quiera con ella sin reprimirse.\n"
            f"- PROHIBIDO hablar por {p_label} o usar '💬 {p_label}'. Detén la narración tras la ardiente réplica del acompañante."
        )
        final_user_msg += erotic_guard
    elif detect_step_by_step_context(user_message):
        p_label = p_name or "el protagonista"
        step_guard = (
            f"\n\n[ACTIVACIÓN DE SKILL - MODO PASO A PASO EN CURSO]:\n"
            f"- La escena ya está en pleno desarrollo en este segundo. PROHIBIDO reiniciar la escena, narrar la llegada a la habitación o repetir saludos o presentaciones.\n"
            f"- Concéntrate exclusivamente en el contacto actual y la reacción corporal/emocional del acompañante en 1 a 3 párrafos concentrados.\n"
            f"- El acompañante debe reaccionar verbalmente a las palabras de {p_label} usando 💬 Nombre | \"...\".\n"
            f"- PROHIBIDO hablar por {p_label} o usar '💬 {p_label}'. Detén la narración tras la réplica del acompañante."
        )
        final_user_msg += step_guard
    elif user_message.strip().lower() in ("continuar", "continúa", "continua", "continuar.", "siguiente"):
        continue_guard = (
            "\n\n[ACTIVACIÓN DE SKILL - MODO EXPANSIÓN]:\n"
            "- Desarrolla la escena con riqueza y amplitud narrativa hacia el siguiente momento clave."
        )
        final_user_msg += continue_guard

    messages.append({"role": "user", "content": final_user_msg})
    return messages
