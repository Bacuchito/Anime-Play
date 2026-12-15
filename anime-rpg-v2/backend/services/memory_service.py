"""
Memory service - injects active lore notes and handles autonomous memory/cast extraction.
"""
import json
import re
import logging
import aiosqlite
import unicodedata
from db.connection import DATABASE_PATH

from utils import _safe_int, is_duplicate_person, normalize_name, is_generic_npc_name

logger = logging.getLogger(__name__)


def strip_accents(text: str) -> str:
    """Normalize and strip accents, lowercase, and trim."""
    if not text:
        return ""
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn").lower().strip()



SKILL_ALIASES: dict[str, list[str]] = {
    "mana sensing": ["deteccion de mana", "sentido de mana", "percepcion de mana", "rastreo de mana", "sensor de mana", "sensing", "mana sense", "sentir mana", "percibir mana"],
    "combate desarmado": ["artes marciales", "golpe desarmado", "pelea desarmada", "combate cuerpo a cuerpo", "punetazo", "puno", "desarmado", "unarmed", "golpes fisicos"],
    "electromagnetismo": ["electromagnetico", "control electromagnetico", "rayo", "electricidad", "campo electromagnetico", "relampago", "descarga electrica", "chispa electromagnetica"],
    "railgun de mana": ["railgun", "canon de riel", "canon de riel de mana", "disparo de railgun", "tiro de railgun", "proyectil de riel", "canon electromagnetico", "disparo de riel"],
}


def find_matching_skill(candidate_name: str, skills_list: list[dict]) -> dict | None:
    """Robust skill matching with accent stripping, synonyms/aliases, and distinctive token overlap."""
    cand_norm = strip_accents(candidate_name)
    if not cand_norm:
        return None

    # 1. Exact match (accent-stripped)
    for s in skills_list:
        if strip_accents(s["name"]) == cand_norm:
            return s

    # 2. Substring match
    for s in skills_list:
        s_norm = strip_accents(s["name"])
        if cand_norm in s_norm or s_norm in cand_norm:
            return s

    # 3. Known aliases check
    for s in skills_list:
        s_norm = strip_accents(s["name"])
        aliases = SKILL_ALIASES.get(s_norm, [])
        if any(cand_norm == a or a in cand_norm or cand_norm in a for a in aliases):
            return s

    # 4. Significant token overlap check (e.g. "railgun" token matches "railgun de mana")
    stopwords = {"para", "como", "sobre", "entre", "hacia", "hasta", "desde", "mana", "arte", "estilo"}
    cand_tokens = [t for t in re.split(r'\s+', cand_norm) if len(t) >= 4 and t not in stopwords]
    for s in skills_list:
        s_norm = strip_accents(s["name"])
        s_tokens = [t for t in re.split(r'\s+', s_norm) if len(t) >= 4 and t not in stopwords]
        if any(t in s_tokens for t in cand_tokens):
            return s

    return None



async def get_active_lore_notes(db: aiosqlite.Connection, conversation_id: int) -> list[dict]:
    """Fetch all active lore notes for a partida and its world, ordered by sort_order."""
    cur_c = await db.execute("SELECT world_id FROM conversations WHERE id = ?", (conversation_id,))
    c_row = await cur_c.fetchone()
    world_id = c_row["world_id"] if c_row and "world_id" in c_row.keys() else None

    cursor = await db.execute(
        """
        SELECT id, conversation_id, world_id, title, content, category, entity_name, is_active, sort_order
        FROM lore_notes
        WHERE is_active = 1 AND (conversation_id = ? OR (world_id IS NOT NULL AND world_id = ?))
        ORDER BY sort_order ASC, id ASC
        """,
        (conversation_id, world_id if world_id else -1),
    )
    rows = await cursor.fetchall()
    return [dict(row) for row in rows]


async def get_conversation_history(db: aiosqlite.Connection, conversation_id: int, limit: int = 100) -> list[dict]:
    """Fetch the most recent message history for a conversation in chronological order."""
    cursor = await db.execute(
        """
        SELECT id, role, content, created_at
        FROM (
            SELECT id, role, content, created_at
            FROM messages
            WHERE conversation_id = ?
            ORDER BY id DESC
            LIMIT ?
        )
        ORDER BY id ASC
        """,
        (conversation_id, limit),
    )
    rows = await cursor.fetchall()
    return [dict(row) for row in rows]


async def get_last_scene_header(db: aiosqlite.Connection, conversation_id: int) -> str | None:
    """Fetch the most recent valid scene header from assistant messages in the conversation."""
    cursor = await db.execute(
        """
        SELECT content FROM messages
        WHERE conversation_id = ? AND role = 'assistant' AND (content LIKE '%| D%' OR content LIKE '%Año Imperial%')
        ORDER BY id DESC LIMIT 5
        """,
        (conversation_id,),
    )
    rows = await cursor.fetchall()
    for r in rows:
        content = r["content"] or ""
        for line in content.splitlines():
            line = line.strip()
            if (line.startswith('|') and len(line.split('|')) >= 4) or re.search(r'D\d+\s*\|\s*Año Imperial', line, re.IGNORECASE):
                tokens = [t.strip() for t in line.split('|') if t.strip()]
                if len(tokens) >= 3:
                    return line if line.startswith('|') else f"| {line}"
    return None


async def save_message(
    db: aiosqlite.Connection | None = None,
    conversation_id: int = 0,
    role: str = "",
    content: str = "",
    db_path: str = DATABASE_PATH,
) -> int:
    """Save a message to the database and return its ID."""
    if db is not None:
        try:
            cursor = await db.execute(
                "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)",
                (conversation_id, role, content),
            )
            await db.commit()
            return cursor.lastrowid
        except (ValueError, aiosqlite.Error) as err:
            if "no active connection" not in str(err).lower():
                raise

    async with aiosqlite.connect(db_path, timeout=30.0) as conn:
        conn.row_factory = aiosqlite.Row
        await conn.execute("PRAGMA busy_timeout = 30000;")
        cursor = await conn.execute(
            "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)",
            (conversation_id, role, content),
        )
        await conn.commit()
        return cursor.lastrowid


