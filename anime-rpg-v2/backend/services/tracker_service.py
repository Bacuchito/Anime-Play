"""
Tracker Service — Centralized management of conversation world tracker state,
prompt injection, and LLM update parsing.
"""
import json
import re
import logging
from typing import Optional, Tuple
import aiosqlite

logger = logging.getLogger(__name__)


def _parse_json_field(value, default):
    """Safely parse a JSON text field; return default on failure or empty."""
    if not value:
        return default
    try:
        parsed = json.loads(value)
        return parsed if parsed else default
    except Exception:
        return default


def has_active_tracker_modules(tc: Optional[dict]) -> bool:
    """Returns True if the tracker_config has at least one active module."""
    if not tc or not isinstance(tc, dict):
        return False
    return any(
        isinstance(m, dict) and bool(m.get("enabled"))
        for m in tc.values()
    )


FACTION_ALIASES = {
    "elfo": "elf", "elfos": "elf", "elve": "elf", "elves": "elf", "elf": "elf",
    "humano": "human", "humanos": "human", "humans": "human", "human": "human",
    "demonio": "demon", "demonios": "demon", "demons": "demon", "demon": "demon",
    "enano": "dwarf", "enanos": "dwarf", "dwarves": "dwarf", "dwarf": "dwarf",
    "orco": "orc", "orcos": "orc", "orcs": "orc", "orc": "orc",
}


def find_matching_faction_key(key: str, existing_keys: list) -> Optional[str]:
    """Matches a faction key fuzzy, ignoring emojis, special symbols and case, with stem/alias fallback."""
    if not key or not existing_keys:
        return None
    if key in existing_keys:
        return key

    def clean(s: str) -> str:
        words = re.findall(r'[a-zA-Z0-9]+', str(s).lower())
        mapped = [FACTION_ALIASES.get(w, w) for w in words]
        return "".join(mapped)

    clean_k = clean(key)
    for ex in existing_keys:
        clean_ex = clean(ex)
        if clean_k and clean_ex and (clean_k == clean_ex or clean_k in clean_ex or clean_ex in clean_k):
            return ex
    return None


def normalize_faction_deltas(
    deltas: dict,
    b_type: str,
    all_factions: list
) -> dict:
    """
    Ensures faction deltas adhere strictly to the world's balance mode.
    - In 'percentage' mode, all factions total 100%, so deltas MUST sum to 0 (zero-sum).
      If the LLM emits asymmetric deltas (e.g. +5% and -3%), the negative rival side
      is adjusted so the net delta is exactly 0.
    - In 'districts' mode, territory is fixed (e.g. 25 zones), so transfers must also sum to 0.
    """
    if not deltas or not isinstance(deltas, dict):
        return {}

    cleaned = {}
    for k, v in deltas.items():
        try:
            cleaned[k] = int(v)
        except (ValueError, TypeError):
            pass

    if not cleaned:
        return {}

    if b_type == "percentage":
        positives = {k: v for k, v in cleaned.items() if v > 0}
        negatives = {k: v for k, v in cleaned.items() if v < 0}

        pos_sum = sum(positives.values())
        neg_sum = abs(sum(negatives.values()))

        if positives and negatives:
            if pos_sum != neg_sum:
                if pos_sum > neg_sum:
                    # Positive dominant (Éxito): scale negatives to match positive sum
                    neg_keys = list(negatives.keys())
                    allocated = 0
                    for nk in neg_keys[:-1]:
                        share = round((abs(negatives[nk]) / neg_sum) * pos_sum) if neg_sum > 0 else 0
                        cleaned[nk] = -share
                        allocated += share
                    cleaned[neg_keys[-1]] = -(pos_sum - allocated)
                else:
                    # Negative dominant (Fallo): scale positives to match negative sum
                    pos_keys = list(positives.keys())
                    allocated = 0
                    for pk in pos_keys[:-1]:
                        share = round((positives[pk] / pos_sum) * neg_sum) if pos_sum > 0 else 0
                        cleaned[pk] = share
                        allocated += share
                    cleaned[pos_keys[-1]] = neg_sum - allocated
        elif positives and not negatives:
            opponents = [f for f in all_factions if not any(find_matching_faction_key(f, [pk]) for pk in positives.keys())]
            if opponents:
                cleaned[opponents[0]] = -pos_sum
        elif negatives and not positives:
            rivals = [f for f in all_factions if not any(find_matching_faction_key(f, [nk]) for nk in negatives.keys())]
            if rivals:
                # Prefer hostile rival faction (last in list)
                cleaned[rivals[-1] if len(rivals) > 1 else rivals[0]] = neg_sum

    elif b_type == "districts":
        positives = {k: v for k, v in cleaned.items() if v > 0}
        negatives = {k: v for k, v in cleaned.items() if v < 0}
        pos_sum = sum(positives.values())
        neg_sum = abs(sum(negatives.values()))
        if positives and negatives:
            if pos_sum != neg_sum:
                if pos_sum > neg_sum:
                    neg_keys = list(negatives.keys())
                    cleaned[neg_keys[0]] = -pos_sum
                else:
                    pos_keys = list(positives.keys())
                    cleaned[pos_keys[0]] = neg_sum
        elif positives and not negatives:
            opponents = [f for f in all_factions if not any(find_matching_faction_key(f, [pk]) for pk in positives.keys())]
            if opponents:
                cleaned[opponents[0]] = -pos_sum
        elif negatives and not positives:
            rivals = [f for f in all_factions if not any(find_matching_faction_key(f, [nk]) for nk in negatives.keys())]
            if rivals:
                cleaned[rivals[-1] if len(rivals) > 1 else rivals[0]] = neg_sum

    return cleaned