async def get_cast_members(db: aiosqlite.Connection, conversation_id: int) -> list[dict]:
    """Fetch all cast members for a conversation, filtering out generic mobs and grunts."""
    cursor = await db.execute(
        "SELECT id, name, avatar_path, role, relationship, description, affinity, track_affinity, is_deceased FROM cast_members WHERE conversation_id = ? ORDER BY affinity DESC, name COLLATE NOCASE ASC, sort_order ASC, id ASC",
        (conversation_id,),
    )
    rows = await cursor.fetchall()
    return [dict(row) for row in rows if not is_generic_npc_name(dict(row).get("name", ""))]


async def auto_extract_and_save_memories(
    conversation_id: int,
    user_turn: str,
    assistant_turn: str,
    config: dict,
    db: aiosqlite.Connection | None = None,
    db_path: str = DATABASE_PATH,
    skip_tracker_update: bool = False,
) -> dict:
    """
    Background worker that analyzes the turn exchange and autonomously extracts:
    1. New important lore / memories -> saves to lore_notes
    2. New secondary characters -> saves to cast_members
    3. RPG progression: XP gains, rank upgrades, and new skills learned by the protagonist
    4. Affinity shifts: updates cast_members.affinity (-100 to 300, max +5 gain, max -30 loss per turn)
    Returns dict: {"saved_lore": [...], "saved_cast": [...], "skill_updates": [...], "stat_updates": [...], "new_skills": [...], "affinity_updates": [...]}
    """
    if db is not None:
        return await _execute_auto_extract_and_save_memories(
            db, conversation_id, user_turn, assistant_turn, config, skip_tracker_update=skip_tracker_update
        )
    async with aiosqlite.connect(db_path, timeout=30.0) as conn:
        conn.row_factory = aiosqlite.Row
        await conn.execute("PRAGMA busy_timeout = 30000;")
        return await _execute_auto_extract_and_save_memories(
            conn, conversation_id, user_turn, assistant_turn, config, skip_tracker_update=skip_tracker_update
        )