async def get_or_create_tracker(
    db: aiosqlite.Connection,
    conversation_id: int
) -> Tuple[dict, Optional[dict]]:
    """
    Returns (state_dict, tracker_config) for a conversation.
    Seeds the conversation_tracker_state row if it doesn't exist yet.
    """
    # 1. Verify conversation and get world_id
    async with db.execute(
        "SELECT world_id FROM conversations WHERE id = ?", (conversation_id,)
    ) as cur:
        conv_row = await cur.fetchone()
    if not conv_row:
        return {}, None

    world_id = conv_row["world_id"]

    # 2. Fetch world tracker_config
    tracker_config = None
    if world_id:
        async with db.execute(
            "SELECT tracker_config_json FROM worlds WHERE id = ?", (world_id,)
        ) as cur:
            world_row = await cur.fetchone()
        if world_row and world_row["tracker_config_json"]:
            tracker_config = _parse_json_field(world_row["tracker_config_json"], None)

    # 3. Fetch or insert conversation_tracker_state
    async with db.execute(
        "SELECT * FROM conversation_tracker_state WHERE conversation_id = ?",
        (conversation_id,),
    ) as cur:
        state_row = await cur.fetchone()

    if not state_row:
        starting_amount = 0
        initial_factions_json = "{}"
        if tracker_config and isinstance(tracker_config, dict):
            econ = tracker_config.get("economy", {})
            if econ.get("enabled"):
                starting_amount = econ.get("starting_amount", 0)

            fac_mod = tracker_config.get("factions", {})
            if fac_mod.get("enabled") and fac_mod.get("list"):
                f_list = fac_mod["list"]
                b_type = fac_mod.get("balance_type", "percentage")
                def_val = (100 // len(f_list)) if b_type == "percentage" and f_list else (25 // len(f_list) if b_type == "districts" and f_list else 10)
                initial_factions_json = json.dumps({fac: def_val for fac in f_list})

        await db.execute(
            "INSERT INTO conversation_tracker_state (conversation_id, economy_amount, faction_state_json) VALUES (?, ?, ?)",
            (conversation_id, starting_amount, initial_factions_json),
        )
        await db.commit()
        async with db.execute(
            "SELECT * FROM conversation_tracker_state WHERE conversation_id = ?",
            (conversation_id,),
        ) as cur:
            state_row = await cur.fetchone()

    return dict(state_row) if state_row else {}, tracker_config


def format_tracker_for_prompt(state: dict, config: Optional[dict]) -> str:
    """
    Formats the current active tracker state as a concise, structured markdown section
    for injection into the LLM system prompt. Only includes enabled modules.
    """
    if not config or not has_active_tracker_modules(config):
        return ""

    lines = ["## ESTADO DEL MUNDO Y PROGRESIÓN (TRACKER ACTIVO):"]

    # 1. Economy
    if config.get("economy", {}).get("enabled"):
        cur_name = config["economy"].get("currency_name", "Monedas")
        amount = state.get("economy_amount", 0)
        lines.append(f"- Dinero del Jugador ({cur_name}): {amount}")

    # 2. Player Rank / Affiliation
    rank_mod = config.get("rank", {})
    if rank_mod.get("enabled"):
        cur_rank = state.get("player_rank") or (rank_mod.get("ranks", ["Iniciado"])[0] if rank_mod.get("ranks") else "Iniciado")
        lines.append(f"- Rango / Grado del Jugador: {cur_rank}")

    if state.get("player_affiliation") or state.get("player_faction"):
        lines.append(f"- Afiliación / Facción: {state.get('player_affiliation') or state.get('player_faction')}")

    # 3. Quests & Objectives
    if config.get("quests", {}).get("enabled"):
        has_econ = config.get("economy", {}).get("enabled", True)
        cur_name = config.get("economy", {}).get("currency_name", "Oro")
        quest_data = _parse_json_field(state.get("active_quest_json"), {})
        if quest_data and isinstance(quest_data, dict) and quest_data.get("title") and quest_data.get("status") == "active":
            q_title = quest_data.get("title")
            q_diff = quest_data.get("difficulty", "★☆☆")
            q_issuer = quest_data.get("issuer", "NPC")
            q_gold = quest_data.get("reward_gold", 0) if has_econ else 0
            q_factions = quest_data.get("reward_factions", {})
            q_desc = quest_data.get("description", "")
            fac_parts = [f"{fk} {fv:+d}" if isinstance(fv, int) else f"{fk} {fv}" for fk, fv in q_factions.items()]
            fac_str = " · ".join(fac_parts) if fac_parts else "Sin cambios"
            lines.append(f"- Misión Activa: {q_title} (Dificultad: {q_diff} · Asignada por: {q_issuer})")
            if has_econ and q_gold > 0:
                lines.append(f"  * Recompensa Pactada: +{q_gold} {cur_name} · Influencia: {fac_str}")
            else:
                lines.append(f"  * Recompensa Pactada: Influencia: {fac_str}")
            if q_desc:
                lines.append(f"  * Contenido / Objetivo: {q_desc}")
            b_type = config.get("factions", {}).get("balance_type", "percentage") if config.get("factions", {}).get("enabled") else None
            u_suf = "%" if b_type == "percentage" else (" Zonas" if b_type == "districts" else " pts")
            if quest_data.get("failure_factions") and isinstance(quest_data["failure_factions"], dict):
                ff_parts = [f"{fk} {fv:+d}{u_suf}" if isinstance(fv, int) else f"{fk} {fv}" for fk, fv in quest_data["failure_factions"].items()]
                ff_str = " · ".join(ff_parts)
                pen_desc = quest_data.get("failure_penalty", "")
                if pen_desc:
                    clean_pen = re.sub(r'([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?', '', pen_desc, flags=re.IGNORECASE).strip(' ·•-')
                    lines.append(f"  * Fallo: {ff_str} · {clean_pen}" if clean_pen else f"  * Fallo: {ff_str}")
                else:
                    lines.append(f"  * Fallo: {ff_str}")
            elif quest_data.get("failure_penalty"):
                lines.append(f"  * Fallo: {quest_data.get('failure_penalty')}")
        else:
            lines.append(f"- Misión Activa: {state.get('active_quest') or 'Ninguna / En espera'}")
            
        if state.get("active_subobjective"):
            lines.append(f"- Sub-objetivo Inmediato: {state.get('active_subobjective')}")
        if state.get("threat_level"):
            lines.append(f"- Nivel de Amenaza: {state.get('threat_level')}")

    # 4. Factions & Power Balance
    if config.get("factions", {}).get("enabled"):
        factions_mod = config["factions"]
        b_type = factions_mod.get("balance_type", "percentage")
        f_list = factions_mod.get("list", [])
        def_val = (100 // len(f_list)) if b_type == "percentage" and f_list else (25 // len(f_list) if b_type == "districts" and f_list else 10)

        raw_f_state = _parse_json_field(state.get("faction_state_json"), {})
        # Pre-seed with configured factions so none disappear
        f_state = {fac: def_val for fac in f_list}
        if isinstance(raw_f_state, dict):
            for k, v in raw_f_state.items():
                matched = find_matching_faction_key(k, list(f_state.keys()))
                if matched:
                    f_state[matched] = v
                else:
                    f_state[k] = v

        if f_state:
            suffix = "%" if b_type == "percentage" else "/25 Distritos" if b_type == "districts" else " pts"
            f_strs = [f"{k}: {v}{suffix}" for k, v in f_state.items()]
            if b_type == "percentage":
                lines.append(f"- Control de Facciones (MODO % — BASE 100% ESTRICTA): " + " | ".join(f_strs))
                lines.append("  * REGLA MATEMÁTICA: La suma de todas las facciones es siempre 100%. Todo cambio en misiones ('Éxito' o 'Fallo') DEBE ser de SUMA CERO (ej. 'Humanos +5% · Demonios -5%'). ¡PROHIBIDO poner cifras asimétricas como +5% y -3%!")
            elif b_type == "districts":
                lines.append(f"- Control de Facciones (MODO DISTRITOS/ZONAS — TOTAL FIJO 25 ZONAS): " + " | ".join(f_strs))
                lines.append("  * REGLA: Total fijo de 25 zonas. Todo cambio transfiere zonas territoriales entre facciones (ej. 'Humanos +1 Zona · Demonios -1 Zona').")
            else:
                lines.append(f"- Control de Facciones (MODO PUNTOS LIBRES): " + " | ".join(f_strs))

    # 5. Survival
    if config.get("survival", {}).get("enabled"):
        srv = _parse_json_field(state.get("survival_json"), {})
        lines.append(f"- Supervivencia: Salud: {srv.get('health', 100)}%, Saciedad: {srv.get('satiety', 'Normal')}, Condición: {srv.get('condition', 'Saludable')}")

    # 6. Reputation
    if config.get("reputation", {}).get("enabled"):
        lines.append(f"- Reputación: Nivel {state.get('reputation_level', 1)} [{state.get('reputation_label') or 'Desconocido'}]")

    # 7. World Entities
    if config.get("world_entities", {}).get("enabled"):
        ents = _parse_json_field(state.get("world_entities_json"), {})
        if not ents and config["world_entities"].get("entities"):
            ents = config["world_entities"]["entities"]
        if ents:
            ent_strs = [f"{k} ({v})" for k, v in ents.items()]
            lines.append(f"- Entidades Clave: " + ", ".join(ent_strs))

    # 8. Custom Metric
    if config.get("custom_metric", {}).get("enabled"):
        m_name = config["custom_metric"].get("name", "Métrica")
        val = state.get("custom_metric_value") or "0"
        lines.append(f"- {m_name}: {val}")

    # 9. Agenda / Events Schedule
    if config.get("agenda", {}).get("enabled"):
        agenda_raw = state.get("agenda_json") or state.get("agenda")
        agenda_list = _parse_json_field(agenda_raw, []) if isinstance(agenda_raw, str) else (agenda_raw or [])
        if agenda_list:
            lines.append("- Agenda / Cronograma:")
            if isinstance(agenda_list, list):
                for it in agenda_list:
                    if isinstance(it, dict):
                        t = it.get("time", "")
                        txt = it.get("text", "")
                        lines.append(f"  * {f'[{t}] ' if t else ''}{txt}")
                    else:
                        lines.append(f"  * {it}")
            elif isinstance(agenda_list, str):
                lines.append(f"  * {agenda_list}")

    return "\n".join(lines)


def parse_tracker_update_block(text: str) -> Tuple[Optional[dict], str]:
    """
    Finds and parses [TRACKER_UPDATE: {...}] or [TRACKER_UPDATE] {...} [/TRACKER_UPDATE]
    from raw LLM output, properly handling nested braces.
    Returns (dict_or_none, cleaned_text_without_tracker_block).
    """
    if not text or "TRACKER_UPDATE" not in text:
        return None, text

    marker_match = re.search(r'\[TRACKER_UPDATE(?::|\s*\]|\s*)', text, re.IGNORECASE)
    if not marker_match:
        return None, text

    start_idx = marker_match.end()
    first_brace = text.find('{', start_idx)
    if first_brace == -1:
        # Check if the opening brace was right before the marker
        return None, text

    # Balance curly braces
    depth = 0
    in_string = False
    escape = False
    end_brace = -1

    for i in range(first_brace, len(text)):
        char = text[i]
        if in_string:
            if escape:
                escape = False
            elif char == '\\':
                escape = True
            elif char == '"':
                in_string = False
        else:
            if char == '"':
                in_string = True
            elif char == '{':
                depth += 1
            elif char == '}':
                depth -= 1
                if depth == 0:
                    end_brace = i
                    break

    if end_brace == -1:
        return None, text

    json_str = text[first_brace:end_brace + 1]
    parsed = None
    try:
        # Sanitize JSON: remove leading '+' from numbers (e.g. +60 -> 60) and trailing commas
        cleaned_json_str = re.sub(r':\s*\+(\d+)', r': \1', json_str)
        cleaned_json_str = re.sub(r',\s*([\}\]])', r'\1', cleaned_json_str)
        parsed = json.loads(cleaned_json_str)
    except Exception as ex:
        try:
            parsed = json.loads(json_str)
        except Exception:
            logger.debug("[Tracker Parser] Error parsing JSON block: %s", ex)
            return None, text

    # Calculate removal range
    match_start = marker_match.start()
    match_end = end_brace + 1

    rest = text[match_end:]
    closing_match = re.match(r'^\s*(?:\]|\[/TRACKER_UPDATE\])', rest, re.IGNORECASE)
    if closing_match:
        match_end += closing_match.end()

    cleaned = (text[:match_start] + text[match_end:]).strip()
    return parsed, cleaned


def extract_quest_from_markdown(text: str) -> Optional[dict]:
    """
    Extracts structured quest data if the LLM output contains a markdown mission card:
    ⚜️ Misión — [Título] · [Asignado por]
    | [Título] | Dificultad ★☆☆ |
    |---|---|
    | Contenido | ... |
    | Éxito | +60 Oro · Humanos +2 · Demonios -2 ... |
    | Fallo | ... |
    """
    if not text or ("Misión" not in text and "Mision" not in text):
        return None

    # Header match: ⚜️ Misión — Title · Issuer
    header_m = re.search(r'⚜️\s*Misi[oó]n\s*[-—–]\s*([^\n·|]+?)(?:\s*[·•]\s*([^\n|]+))?(?:\n|$)', text, re.IGNORECASE)
    if not header_m:
        return None

    title = header_m.group(1).strip()
    issuer = (header_m.group(2) or "").strip()

    # Extract table portion
    table_m = re.search(r'(\|\s*' + re.escape(title) + r'[\s\S]+?)(?:\n\n|\n(?![|])|$)', text, re.IGNORECASE)
    table_text = table_m.group(1) if table_m else text

    # Difficulty
    diff_m = re.search(r'Dificultad\s*([★☆]+|\d+/\d+)', table_text, re.IGNORECASE)
    difficulty = diff_m.group(1).strip() if diff_m else "★☆☆"

    # Contenido
    desc_m = re.search(r'\|\s*Contenido\s*\|\s*([^|\n]+)', table_text, re.IGNORECASE)
    description = desc_m.group(1).strip() if desc_m else ""

    # Éxito
    exito_m = re.search(r'\|\s*[ÉE]xito\s*\|\s*([^|\n]+)', table_text, re.IGNORECASE)
    exito_str = exito_m.group(1).strip() if exito_m else ""

    # Fallo
    fallo_m = re.search(r'\|\s*Fallo\s*\|\s*([^|\n]+)', table_text, re.IGNORECASE)
    fallo_str = fallo_m.group(1).strip() if fallo_m else ""

    reward_gold = 0
    if exito_str:
        gold_m = re.search(r'(?:\+|\b)(\d+)\s*(?:Oro|Cristales|Monedas|💎|Coins|Gold)', exito_str, re.IGNORECASE)
        if not gold_m:
            gold_m = re.search(r'\+(\d+)', exito_str)
        if gold_m:
            try:
                reward_gold = int(gold_m.group(1))
            except (ValueError, TypeError):
                reward_gold = 0

    reward_factions = {}
    if exito_str:
        fac_matches = re.findall(r'([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?', exito_str, re.IGNORECASE)
        for m in fac_matches:
            f_name = m[0]
            f_val = m[1]
            try:
                reward_factions[f_name] = int(f_val)
            except (ValueError, TypeError):
                pass

    failure_factions = {}
    if fallo_str:
        fail_fac_matches = re.findall(r'([A-Za-zÁÉÍÓÚáéíóúñÑ]+)\s*([+-]\d+)\s*(%|zonas?|distritos?|pts)?', fallo_str, re.IGNORECASE)
        for m in fail_fac_matches:
            f_name = m[0]
            f_val = m[1]
            try:
                failure_factions[f_name] = int(f_val)
            except (ValueError, TypeError):
                pass

    return {
        "title": title,
        "issuer": issuer,
        "difficulty": difficulty,
        "description": description,
        "reward_gold": reward_gold,
        "reward_factions": reward_factions,
        "failure_penalty": fallo_str,
        "failure_factions": failure_factions,
        "status": "active",
        "reward_claimed": False
    }


def extract_economy_delta_from_dialogue(text: str) -> Optional[int]:
    """
    Extracts transaction delta if dialogue contains:
    - NPC charging: "Son -10 [moneda]" / "Son -10" -> returns -10
    - NPC paying non-quest: "Toma +15 [moneda]" / "Aquí tienes +15" -> returns +15
    """
    if not text:
        return None

    # 1. Look for charges: Son -X (e.g. "Son -10 Cristales", "Son -10 Oro", "Son -10")
    charge_m = re.search(r'\bSon\s*-\s*(\d+)', text, re.IGNORECASE)
    if charge_m:
        try:
            return -int(charge_m.group(1))
        except (ValueError, TypeError):
            pass

    # 2. Look for payments: Toma +X or Aquí tienes +X
    pay_m = re.search(r'\b(?:Toma|Aqu[ií]\s*tienes)\s*\+\s*(\d+)', text, re.IGNORECASE)
    if pay_m:
        try:
            return int(pay_m.group(1))
        except (ValueError, TypeError):
            pass
    return None


def extract_quest_completion_from_dialogue(text: str) -> bool:
    """
    Detects if dialogue explicitly declares quest completion, e.g.:
    - "¡Misión cumplida!"
    - "Misión cumplida"
    - "contrato cumplido"
    - "trabajo cumplido"
    """
    if not text:
        return False
    return bool(re.search(r'\b(?:misi[oó]n|contrato|trabajo)\s+cumplid[ao]\b', text, re.IGNORECASE))


def extract_quest_failure_from_dialogue(text: str) -> bool:
    """
    Detects if dialogue explicitly declares quest failure, e.g.:
    - "¡Misión fallida!"
    - "misión fracasada"
    - "contrato fallido"
    """
    if not text:
        return False
    return bool(re.search(r'\b(?:misi[oó]n|contrato|trabajo)\s+(?:fallid[ao]|fracasad[ao])\b', text, re.IGNORECASE))


def extract_quest_cancellation_from_dialogue(text: str) -> bool:
    """
    Detects if dialogue or narrative explicitly declares quest cancellation, rejection or refusal.
    """
    if not text:
        return False
    patterns = [
        r'\b(?:negativa|se\s+niega|rechaz[aó])\s+a\s+aceptar\s+(?:el\s+contrato|la\s+misi[oó]n|el\s+encargo|ninguna\s+misi[oó]n)\b',
        r'\b(?:misi[oó]n|contrato|encargo)\s+(?:rechazad[ao]|cancelad[ao]|abandonad[ao])\b',
        r'\bfirme\s+negativa\s+.*?\b(?:aceptar|contrato|misi[oó]n)\b',
    ]
    for p in patterns:
        if re.search(p, text, re.IGNORECASE):
            return True
    return False


def is_quest_rejection(user_text: str, dialogue_text: str = "") -> bool:
    """
    Detects if the user or narrative explicitly rejects, cancels or refuses a quest.
    """
    if user_text:
        user_patterns = [
            r'\bno\s+(?:voy\s+a\s+|puedo\s+|quiero\s+)?acept(?:o|ar|ar[eé]|aremos)\s*(?:ningun[ao]|la|este?|el)?\s*(?:misi[oó]n|contrato|oferta|encargo|trabajo)?\b',
            r'\brechaz(?:o|ar|ar[eé]|amos)\s*(?:la|este?|el|esta)?\s*(?:misi[oó]n|contrato|oferta|encargo|trabajo)?\b',
            r'\bme\s+niego\s*(?:a\s+aceptar)?\b',
            r'\bpaso\s+de\s+(?:la|esta|ninguna|este|el)?\s*(?:misi[oó]n|contrato|oferta|encargo|trabajo)\b',
            r'\b(?:cancel(?:o|ar)|abandon(?:o|ar))\s+(?:la|este?|el|esta)?\s*(?:misi[oó]n|contrato|encargo|trabajo)\b',
        ]
        for p in user_patterns:
            if re.search(p, user_text, re.IGNORECASE):
                return True
    if dialogue_text and extract_quest_cancellation_from_dialogue(dialogue_text):
        return True
    return False


async def apply_tracker_update(
    db: aiosqlite.Connection,
    conversation_id: int,
    updates: dict
) -> dict:
    """
    Applies partial updates or deltas to conversation_tracker_state.
    Handles numeric deltas (e.g. economy_delta), JSON merges, and deterministic quest rewards.
    """
    if not updates or not isinstance(updates, dict):
        return {}

    state, tracker_config = await get_or_create_tracker(db, conversation_id)
    if not state:
        return {}

    db_updates = {}
    has_economy = bool(tracker_config.get("economy", {}).get("enabled")) if tracker_config else True

    # 0. Quest Completion & Deterministic Reward Disbursement
    is_quest_complete = (
        updates.get("quest_completed") is True
        or updates.get("quest_status") == "completed"
        or (isinstance(updates.get("active_quest_data"), dict) and updates["active_quest_data"].get("status") == "completed")
    )
    if is_quest_complete:
        # Suppress manual economy_delta during quest completion: the quest contract is the sole source of reward
        updates["economy_delta"] = None

        cur_quest = _parse_json_field(state.get("active_quest_json"), {})
        if not cur_quest and isinstance(updates.get("active_quest_data"), dict):
            cur_quest = updates["active_quest_data"]

        if cur_quest and not cur_quest.get("reward_claimed", False):
            # A. Payout Money (only if economy is enabled)
            gold = 0
            if has_economy:
                try:
                    gold = int(cur_quest.get("reward_gold") or 0)
                except (ValueError, TypeError):
                    gold = 0

                if gold > 0:
                    current_econ = int(state.get("economy_amount") or 0)
                    db_updates["economy_amount"] = current_econ + gold
                    logger.info("[Tracker] Quest '%s' completed! Paid %d gold (New total: %d)", cur_quest.get("title"), gold, db_updates["economy_amount"])

            # B. Apply Faction Shifts from Mission Reward
            rfac = cur_quest.get("reward_factions", {})
            if rfac and isinstance(rfac, dict):
                current_fac_updates = updates.get("faction_updates") or updates.get("faction_state") or {}
                if not isinstance(current_fac_updates, dict):
                    current_fac_updates = {}
                for fk, fv in rfac.items():
                    try:
                        current_fac_updates[fk] = int(fv)
                    except (ValueError, TypeError):
                        pass
                updates["faction_updates"] = current_fac_updates

            # C. Mark completed and clear active_quest
            cur_quest["status"] = "completed"
            cur_quest["reward_claimed"] = True
            db_updates["active_quest_json"] = json.dumps(cur_quest)
            db_updates["active_quest"] = "Ninguna"
            db_updates["active_subobjective"] = "Buscar nuevo contrato o descansar"
        elif cur_quest and cur_quest.get("reward_claimed", False):
            logger.info("[Tracker] Quest '%s' already claimed, skipping duplicate payout.", cur_quest.get("title"))
            db_updates["active_quest"] = "Ninguna"

    # 0.1 Quest Cancellation / Rejection / Abandonment
    is_quest_cancelled = (
        updates.get("quest_cancelled") is True
        or updates.get("quest_status") in ("cancelled", "rejected", "abandoned")
        or (updates.get("active_quest") == "Ninguna" and not is_quest_complete and not updates.get("quest_failed"))
    )
    if is_quest_cancelled and not is_quest_complete:
        cur_quest = _parse_json_field(state.get("active_quest_json"), {})
        if cur_quest and isinstance(cur_quest, dict) and cur_quest.get("status") == "active":
            cur_quest["status"] = "cancelled"
            cur_quest["reward_claimed"] = False
            db_updates["active_quest_json"] = json.dumps(cur_quest)
        elif not cur_quest:
            db_updates["active_quest_json"] = "{}"
        db_updates["active_quest"] = "Ninguna"
        logger.info("[Tracker] Quest marked as cancelled/cleared without rewards or penalties.")

    # 0.2 Quest Assignment (when starting a new mission)
    q_in = updates.get("active_quest_data") or updates.get("quest")
    if isinstance(q_in, dict) and q_in.get("title") and not is_quest_complete and not is_quest_cancelled:
        fac_mod = tracker_config.get("factions", {}) if tracker_config else {}
        b_type = fac_mod.get("balance_type", "percentage")
        f_list = fac_mod.get("list", [])

        raw_rf = q_in.get("reward_factions") if isinstance(q_in.get("reward_factions"), dict) else {}
        norm_rf = normalize_faction_deltas(raw_rf, b_type, f_list)

        raw_ff = q_in.get("failure_factions") if isinstance(q_in.get("failure_factions"), dict) else {}
        norm_ff = normalize_faction_deltas(raw_ff, b_type, f_list)

        norm_quest = {
            "title": str(q_in.get("title")).strip(),
            "issuer": str(q_in.get("issuer") or "").strip(),
            "difficulty": str(q_in.get("difficulty") or "★☆☆").strip(),
            "description": str(q_in.get("description") or q_in.get("content") or "").strip(),
            "reward_gold": max(0, int(q_in.get("reward_gold") or 0)) if has_economy else 0,
            "reward_factions": norm_rf,
            "failure_penalty": str(q_in.get("failure_penalty") or "").strip(),
            "failure_factions": norm_ff,
            "status": str(q_in.get("status") or "active"),
            "reward_claimed": bool(q_in.get("reward_claimed", False)),
        }
        db_updates["active_quest_json"] = json.dumps(norm_quest)
        db_updates["active_quest"] = norm_quest["title"]

    # 0.3 Quest Failure
    is_quest_failed = (
        updates.get("quest_failed") is True
        or updates.get("quest_status") == "failed"
        or (isinstance(updates.get("active_quest_data"), dict) and updates["active_quest_data"].get("status") == "failed")
    )
    if is_quest_failed:
        cur_quest = _parse_json_field(state.get("active_quest_json"), {})
        if not cur_quest and isinstance(updates.get("active_quest_data"), dict):
            cur_quest = updates["active_quest_data"]

        if cur_quest and cur_quest.get("status") == "active":
            # Apply failure faction penalty if defined
            ffac = cur_quest.get("failure_factions", {})
            if ffac and isinstance(ffac, dict):
                current_fac_updates = updates.get("faction_updates") or updates.get("faction_state") or {}
                if not isinstance(current_fac_updates, dict):
                    current_fac_updates = {}
                for fk, fv in ffac.items():
                    try:
                        current_fac_updates[fk] = int(fv)
                    except (ValueError, TypeError):
                        pass
                updates["faction_updates"] = current_fac_updates
                logger.info("[Tracker] Quest '%s' failed! Applying failure faction shifts: %s", cur_quest.get("title"), ffac)

            cur_quest["status"] = "failed"
            db_updates["active_quest_json"] = json.dumps(cur_quest)
            db_updates["active_quest"] = "Ninguna"
            db_updates["active_subobjective"] = "Misión fallida"

    # 1. Economy delta or direct set (only if economy is enabled)
    if has_economy:
        if "economy_delta" in updates and updates["economy_delta"] is not None:
            try:
                delta = int(updates["economy_delta"])
                current = int(state.get("economy_amount") or 0)
                db_updates["economy_amount"] = max(0, current + delta)
            except (ValueError, TypeError):
                pass
        elif "economy_amount" in updates and updates["economy_amount"] is not None:
            try:
                db_updates["economy_amount"] = max(0, int(updates["economy_amount"]))
            except (ValueError, TypeError):
                pass

    # 2. Scalar string fields
    for field in (
        "player_rank", "player_faction", "player_affiliation",
        "active_quest", "active_subobjective", "threat_level",
        "reputation_label", "custom_metric_value"
    ):
        if field in updates and updates[field] is not None:
            val = str(updates[field]).strip()
            if val:
                db_updates[field] = val

    # 3. Reputation level
    if "reputation_level_delta" in updates and updates["reputation_level_delta"] is not None:
        try:
            cur_lvl = int(state.get("reputation_level") or 1)
            db_updates["reputation_level"] = max(1, cur_lvl + int(updates["reputation_level_delta"]))
        except (ValueError, TypeError):
            pass
    elif "reputation_level" in updates and updates["reputation_level"] is not None:
        try:
            db_updates["reputation_level"] = max(1, int(updates["reputation_level"]))
        except (ValueError, TypeError):
            pass

    # 4. Survival JSON merge
    srv_in = updates.get("survival") or updates.get("survival_updates")
    if isinstance(srv_in, dict):
        current_srv = _parse_json_field(state.get("survival_json"), {})
        if "health_delta" in srv_in:
            try:
                cur_h = int(current_srv.get("health", 100))
                current_srv["health"] = max(0, min(100, cur_h + int(srv_in["health_delta"])))
            except (ValueError, TypeError):
                pass
        for k in ("health", "satiety", "condition"):
            if k in srv_in and srv_in[k] is not None:
                current_srv[k] = srv_in[k]
        db_updates["survival_json"] = json.dumps(current_srv)

    # 5. Factions JSON merge
    fac_in = updates.get("faction_state") or updates.get("faction_updates")
    if isinstance(fac_in, dict):
        current_fac = _parse_json_field(state.get("faction_state_json"), {})
        fac_mod = tracker_config.get("factions", {}) if tracker_config else {}
        f_list = fac_mod.get("list", [])
        b_type = fac_mod.get("balance_type", "percentage")
        def_val = (100 // len(f_list)) if b_type == "percentage" and f_list else (25 // len(f_list) if b_type == "districts" and f_list else 10)

        # Pre-seed missing configured factions so none ever disappear
        for fac in f_list:
            matched = find_matching_faction_key(fac, list(current_fac.keys()))
            if not matched:
                current_fac[fac] = def_val

        is_delta = "faction_updates" in updates and "faction_state" not in updates
        modified_keys = []
        for k, v in fac_in.items():
            matched_key = find_matching_faction_key(k, list(current_fac.keys())) or k
            try:
                numeric_val = int(v)
            except (ValueError, TypeError):
                numeric_val = None

            if numeric_val is not None:
                if is_delta:
                    cur_val = int(current_fac.get(matched_key, def_val))
                    current_fac[matched_key] = max(0, cur_val + numeric_val)
                else:
                    current_fac[matched_key] = max(0, numeric_val)
                modified_keys.append(matched_key)
            else:
                current_fac[matched_key] = v

        # In percentage mode, guarantee strict 100% sum
        all_factions = f_list if f_list else list(current_fac.keys())
        if b_type == "percentage" and len(all_factions) > 1:
            total_current = sum(int(current_fac.get(k, 0)) for k in all_factions)
            if total_current != 100:
                if 0 < len(modified_keys) < len(all_factions):
                    mod_sum = sum(int(current_fac.get(k, 0)) for k in modified_keys)
                    mod_sum = min(100, max(0, mod_sum))
                    remaining_pct = 100 - mod_sum
                    other_factions = [f for f in all_factions if f not in modified_keys]
                    if other_factions:
                        old_other_sum = sum(int(current_fac.get(f, def_val)) for f in other_factions)
                        if old_other_sum > 0:
                            allocated = 0
                            for f in other_factions[:-1]:
                                share = round((int(current_fac.get(f, def_val)) / old_other_sum) * remaining_pct)
                                current_fac[f] = max(0, share)
                                allocated += current_fac[f]
                            current_fac[other_factions[-1]] = max(0, remaining_pct - allocated)
                        else:
                            eq_share = remaining_pct // len(other_factions)
                            for f in other_factions:
                                current_fac[f] = eq_share
                            current_fac[other_factions[-1]] += remaining_pct - (eq_share * len(other_factions))
                else:
                    if total_current > 0:
                        allocated = 0
                        for f in all_factions[:-1]:
                            share = round((int(current_fac.get(f, def_val)) / total_current) * 100)
                            current_fac[f] = max(0, share)
                            allocated += current_fac[f]
                        current_fac[all_factions[-1]] = max(0, 100 - allocated)

        db_updates["faction_state_json"] = json.dumps(current_fac)

    # 6. World entities JSON merge
    ent_in = updates.get("world_entities") or updates.get("world_entities_updates")
    if isinstance(ent_in, dict):
        current_ent = _parse_json_field(state.get("world_entities_json"), {})
        current_ent.update(ent_in)
        db_updates["world_entities_json"] = json.dumps(current_ent)

    # 7. Agenda JSON
    agenda_in = updates.get("agenda") or updates.get("agenda_json")
    if agenda_in is not None:
        if isinstance(agenda_in, (list, dict)):
            db_updates["agenda_json"] = json.dumps(agenda_in)
        elif isinstance(agenda_in, str):
            try:
                parsed = json.loads(agenda_in)
                db_updates["agenda_json"] = json.dumps(parsed)
            except Exception:
                db_updates["agenda_json"] = json.dumps([{"text": agenda_in}])

    if not db_updates:
        return state

    # Execute update
    fields = [f"{k} = ?" for k in db_updates.keys()]
    values = list(db_updates.values())
    fields.append("updated_at = datetime('now')")
    values.append(conversation_id)

    await db.execute(
        f"UPDATE conversation_tracker_state SET {', '.join(fields)} WHERE conversation_id = ?",
        values,
    )
    await db.commit()

    # Re-fetch updated state
    async with db.execute(
        "SELECT * FROM conversation_tracker_state WHERE conversation_id = ?",
        (conversation_id,),
    ) as cur:
        updated_row = await cur.fetchone()

    return dict(updated_row) if updated_row else {}


async def complete_active_quest(db: aiosqlite.Connection, conversation_id: int) -> dict:
    """Convenience helper to complete the current active quest and disburse rewards."""
    return await apply_tracker_update(db, conversation_id, {"quest_completed": True})


async def fail_active_quest(db: aiosqlite.Connection, conversation_id: int) -> dict:
    """Convenience helper to fail the current active quest."""
    return await apply_tracker_update(db, conversation_id, {"quest_failed": True})


async def cancel_active_quest(db: aiosqlite.Connection, conversation_id: int) -> dict:
    """Convenience helper to cancel or reject the current active quest without rewards or penalties."""
    return await apply_tracker_update(db, conversation_id, {"quest_cancelled": True, "active_quest": "Ninguna"})