async def _execute_auto_extract_and_save_memories(
    db: aiosqlite.Connection,
    conversation_id: int,
    user_turn: str,
    assistant_turn: str,
    config: dict,
    skip_tracker_update: bool = False,
) -> dict:
    from services.llm_service import complete_llm_response
    from services.progression import calculate_rank_upgrade

    # Gather existing cast, lore, skills, and attributes to avoid duplicates & calculate XP
    existing_cast = await get_cast_members(db, conversation_id)
    existing_lore = await get_active_lore_notes(db, conversation_id)

    protagonist_name = "Aventurero"
    cur_p = await db.execute("SELECT protagonist_name FROM conversations WHERE id = ?", (conversation_id,))
    p_row = await cur_p.fetchone()
    if p_row and p_row[0]:
        protagonist_name = p_row[0].strip()

    cast_names = [c["name"].lower() for c in existing_cast] + [protagonist_name.lower()]
    lore_titles = [l["title"].lower() for l in existing_lore]

    existing_skills = []
    existing_attrs = []
    current_sheet = {}
    cur = await db.execute("SELECT id, name, rank, xp, category FROM character_skills WHERE conversation_id = ?", (conversation_id,))
    existing_skills = [dict(r) for r in await cur.fetchall()]
    cur = await db.execute("SELECT id, name, rank, xp FROM character_attributes WHERE conversation_id = ?", (conversation_id,))
    existing_attrs = [dict(r) for r in await cur.fetchall()]
    cur = await db.execute("SELECT tier, affiliation, title, status FROM character_sheets WHERE conversation_id = ?", (conversation_id,))
    row_sheet = await cur.fetchone()
    if row_sheet:
        current_sheet = dict(row_sheet)

    skills_summary = ", ".join(f"{s['name']} ({s['rank']} [{s['xp']}/100])" for s in existing_skills) or "Ninguna registrada"
    attrs_summary = ", ".join(f"{a['name']} ({a['rank']} [{a['xp']}/100])" for a in existing_attrs) or "Ninguno registrado"
    cast_summary = ", ".join(f"{c['name']} (Afinidad: {c.get('affinity', 0) or 0})" for c in existing_cast) or "Ninguno"
    sheet_summary = f"Tier: '{current_sheet.get('tier', 'Beginner')}', Affiliation: '{current_sheet.get('affiliation', 'Ninguna')}', Title: '{current_sheet.get('title', 'Ninguno')}', Status: '{current_sheet.get('status', 'Normal 🟢')}'"

    # World Tracker state & configuration (if active)
    from services.tracker_service import get_or_create_tracker, has_active_tracker_modules, format_tracker_for_prompt, apply_tracker_update
    tracker_state, tracker_config = await get_or_create_tracker(db, conversation_id)
    has_tracker = has_active_tracker_modules(tracker_config)
    tracker_summary = format_tracker_for_prompt(tracker_state, tracker_config) if has_tracker else ""

    has_economy = bool(tracker_config.get("economy", {}).get("enabled")) if tracker_config else False
    tracker_prompt_part = ""
    if has_tracker and tracker_summary:
        econ_rule = (
            "     * 'economy_delta': cambio numérico neto ÚNICAMENTE si un NPC cobra ('Son -X') o paga ('Toma +X') explícitamente en el diálogo. ¡PROHIBIDO TOTALMENTE extraer 'economy_delta' por misiones activas o recompensas de contrato, ya que las misiones se liquidan automáticamente al completarse! Si no hay una fórmula explícita de compra/venta ('Son -X' o 'Toma +X') en el texto, DEBE SER SIEMPRE null.\n"
            if has_economy else ""
        )
        tracker_prompt_part = (
            f"\n\n7. Tracker del Mundo ({tracker_summary}):\n"
            "   - Si en el turno el jugador recibió o avanzó en una misión, cambió de rango, sufrió heridas o alteró facciones:\n"
            f"{econ_rule}"
            "     * 'active_quest': título de nueva misión aceptada o null. Si culminó con éxito, o fue rechazada/cancelada por el jugador, pon 'Ninguna'. (¡PROHIBIDO poner una misión como activa si el jugador la rechazó o se negó!).\n"
            "     * 'quest_completed': true ÚNICAMENTE si la misión activa culminó con éxito y se entregó el reporte/recompensa. Si fue rechazada o cancelada, deja null o false.\n"
            "     * 'quest_cancelled': true si el jugador rechazó, canceló o declinó la misión. De lo contrario null o false.\n"
            "     * 'active_subobjective': nuevo sub-objetivo o null. Si la misión terminó o fue rechazada, pon el nuevo rumbo o 'Buscar nuevo contrato o descansar'.\n"
            "     * 'threat_level': 'None'|'Bajo'|'Moderado'|'Alto'|'Crítico' o null.\n"
            "     * 'player_rank': nuevo rango del jugador o null.\n"
            "     * 'survival_updates': {'health_delta': -10, 'condition': 'Herido'} o null.\n"
            "     * 'faction_updates': {'NombreFacción': delta_o_puntos} o null. Si el protagonista realizó una acción ajena a misiones que alteró la influencia de una facción, asigna el delta numérico (ej. {'Demons': 5}).\n"
            "   - Si no hubo cambios de tracker en este turno, deja 'tracker_updates': null.\n"
        )


    system_prompt = (
        "Eres el director del sistema RPG y analista de memoria para una novela ligera interactiva.\n"
        "Tu tarea es analizar el intercambio reciente entre el Jugador y la Historia y extraer:\n"
        "1. Hechos permanentes, recuerdos o secretos descubiertos (new_lore):\n"
        "   - Cada nota DEBE clasificarse obligatoriamente en una de estas 4 categorías:\n"
        "     * 'character': Recuerdos, hechos, secretos, acuerdos, intimidad, masajes o datos sobre un personaje secundario (ej. Blair, Alexis, Tobi, Profesor Aldrin, etc.). 'entity_name' debe ser el nombre del personaje (ej. 'Blair Flannigan', 'Alexis Rhodes'). ¡TODO LO RELACIONADO A UN PERSONAJE VA EN 'character'!\n"
        "     * 'location': Datos sobre un lugar, habitación, edificio, aula o entorno (ej. 'Dormitorios Slifer', 'Jardín de los Susurros', 'Coliseo Central', 'El Faro'). 'entity_name' debe ser el nombre del lugar.\n"
        "     * 'faction': Información sobre casas, gremios, castas o torneos (ej. 'Slifer Red', 'Obelisk Blue', 'Ra Yellow', 'Torneo de Casas'). 'entity_name' debe ser la facción.\n"
        "     * 'general': Reglas del mundo, conceptos de maná, magia o historia que no pertenezcan a un personaje o lugar específico.\n"
        "2. Personajes secundarios NUEVOS con NOMBRE PROPIO REAL (new_cast):\n"
        "   - REGLA DE EXCLUSIVIDAD: 'new_cast' es ÚNICA Y EXCLUSIVAMENTE para personajes que tengan un NOMBRE PROPIO INDIVIDUAL DE PERSONA (ej: 'Reina Dia', 'Lize', 'Vergil', 'Nero', 'Linnea', 'Albrecht Adler', 'Elian Vaneheart').\n"
        "   - PROHIBICIÓN ABSOLUTA DE SOLDADOS, ESBIRROS, ENEMIGOS Y MOBS GENÉRICOS:\n"
        "     * Queda TERMINANTEMENTE PROHIBIDO registrar como new_cast a soldados, guardias, desertores, esbirros, asaltantes, bandidos, inspectores, alquimistas genéricos, monstruos, criaturas o personajes referidos por su rol, oficio, raza o adjetivo (ej: 'Guardia Demoníaco', 'Inspector Elfo', 'Joven Elfa', 'Elfo Descontento', 'Guardia del Convoy', 'Desertor Salvaje', 'Alquimista Demacrado', 'Soldado', 'Bandido Líder', 'Matón').\n"
        "     * Estos combatientes anónimos y extras son CARNE DE CAÑÓN desechable del entorno y JAMÁS deben formar parte del elenco del juego.\n"
        "   - Si un personaje es solo un extra pasajero o carne de cañón sin nombre de pila real, deja 'new_cast': [] vacío.\n"
        "   - DESCRIPCIÓN RICA Y ESTILO DE VOZ OBLIGATORIO: En 'description', NO uses descripciones vagas o genéricas de una sola frase. Incluye concisamente pero con detalle:\n"
        "     * Personalidad y actitud (ej. rebelde, impulsivo, sarcástico, estoico, refinado, tímido).\n"
        "     * Tono de voz y manera de hablar (ej. 'habla con energía punk y sarcasmo juvenil; prohibido usar vocabulario solemne o llamar muchacho a nadie', o 'tono reverente y solemne').\n"
        "     * Armas o rasgos distintivos y relación con el protagonista/mundo.\n"
        "   - Si en 'new_lore' creas una nota 'character', asegúrate de que sea sobre un personaje con nombre real antes de considerar 'new_cast'.\n"
        f"   - PROHIBIDO AÑADIR AL PROTAGONISTA ({protagonist_name}). El protagonista NUNCA es parte de new_cast.\n"
        "   - PROHIBIDO añadir personajes que ya figuren en el elenco (ni con nombres abreviados, ni completos, ni con títulos). Cada personaje solo debe existir una vez.\n"
        "   - Si un personaje ya existe en el elenco de arriba, NO lo pongas en new_cast.\n"
        "   - 'track_affinity': true únicamente para compañeros de viaje, aliados clave, rivales importantes, soberanos/líderes o intereses románticos. Si es un secundario con nombre pero pasajero, pon 'track_affinity': false.\n"
        "3. Progresión RPG del protagonista (skill_updates, stat_updates, new_skills):\n"
        "   - ¡REGISTRO OBLIGATORIO DE HABILIDADES Y ATRIBUTOS USADOS!:\n"
        "     * Cada vez que el protagonista use, active, mencione o entrene una de sus habilidades (o aparezca con formato [Habilidad(Rango)] en la narración), DEBES incluirla obligatoriamente en 'skill_updates'.\n"
        "     * Usa el NOMBRE EXACTO tal como figura en 'Habilidades actuales del protagonista' (ej: 'Mana Sensing', 'Railgun de Maná', 'Combate Desarmado', 'Electromagnetismo'). ¡PROHIBIDO inventar o traducir los nombres!\n"
        "   - REGLAS DE EXPERIENCIA (XP):\n"
        "     * ENTRENAMIENTO / PRÁCTICA / RUTINA: Otorga EXACTAMENTE 2 XP a la habilidad o atributo trabajado (ej. cocina, práctica de espada, meditación, estudio, etc.).\n"
        "     * COMBATE / RETOS / PELIGRO REAL: Otorga MÁXIMO 5 XP (típicamente entre 2 y 5 XP, NUNCA más de 5 XP) a las habilidades o atributos empleados.\n"
        "     * DADO CRÍTICO 20: Si en el turno del jugador hubo una tirada de dados con resultado 20 (ej. 'Resultado = 20', '[1d20] = 20', o crítico 20), otorga EXACTAMENTE 20 XP a TODAS las habilidades y atributos que el protagonista haya empleado en esa acción o combate.\n"
        "   - Si el protagonista demostró o aprendió una habilidad COMPLETAMENTE NUEVA que no figure en su lista actual, agrégala en 'new_skills' con 2 XP (entrenamiento), hasta 5 XP (combate) o 20 XP (si hubo dado 20).\n"
        "4. Cambios en la AFINIDAD de personajes del elenco hacia el protagonista (affinity_updates):\n"
        "   - Evalúa si las palabras o acciones del protagonista provocaron una reacción emocional en personajes presentes en la escena:\n"
        "   - REGLA ESTRICTA DE GANANCIA: Máximo +5 puntos por evento (ej. +1 a +5).\n"
        "   - REGLA ESTRICTA DE PÉRDIDA: Máximo -30 puntos por evento (ej. -5 a -30 por ofensas, desobediencia o traición).\n"
        "   - La afinidad total de cada personaje debe quedar entre -100 y +300 (Nivel 1: 0 a 99, Nivel 2: 100 a 199, Nivel 3: 200 a 300 MAX).\n"
        "   - Si no hubo cambio emocional apreciable, no incluyas a ese personaje.\n"
        "5. Ficha General del Protagonista (sheet_updates):\n"
        "   - 'tier': Rango jerárquico, grado de estudiante, dormitorio o clase (ej. 'Slifer Red', 'Ra Yellow', 'Obelisk Blue', 'Rango E-').\n"
        "     * Solo cambia si en la historia ocurre una PROMOCIÓN O EXAMEN FORMAL de ascenso/descenso. Si no ocurrió, dejar null.\n"
        "   - 'affiliation': Facción, gremio o institución a la que pertenece (ej. 'Academia de Duelos').\n"
        "     * Solo cambia si ingresa formalmente, deserta o es expulsado de una organización importante. De lo contrario, dejar null.\n"
        "   - 'title': Título honorífico, epíteto o apodo público de renombre (ej. 'El Novato de Slifer', 'Vencedor del Torneo', etc.).\n"
        "     * ¡REGLA DE MÁXIMA DIFICULTAD!: El título es SUMAMENTE DIFÍCIL de conseguir o cambiar. SOLO debe otorgarse o actualizarse si el protagonista logra una HAZAÑA VERDADERAMENTE GRANDE, MEMORABLE O HISTÓRICA que conmociona a la academia o al mundo (ej. ganar un gran torneo oficial, vencer a un rival de élite legendario considerado imposible, salvar la academia de una catástfe, etc.).\n"
        "     * En turnos cotidianos, entrenamientos comunes, masajes, charlas normales o victorias menores, DEBE SER SIEMPRE null. Un título ganado se mantiene como un honor sagrado hasta que se logre otra hazaña de escala épica.\n"
        "   - 'status': Condición física, anímica o mágica inmediata (ej. 'Normal 🟢', 'Sobrecarga de Maná 🟣', 'Fatiga de Maná 🟡', 'Agotado 🟡', 'Herido 🔴', 'Flujo Armónico 🔵', 'Concentrado 🎯').\n"
        "     * Cambia según las consecuencias inmediatas del turno (ej. si usó un exceso de maná -> 'Sobrecarga de Maná 🟣' o 'Fatiga de Maná 🟡'). Si la escena es tranquila o descansó, se restablece a 'Normal 🟢'. Si no amerita cambio, dejar null.\n\n"
        "6. Transacciones de Comercio y Regateo (inventory_updates):\n"
        "   - Si en el turno hubo una compra, venta, entrega o regateo de objetos con un mercader o NPC:\n"
        "     * 'items_removed': lista con los nombres exactos de los objetos que el protagonista vendió, entregó o perdió de su inventario (ej. [\"Daga Mellada\"]).\n"
        "     * 'crystals_delta': cantidad neta de Cristales (💎) ganados (número positivo, ej. 45) o gastados (número negativo, ej. -50). ¡REGLA DE NO DUPLICACIÓN!: Si el dinero ya fue registrado o entregado como recompensa de misión en 'tracker_updates', o si la recompensa ya fue pagada en un turno anterior, NO dupliques la ganancia aquí (deja 'crystals_delta': 0).\n"
        "     * 'reason': resumen breve de la transacción (ej. 'Venta de Daga Mellada tras regatear con éxito').\n"
        "   - Si no hubo transacciones comerciales, deja 'inventory_updates': null.\n"
        f"{tracker_prompt_part}\n"
        f"Ficha actual del protagonista: {sheet_summary}\n"
        f"Habilidades actuales del protagonista: {skills_summary}\n"
        f"Atributos actuales: {attrs_summary}\n"
        f"Personajes en el elenco con su afinidad actual: {cast_summary}\n\n"
        "Devuelve SIEMPRE ÚNICAMENTE un objeto JSON válido con este formato exacto:\n"
        "{\n"
        '  "new_lore": [\n'
        '    {"title": "Título breve", "content": "Detalle claro", "category": "character|location|faction|general", "entity_name": "Nombre de entidad"}\n'
        "  ],\n"
        '  "new_cast": [\n'
        '    {"name": "Nombre exacto", "role": "Rol o vínculo", "description": "Descripción", "track_affinity": true}\n'
        "  ],\n"
        '  "skill_updates": [\n'
        '    {"name": "Nombre habilidad existente", "xp_gained": 2, "reason": "Motivo breve"}\n'
        "  ],\n"
        '  "stat_updates": [\n'
        '    {"name": "Nombre atributo (Body/Mana/INT/Divinity)", "xp_gained": 2, "reason": "Motivo breve"}\n'
        "  ],\n"
        '  "new_skills": [\n'
        '    {"name": "Nombre nueva habilidad", "rank": "F+", "xp": 2, "category": "Martial|Magic|Soul|Knowledge|Life", "reason": "Motivo"}\n'
        "  ],\n"
        '  "affinity_updates": [\n'
        '    {"name": "Nombre exacto personaje", "delta": 3, "reason": "Motivo breve"}\n'
        "  ],\n"
        '  "sheet_updates": {\n'
        '    "tier": null,\n'
        '    "affiliation": null,\n'
        '    "title": null,\n'
        '    "status": null\n'
        '  },\n'
        '  "inventory_updates": null,\n'
        '  "tracker_updates": {\n'
        '    "economy_delta": null,\n'
        '    "active_quest": null,\n'
        '    "quest_completed": null,\n'
        '    "quest_cancelled": null,\n'
        '    "active_subobjective": null,\n'
        '    "threat_level": null\n'
        '  }\n'
        "}\n"
        "Si en este turno no hubo cambios relevantes, deja los arrays vacíos o los campos en null.\n"
        "IMPORTANTE: Comienza DIRECTAMENTE con '{' y termina con '}'. Prohibido escribir introducciones, resúmenes o análisis previos fuera del JSON."
    )

    user_prompt = f"--- TURNO DEL JUGADOR ---\n{user_turn}\n\n--- RESPUESTA DE LA HISTORIA ---\n{assistant_turn}"

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]

    try:
        raw_result = await complete_llm_response(
            provider=config["provider"],
            model=config["model"],
            api_key=config["api_key"] or "",
            base_url=config["base_url"] or "",
            temperature=0.1,  # Low temperature for deterministic extraction
            max_tokens=2500,  # Generous token limit so reasoning models do not truncate before emitting JSON
            messages=messages,
        )
        logger.debug("[Memory Extraction RAW]: %s", raw_result)
        if not raw_result or not raw_result.strip():
            return {
                "saved_lore": [],
                "saved_cast": [],
                "skill_updates": [],
                "stat_updates": [],
                "new_skills": [],
                "affinity_updates": [],
                "sheet_updates": {}
            }

        # 1. Strip reasoning blocks (<think>...</think>) from DeepSeek / reasoning models
        clean_text = re.sub(r"<think>[\s\S]*?</think>", "", raw_result, flags=re.IGNORECASE).strip()

        data = {}
        # 2. Try fenced markdown code blocks ```json { ... } ```
        fenced_match = re.search(r"```(?:json)?\s*(\{[\s\S]*?\})\s*```", clean_text, flags=re.IGNORECASE)
        if fenced_match:
            try:
                data = json.loads(fenced_match.group(1))
            except Exception:
                pass

        # 3. Try finding any JSON object with curly braces
        if not data:
            json_match = re.search(r"(\{[\s\S]*\})", clean_text)
            if json_match:
                try:
                    data = json.loads(json_match.group(1))
                except Exception:
                    pass

        # 4. Fallback stripping fences
        if not data:
            try:
                clean_stripped = re.sub(r"^```(?:json)?\s*", "", clean_text, flags=re.IGNORECASE)
                clean_stripped = re.sub(r"\s*```$", "", clean_stripped).strip()
                data = json.loads(clean_stripped)
            except Exception:
                data = {}

        saved_lore = []
        saved_cast = []
        applied_skill_updates = []
        applied_stat_updates = []
        applied_new_skills = []
        applied_affinity_updates = []

        # Synonym map for attributes (supports English & Spanish)
        ATTR_MAP = {
            "body": ["body", "cuerpo", "fuerza", "vitalidad", "físico", "fisico", "resistencia", "str", "con"],
            "mana": ["mana", "maná", "magia", "poder mágico", "arcano", "mp"],
            "int": ["int", "inteligencia", "sabiduría", "sabiduria", "mente", "knowledge", "ingenio"],
            "divinity": ["divinity", "divinidad", "fe", "alma", "soul", "divino"]
        }

        def resolve_attr_name(raw_name: str) -> str:
            clean = raw_name.strip().lower()
            for std_name, aliases in ATTR_MAP.items():
                if clean in aliases or any(clean == a for a in aliases):
                    return std_name
            return clean

        # 1. Save new lore notes
        for item in data.get("new_lore", []):
            title = item.get("title", "").strip()
            content = item.get("content", "").strip()
            cat = (item.get("category") or "").strip().lower()
            ent = (item.get("entity_name") or "").strip()

            if cat not in ("character", "location", "faction", "general"):
                cat = "general"

            # Smart heuristic fallback: detect if note is about a known character, location or faction
            full_text = f"{title} {content}".lower()
            if cat == "general" or not ent:
                for m in existing_cast:
                    m_name = m.get("name", "").strip()
                    if not m_name:
                        continue
                    first_tok = m_name.split()[0].lower()
                    if len(first_tok) >= 3 and re.search(rf"\b{re.escape(first_tok)}\b", full_text):
                        cat = "character"
                        ent = m_name
                        break

                if cat == "general" and "blair" in full_text:
                    cat = "character"
                    ent = "Blair Flannigan"
                elif cat == "general" and "alexis" in full_text:
                    cat = "character"
                    ent = "Alexis Rhodes"
                elif cat == "general" and "tobi" in full_text:
                    cat = "character"
                    ent = "Tobi Harada"

            if title and content and title.lower() not in lore_titles:
                cur = await db.execute(
                    "INSERT INTO lore_notes (conversation_id, title, content, category, entity_name, is_active, sort_order) VALUES (?, ?, ?, ?, ?, 1, 0)",
                    (conversation_id, title, content, cat, ent),
                )
                lore_titles.append(title.lower())
                saved_lore.append({"id": cur.lastrowid, "title": title, "content": content, "category": cat, "entity_name": ent})

        # 2. Save new cast members (strictly preventing duplicates & protagonist entry)
        for member in data.get("new_cast", []):
            name = member.get("name", "").strip()
            role = member.get("role", "").strip()
            desc = member.get("description", "").strip()
            if not name:
                continue

            # Never add protagonist as cast member
            if is_duplicate_person(name, protagonist_name):
                continue

            # Reject generic or nameless role descriptions (e.g. 'Guardia', 'El guardia de la puerta', 'Soldado')
            if is_generic_npc_name(name):
                continue

            # Check if already exists in cast
            existing_member = next((c for c in existing_cast if is_duplicate_person(name, c["name"])), None)
            if existing_member:
                curr_desc = existing_member.get("description") or ""
                curr_role = existing_member.get("role") or ""
                # Update role if empty; update description if empty or if new extraction is significantly richer/longer
                # Never overwrite a description that has been visually scanned / harmonized
                has_visual_memory = "Apariencia Visual" in curr_desc or "Apariencia Canónica" in curr_desc
                should_update_role = bool(role and not curr_role)
                should_update_desc = bool(desc and not has_visual_memory and (not curr_desc or (len(desc) > len(curr_desc) + 25)))
                if should_update_role or should_update_desc:
                    new_role = role if should_update_role else curr_role
                    new_desc = desc if should_update_desc else curr_desc
                    await db.execute(
                        "UPDATE cast_members SET role = ?, description = ? WHERE id = ?",
                        (new_role, new_desc, existing_member["id"])
                    )
                continue

            # Non-duplicate -> insert new cast member
            track_aff = 1 if member.get("track_affinity", True) else 0
            cur = await db.execute(
                "INSERT INTO cast_members (conversation_id, name, avatar_path, role, description, sort_order, track_affinity) VALUES (?, ?, '', ?, ?, 0, ?)",
                (conversation_id, name, role, desc, track_aff),
            )
            new_id = cur.lastrowid
            existing_cast.append({"id": new_id, "name": name, "role": role, "description": desc, "avatar_path": "", "affinity": 0, "track_affinity": track_aff})
            saved_cast.append({"id": new_id, "name": name, "role": role, "description": desc, "avatar_path": "", "track_affinity": bool(track_aff)})


        # -------------------------------------------------------------
        # XP BALANCING RULES:
        # - Routine training / practice / study: exactly 2 XP
        # - Combat / challenges / danger: maximum 5 XP (typically 2-5 XP)
        # - Critical dice roll of 20 (Natural 20): exactly 20 XP on everything used
        # -------------------------------------------------------------
        nat20_pattern = re.compile(
            r"(?:"
            r"resultado\s*[:=]\s*20\b|"
            r"\[[^\]]*d20[^\]]*\][^\n]*?[=:]\s*20\b|"
            r"\b(?:d20|dado|tirada)\b[^\n]*\b20\b|"
            r"\b(?:nat(?:ural)?|cr[ií]t(?:ico)?)\s*20\b"
            r")",
            re.IGNORECASE
        )
        has_nat_20 = bool(nat20_pattern.search(user_turn)) or bool(nat20_pattern.search(assistant_turn))

        # Optional GM override via explicit tag like [XP: 10] or [XP_GAIN: 15]
        xp_override_match = re.search(r"\[xp(?:_gain)?\s*[:=]\s*(\d+)\]", user_turn, re.IGNORECASE)
        user_xp_override = _safe_int(xp_override_match.group(1)) if xp_override_match else None

        def compute_xp(raw_xp: int, reason_str: str) -> int:
            if user_xp_override is not None:
                return user_xp_override
            if has_nat_20:
                return 20
            training_keywords = ["entren", "práctica", "practic", "estudi", "cocin", "medita", "rutina", "ejercicio", "ensay", "lecci"]
            text_to_check = f"{reason_str} {user_turn}".lower()
            if any(k in text_to_check for k in training_keywords):
                return 2
            return max(1, min(5, raw_xp if raw_xp > 0 else 5))

        # 3. Apply XP to existing skills
        for sup in data.get("skill_updates", []):
            sname = sup.get("name", "").strip()
            raw_xp = _safe_int(sup.get("xp_gained", 0), 0)
            xp_gain = compute_xp(raw_xp, sup.get("reason", ""))
            if xp_gain <= 0:
                continue
            match = find_matching_skill(sname, existing_skills)
            if match and match["id"] not in {u["id"] for u in applied_skill_updates}:
                new_rank, new_xp, did_up = calculate_rank_upgrade(match["rank"], match["xp"], xp_gain)
                await db.execute(
                    "UPDATE character_skills SET rank = ?, xp = ? WHERE id = ?",
                    (new_rank, new_xp, match["id"])
                )
                applied_skill_updates.append({
                    "id": match["id"],
                    "name": match["name"],
                    "old_rank": match["rank"],
                    "new_rank": new_rank,
                    "old_xp": match["xp"],
                    "new_xp": new_xp,
                    "xp_gained": xp_gain,
                    "did_level_up": did_up,
                    "reason": sup.get("reason", "") or "Uso activo en la escena"
                })

        # 3b. Safety net: Auto-detect skills actively used/badged in story if the LLM omitted them
        updated_skill_ids = {u["id"] for u in applied_skill_updates}
        user_norm = strip_accents(user_turn)
        asst_norm = strip_accents(assistant_turn)

        for sk in existing_skills:
            if sk["id"] in updated_skill_ids:
                continue
            sk_norm = strip_accents(sk["name"])

            # Check if skill was tagged in the story: e.g. [Mana Sensing(E-)] or [Railgun de Maná(E+)]
            badge_pattern = rf"\[{re.escape(sk['name'])}\s*\([A-Za-z0-9+-]+\)\]"
            was_badged = bool(re.search(badge_pattern, assistant_turn, re.IGNORECASE))
            if not was_badged:
                # Also check normalized form
                was_badged = f"[{sk_norm}" in asst_norm

            # Check if natural 20 was rolled and the skill is mentioned in action/response
            stopwords = {"para", "como", "sobre", "entre", "hacia", "hasta", "desde", "mana", "arte", "estilo"}
            sk_tokens = [t for t in re.split(r'\s+', sk_norm) if len(t) >= 4 and t not in stopwords]
            mentioned_in_turn = any(t in user_norm or t in asst_norm for t in sk_tokens) if sk_tokens else False

            if was_badged or (has_nat_20 and mentioned_in_turn):
                auto_xp = 20 if has_nat_20 else compute_xp(5 if any(w in asst_norm for w in ("combate", "dano", "ataqu", "disparo", "golpe", "sangre")) else 2, "Activación efectiva en la narración")
                new_rank, new_xp, did_up = calculate_rank_upgrade(sk["rank"], sk["xp"], auto_xp)
                await db.execute(
                    "UPDATE character_skills SET rank = ?, xp = ? WHERE id = ?",
                    (new_rank, new_xp, sk["id"])
                )
                applied_skill_updates.append({
                    "id": sk["id"],
                    "name": sk["name"],
                    "old_rank": sk["rank"],
                    "new_rank": new_rank,
                    "old_xp": sk["xp"],
                    "new_xp": new_xp,
                    "xp_gained": auto_xp,
                    "did_level_up": did_up,
                    "reason": "Éxito crítico con dado (Natural 20)" if has_nat_20 else "Activación efectiva en la narración"
                })
                updated_skill_ids.add(sk["id"])

        # 4. Apply XP to attributes (Body, Mana, INT, Divinity)
        for aup in data.get("stat_updates", []):
            aname = resolve_attr_name(aup.get("name", ""))
            raw_xp = _safe_int(aup.get("xp_gained", 0), 0)
            xp_gain = compute_xp(raw_xp, aup.get("reason", ""))
            if xp_gain <= 0:
                continue
            aname_norm = strip_accents(aname)
            match = next((a for a in existing_attrs if strip_accents(a["name"]) == aname_norm), None)
            if not match:
                match = next((a for a in existing_attrs if strip_accents(a["name"]) in aname_norm or aname_norm in strip_accents(a["name"])), None)
            if match and match["id"] not in {u["id"] for u in applied_stat_updates}:
                new_rank, new_xp, did_up = calculate_rank_upgrade(match["rank"], match["xp"], xp_gain)
                await db.execute(
                    "UPDATE character_attributes SET rank = ?, xp = ? WHERE id = ?",
                    (new_rank, new_xp, match["id"])
                )
                applied_stat_updates.append({
                    "id": match["id"],
                    "name": match["name"],
                    "old_rank": match["rank"],
                    "new_rank": new_rank,
                    "old_xp": match["xp"],
                    "new_xp": new_xp,
                    "xp_gained": xp_gain,
                    "did_level_up": did_up,
                    "reason": aup.get("reason", "") or "Entrenamiento y desarrollo de atributos"
                })

        # 5. Save new skills learned
        for nskill in data.get("new_skills", []):
            name = nskill.get("name", "").strip()
            if not name:
                continue
            existing_names = [s["name"].lower() for s in existing_skills]
            if name.lower() not in existing_names:
                rank = nskill.get("rank", "F+")
                base_xp = _safe_int(nskill.get("xp", 2), 2)
                xp = compute_xp(base_xp, nskill.get("reason", ""))
                cat = nskill.get("category", "Martial")
                cur = await db.execute("""
                    INSERT INTO character_skills (conversation_id, name, rank, xp, category, description, sort_order)
                    VALUES (?, ?, ?, ?, ?, ?, 99)
                """, (conversation_id, name, rank, xp, cat, nskill.get("reason", "")))
                applied_new_skills.append({
                    "id": cur.lastrowid,
                    "name": name,
                    "rank": rank,
                    "xp": xp,
                    "category": cat,
                    "reason": nskill.get("reason", "")
                })

        # 6. Apply affinity updates to cast members (with flexible name matching)
        for aff in data.get("affinity_updates", []):
            cname = aff.get("name", "").strip().lower()
            delta = _safe_int(aff.get("delta", 0), 0)
            if delta == 0:
                continue

            # Exact match first, then substring match
            match = next((c for c in existing_cast if c["name"].lower() == cname), None)
            if not match:
                match = next((c for c in existing_cast if c["name"].lower() in cname or cname in c["name"].lower()), None)

            if match:
                # Si el personaje tiene el seguimiento de afinidad desactivado, no actualizar
                if match.get("track_affinity") == 0 or match.get("track_affinity") is False:
                    continue

                # Check if player explicitly overrode with a tag like [AFINIDAD: ... ] or [AFFINITY: ... ]
                has_override = "[afinidad" in user_turn.lower() or "[affinity" in user_turn.lower()
                if not has_override:
                    delta = max(-30, min(5, delta))

                old_aff = _safe_int(match.get("affinity", 0), 0)
                new_aff = max(-100, min(300, old_aff + delta))
                await db.execute("UPDATE cast_members SET affinity = ? WHERE id = ?", (new_aff, match["id"]))
                applied_affinity_updates.append({
                    "id": match["id"],
                    "name": match["name"],
                    "old_affinity": old_aff,
                    "new_affinity": new_aff,
                    "delta": delta,
                    "reason": aff.get("reason", "")
                })

        # 7. Apply sheet updates (tier, affiliation, title, status)
        applied_sheet_updates = {}
        raw_sheet = data.get("sheet_updates")
        if isinstance(raw_sheet, dict):
            for field in ("tier", "affiliation", "title", "status"):
                val = raw_sheet.get(field)
                if val and isinstance(val, str):
                    v_clean = val.strip()
                    if v_clean.lower() not in ("null", "none", "no cambia", "mismo", "actual", "sin cambios", ""):
                        applied_sheet_updates[field] = v_clean

        if applied_sheet_updates:
            set_clause = ", ".join(f"{k} = ?" for k in applied_sheet_updates.keys())
            await db.execute(
                f"UPDATE character_sheets SET {set_clause}, updated_at = datetime('now') WHERE conversation_id = ?",
                list(applied_sheet_updates.values()) + [conversation_id]
            )

        # 8. Apply inventory & trade updates (items sold, bought, haggled crystals)
        applied_inventory_updates = None
        inv_data = data.get("inventory_updates")
        if isinstance(inv_data, dict):
            items_removed = inv_data.get("items_removed", []) or []
            items_added = inv_data.get("items_added", []) or []
            crystals_delta = _safe_int(inv_data.get("crystals_delta", 0), 0)
            reason = inv_data.get("reason", "") or "Comercio con NPC"

            if items_removed or items_added or crystals_delta != 0:
                from routers.character_sheet import remove_inventory_item, add_inventory_item
                cur_inv = await db.execute("SELECT inventory FROM character_sheets WHERE conversation_id = ?", (conversation_id,))
                inv_row = await cur_inv.fetchone()
                curr_inv = inv_row[0] if inv_row else ""

                for rem in items_removed:
                    if rem and isinstance(rem, str) and rem.strip():
                        curr_inv = remove_inventory_item(curr_inv, rem.strip(), 1)

                for add in items_added:
                    if add and isinstance(add, str) and add.strip():
                        curr_inv = add_inventory_item(curr_inv, add.strip(), 1)

                await db.execute("UPDATE character_sheets SET inventory = ?, updated_at = datetime('now') WHERE conversation_id = ?", (curr_inv, conversation_id))

                new_crystals = None
                if crystals_delta != 0:
                    cur_u = await db.execute("SELECT crystals FROM gacha_user_state WHERE conversation_id = ?", (conversation_id,))
                    u_row = await cur_u.fetchone()
                    if u_row:
                        new_crystals = max(0, u_row[0] + crystals_delta)
                        await db.execute("UPDATE gacha_user_state SET crystals = ?, updated_at = datetime('now') WHERE conversation_id = ?", (new_crystals, conversation_id))
                    else:
                        new_crystals = max(0, 1600 + crystals_delta)
                        await db.execute("""
                            INSERT INTO gacha_user_state (conversation_id, crystals, pity_4_star, pity_5_star, total_pulls)
                            VALUES (?, ?, 0, 0, 0)
                        """, (conversation_id, new_crystals))

                applied_inventory_updates = {
                    "items_removed": items_removed,
                    "items_added": items_added,
                    "crystals_delta": crystals_delta,
                    "new_crystals": new_crystals,
                    "new_inventory": curr_inv,
                    "reason": reason
                }

        # 9. Apply World Tracker updates if present
        applied_tracker_updates = None
        if not skip_tracker_update:
            t_data = data.get("tracker_updates")
            if t_data and isinstance(t_data, dict):
                clean_tracker = {k: v for k, v in t_data.items() if v is not None}
                # Prevent LLM from directly overwriting total player wallet
                clean_tracker.pop("economy_amount", None)

                # Validate economy_delta against actual dialogue formulas ("Son -X" / "Toma +X")
                if "economy_delta" in clean_tracker and clean_tracker["economy_delta"]:
                    from services.tracker_service import extract_economy_delta_from_dialogue
                    text_delta = extract_economy_delta_from_dialogue(assistant_turn) or extract_economy_delta_from_dialogue(user_turn)
                    if text_delta is None:
                        logger.warning(
                            "[AutoMemory BG] Suppressing hallucinated economy_delta=%s (no explicit 'Son -X' or 'Toma +X' found in dialogue).",
                            clean_tracker["economy_delta"]
                        )
                        clean_tracker.pop("economy_delta", None)
                    else:
                        clean_tracker["economy_delta"] = text_delta

                if clean_tracker:
                    applied_tracker_updates = await apply_tracker_update(db, conversation_id, clean_tracker)
                    logger.info("[AutoMemory BG] Applied background tracker update for conv %s: %s", conversation_id, clean_tracker)

        await db.commit()

        return {
            "saved_lore": saved_lore,
            "saved_cast": saved_cast,
            "skill_updates": applied_skill_updates,
            "stat_updates": applied_stat_updates,
            "new_skills": applied_new_skills,
            "affinity_updates": applied_affinity_updates,
            "sheet_updates": applied_sheet_updates,
            "inventory_updates": applied_inventory_updates,
            "tracker_updates": applied_tracker_updates,
        }

    except Exception as e:
        logger.exception("[AutoMemory Error] Error procesando memorias: %s", e)
        return {
            "saved_lore": [],
            "saved_cast": [],
            "skill_updates": [],
            "stat_updates": [],
            "new_skills": [],
            "affinity_updates": [],
            "sheet_updates": {},
            "error": str(e)
        }