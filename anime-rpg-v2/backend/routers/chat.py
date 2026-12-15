"""
Chat router — SSE streaming chat, message regeneration, dialogue polish, and suggestions.
"""
import json
import asyncio
import re
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
import aiosqlite

from database import get_db, DATABASE_PATH
from models import (
    ChatRequest,
    PolishRequest, PolishResponse,
    SuggestionsRequest, SuggestionsResponse, SuggestionItem
)
from services.llm_service import (
    build_system_prompt, build_messages,
    stream_llm_response, complete_llm_response, clean_llm_output,
    build_intimate_system_prompt, build_intimate_messages
)
from security import rate_limit
from services.memory_service import (
    get_active_lore_notes, get_conversation_history,
    save_message, get_cast_members,
    auto_extract_and_save_memories, get_last_scene_header
)
from services.world_entries import (
    load_world_entries, select_entries, detect_present_cast
)

logger = logging.getLogger(__name__)
router = APIRouter(tags=["chat"])


@router.post("/api/chat/stream", dependencies=[Depends(rate_limit)])
async def chat_stream(
    payload: ChatRequest,
    db: aiosqlite.Connection = Depends(get_db),
):
    """
    Main SSE streaming endpoint.
    Saves user message, streams LLM response, saves assistant message.
    """
    # ── 1. Fetch partida, config, sheet ──
    cur_conv = await db.execute("SELECT * FROM conversations WHERE id = ?", (payload.conversation_id,))
    conversation = await cur_conv.fetchone()
    if not conversation:
        raise HTTPException(status_code=404, detail="Partida no encontrada")
    world_id = conversation["world_id"] if "world_id" in conversation.keys() else None

    cur2 = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    config = await cur2.fetchone()
    if not config:
        raise HTTPException(status_code=500, detail="LLM config no configurado")

    # Fetch world only if needed
    world_dict = None
    if world_id:
        cur_w = await db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,))
        world_row = await cur_w.fetchone()
        if world_row:
            world_dict = dict(world_row)

    # Collect sheet data
    cur_sheet = await db.execute("SELECT * FROM character_sheets WHERE conversation_id = ?", (payload.conversation_id,))
    s_row = await cur_sheet.fetchone()
    sheet_data = None
    if s_row:
        cur_sk = await db.execute("SELECT name, rank, xp, category FROM character_skills WHERE conversation_id = ?", (payload.conversation_id,))
        sk_rows = await cur_sk.fetchall()
        cur_at = await db.execute("SELECT name, rank, xp FROM character_attributes WHERE conversation_id = ?", (payload.conversation_id,))
        at_rows = await cur_at.fetchall()
        sheet_data = {
            "sheet": dict(s_row),
            "skills": [dict(r) for r in sk_rows],
            "attributes": [dict(r) for r in at_rows],
        }

    # Collect equipment data
    cur_eq = await db.execute(
        "SELECT slot, item_name, item_rank, item_rarity, item_element FROM character_equipment WHERE conversation_id = ?",
        (payload.conversation_id,)
    )
    eq_rows = await cur_eq.fetchall()
    equipment_data = {r["slot"]: dict(r) for r in eq_rows} if eq_rows else None

    # ── 1b. Parallel fetch: lore + cast + last scene header + conversation history ──
    ctx_limit = config["context_messages"] or 80
    lore_rows, cast_rows, last_scene_header, history = await asyncio.gather(
        get_active_lore_notes(db, payload.conversation_id),
        get_cast_members(db, payload.conversation_id),
        get_last_scene_header(db, payload.conversation_id),
        get_conversation_history(db, payload.conversation_id, limit=max(ctx_limit + 15, 100)),
    )

    # ── 1c. Fetch World Tracker state and configuration ──
    from services.tracker_service import (
        get_or_create_tracker,
        parse_tracker_update_block,
        apply_tracker_update,
        extract_quest_from_markdown,
        extract_economy_delta_from_dialogue,
        extract_quest_completion_from_dialogue,
        extract_quest_failure_from_dialogue,
        extract_quest_cancellation_from_dialogue,
        is_quest_rejection,
    )
    tracker_state, tracker_config = await get_or_create_tracker(db, payload.conversation_id)

    # 2. Build query context from current message and recent history for relevance scoring
    recent_dialogue = " ".join(m.get("content", "")[:150] for m in history[-4:])
    query_context = f"{payload.message} {recent_dialogue}".strip()

    # 3. Resolve protagonist identity
    ai_character_name = conversation["protagonist_name"] or ""
    req_protagonist = getattr(payload, "protagonist_name", None)
    if req_protagonist and req_protagonist.strip():
        protagonist_name = req_protagonist.strip()
    elif ai_character_name.strip():
        protagonist_name = ai_character_name.strip()
    else:
        protagonist_name = "Aventurero"

    # 3.1 Entradas del mundo que aplican a este turno y quién está en escena
    world_entries = await load_world_entries(db, world_dict.get("id") if world_dict else None)
    selected_entries = select_entries(world_entries, query_context)
    present_cast = detect_present_cast(history, cast_rows, ai_character_name)

    active_provider = config["provider"]
    active_model = config["model"]
    active_api_key = config["api_key"] or ""
    active_base_url = config["base_url"] or ""
    active_temp = config["temperature"]
    active_max_tokens = config["max_tokens"]

    if getattr(payload, "is_intimate", False):
        # ── INTIMATE MODE (Dual Model Architecture) ──
        # Fetch dedicated uncensored model preset (Colab / Íntimo)
        cur_int = await db.execute("""
            SELECT provider, model, api_key, base_url, temperature, max_tokens 
            FROM llm_presets 
            WHERE name LIKE '%Íntimo%' OR name LIKE '%Intimo%' OR name LIKE '%Colab%'
            ORDER BY id DESC LIMIT 1
        """)
        int_preset = await cur_int.fetchone()
        if int_preset:
            active_provider = int_preset["provider"]
            active_model = int_preset["model"]
            active_api_key = int_preset["api_key"] or ""
            active_base_url = int_preset["base_url"] or ""
            active_temp = int_preset["temperature"] or 0.8
            active_max_tokens = int_preset["max_tokens"] or 3000

        # Resolve current companion and affinity
        companion = None
        recent_text = (payload.message + " " + " ".join(m.get("content", "")[:100] for m in history[-3:])).lower()
        if cast_rows:
            for member in cast_rows:
                m_name = (member.get("name") or "").strip().lower()
                if m_name and m_name in recent_text:
                    companion = member
                    break
            if not companion:
                companion = cast_rows[0]

        comp_name = companion.get("name", "Acompañante") if companion else (conversation["protagonist_name"] or "Acompañante")
        comp_aff = companion.get("affinity", 0) if companion else 0
        comp_role = companion.get("role", "") if companion else ""
        comp_desc = companion.get("description", "") if companion else ""

        intimate_system_prompt = build_intimate_system_prompt(
            protagonist_name=protagonist_name,
            companion_name=comp_name,
            companion_role=comp_role,
            companion_desc=comp_desc,
            affinity_score=comp_aff,
            last_scene_header=last_scene_header,
        )
        messages = build_intimate_messages(intimate_system_prompt, history, payload.message)

    else:
        # 4. Standard Game Master prompt with full world, tracker, lore and character sheet
        system_prompt = build_system_prompt(
            conversation["system_prompt"] or "",
            lore_rows,
            cast_rows,
            world=world_dict,
            character_sheet=sheet_data,
            equipment=equipment_data,
            protagonist_name=protagonist_name,
            character_description=conversation["protagonist_description"] or "",
            ai_character_name=ai_character_name,
            last_scene_header=last_scene_header,
            query_context=query_context,
            user_message=payload.message,
            tracker_state=tracker_state,
            tracker_config=tracker_config,
            world_entries=selected_entries,
            present_cast=present_cast,
            compact=(active_provider == "omniroute" or "lite" in (active_model or "").lower()),
        )

        # 5. Build messages array with explicit protagonist user turns
        messages = build_messages(
            system_prompt,
            [{"role": m["role"], "content": m["content"]} for m in history],
            payload.message,
            context_limit=ctx_limit,
            protagonist_name=protagonist_name,
        )

    # 6. Multimodal Vision Injection (On-Demand / Cast Member focus)
    visual_member_data = None
    if getattr(payload, "visual_cast_id", None):
        cur_vis = await db.execute("SELECT id, name, avatar_path, description, role FROM cast_members WHERE id = ?", (payload.visual_cast_id,))
        vis_row = await cur_vis.fetchone()
        if vis_row and vis_row["avatar_path"]:
            try:
                from services.vision_service import prepare_vision_image
                vis_mime, vis_b64 = prepare_vision_image(vis_row["avatar_path"])
                visual_member_data = dict(vis_row)

                vis_prompt = (
                    f"{payload.message}\n\n"
                    f"[VISIÓN MULTIMODAL ACTIVA - ATENCIÓN GAME MASTER]:\n"
                    f"Se te proporciona la imagen visual oficial y canónica de {vis_row['name']}.\n"
                    f"DIRECTIVAS ESTRICTAS DE VISIÓN:\n"
                    f"1. Observa con atención la imagen adjunta: en tu narración y descripciones, DEBES reflejar con máxima fidelidad su apariencia física real "
                    f"(género exacto, facciones del rostro, peinado, atuendo/ropa, colores, escotes o cortes, accesorios, armas/arneses y porte).\n"
                    f"2. Queda TERMINANTEMENTE PROHIBIDO contradecir lo que se observa en la imagen (por ejemplo, prohibido cambiarle el género, ropa o edad si la imagen muestra lo contrario).\n"
                    f"3. Si el protagonista pide describirla, hablar con ella o interactúa con ella, intégrala de forma viva, orgánica y visualmente impactante en la escena."
                )

                if messages and messages[-1]["role"] == "user":
                    messages[-1]["content"] = [
                        {"type": "text", "text": vis_prompt},
                        {"type": "image_url", "image_url": {"url": f"data:{vis_mime};base64,{vis_b64}"}}
                    ]
            except Exception as e:
                logger.warning("[Vision Chat] Could not load or encode image for cast_id %s: %s", payload.visual_cast_id, e)

    # 7. Save user message
    user_msg_id = await save_message(db, payload.conversation_id, "user", payload.message)

    # 8. Stream LLM response
    async def generate():
        full_response = []
        last_finish_reason = None
        try:
            # Send immediate ping to establish SSE stream without waiting for first LLM token
            yield ": connected\n\n"

            async for item in stream_llm_response(
                provider=active_provider,
                model=active_model,
                api_key=active_api_key,
                base_url=active_base_url,
                temperature=active_temp,
                max_tokens=active_max_tokens,
                messages=messages,
            ):
                if isinstance(item, dict):
                    if item.get("type") == "content" and item.get("text"):
                        full_response.append(item["text"])
                        yield f"data: {json.dumps({'chunk': item['text']})}\n\n"
                    elif item.get("type") == "finish":
                        last_finish_reason = item.get("reason")
                    elif item.get("type") in ("reasoning", "ping"):
                        # Keep-alive comment to ensure reverse proxy / tunnel never drops
                        yield ": ping\n\n"
                elif isinstance(item, str):
                    full_response.append(item)
                    yield f"data: {json.dumps({'chunk': item})}\n\n"

            # Save complete response only if not empty
            complete = "".join(full_response).strip()
            if not complete:
                if last_finish_reason and any(kw in str(last_finish_reason).lower() for kw in ("filter", "prohibit", "safety")):
                    raise ValueError(
                        f"El modelo ({config.get('model', 'LLM')}) bloqueó la respuesta por sus filtros de seguridad "
                        f"(motivo: {last_finish_reason}). Intenta reformular tu último mensaje o cambiar a otro modelo."
                    )
                raise ValueError("El modelo LLM no devolvió texto (respuesta vacía o conexión interrumpida).")

            # 1. Parse and apply real-time [TRACKER_UPDATE] block if emitted by the LLM
            tracker_update, complete = parse_tracker_update_block(complete)
            tracker_update = tracker_update or {}

            user_rejected_quest = is_quest_rejection(payload.message, complete)
            if user_rejected_quest:
                tracker_update.update({
                    "active_quest": "Ninguna",
                    "active_quest_data": {},
                    "quest_cancelled": True,
                    "quest_completed": False,
                })
                logger.info("[Tracker Realtime] Auto-detected quest rejection from player or dialogue")
            else:
                parsed_quest = extract_quest_from_markdown(complete)
                if parsed_quest and "active_quest_data" not in tracker_update and "quest" not in tracker_update:
                    tracker_update["active_quest_data"] = parsed_quest
                    tracker_update["active_quest"] = parsed_quest["title"]

                # Fallback quest completion/failure extraction if dialogue declared completion/failure without [TRACKER_UPDATE]
                if "quest_completed" not in tracker_update and "quest_failed" not in tracker_update:
                    has_active_quest = bool(tracker_state and tracker_state.get("active_quest") and tracker_state.get("active_quest") != "Ninguna")
                    if has_active_quest:
                        if extract_quest_completion_from_dialogue(complete):
                            tracker_update["quest_completed"] = True
                            logger.info("[Tracker Realtime] Auto-extracted quest_completed from dialogue")
                        elif extract_quest_failure_from_dialogue(complete):
                            tracker_update["quest_failed"] = True
                            logger.info("[Tracker Realtime] Auto-extracted quest_failed from dialogue")

            # Fallback economy extraction if dialogue charged/paid ("Son -X" / "Toma +X") without [TRACKER_UPDATE]
            has_economy = bool(tracker_config.get("economy", {}).get("enabled")) if tracker_config else False
            if has_economy and "economy_delta" not in tracker_update and not tracker_update.get("quest_completed"):
                econ_delta = extract_economy_delta_from_dialogue(complete)
                if econ_delta is not None:
                    tracker_update["economy_delta"] = econ_delta
                    logger.info("[Tracker Realtime] Auto-extracted economy_delta from dialogue: %d", econ_delta)

            # Clean output: truncate foreign hallucinations, delimiters, ensure scene header, auto-badge skills, and auto-tag NPC dialogue
            skills_list = sheet_data.get("skills", []) if sheet_data else []
            complete = clean_llm_output(complete, protagonist_name, last_scene_header=last_scene_header, skills=skills_list, cast_members=cast_rows)

            # Persist tracker update and assistant message in a single database transaction
            async with aiosqlite.connect(DATABASE_PATH, timeout=30.0) as save_db:
                save_db.row_factory = aiosqlite.Row
                await save_db.execute("PRAGMA busy_timeout = 30000;")
                if tracker_update:
                    tracker_update.pop("economy_amount", None)
                    try:
                        await apply_tracker_update(save_db, payload.conversation_id, tracker_update)
                        logger.info("[Tracker Realtime] Applied tracker update for conv %s: %s", payload.conversation_id, tracker_update)
                    except Exception as t_err:
                        logger.error("[Tracker Realtime Error] Error applying LLM tracker update: %s", t_err)
                assistant_msg_id = await save_message(save_db, payload.conversation_id, "assistant", complete)

            # ── Send 'done' immediately so the frontend unblocks ──────────────
            # Memory extraction runs in background — we'll push RPG updates separately
            done_payload = {
                'done': True,
                'full': complete,
                'user_message_id': user_msg_id,
                'assistant_message_id': assistant_msg_id,
                'new_lore': [],
                'new_cast': [],
                'skill_updates': [],
                'stat_updates': [],
                'new_skills': [],
                'affinity_updates': [],
                'tracker_updated': bool(tracker_update),
            }
            yield f"data: {json.dumps(done_payload)}\n\n"

            # ── Background memory extraction (non-blocking) ───────────────────
            # Queue using asyncio.Queue so we can push the update through the
            # still-open SSE connection.
            rpg_queue: asyncio.Queue = asyncio.Queue()

            async def _extract():
                try:
                    result = await auto_extract_and_save_memories(
                        conversation_id=payload.conversation_id,
                        user_turn=payload.message,
                        assistant_turn=complete,
                        config=dict(config),
                        skip_tracker_update=bool(tracker_update),
                    )
                    await rpg_queue.put(result)
                except Exception as ex:
                    logger.exception("[Memory BG Error] Error en extracción autónoma de memoria: %s", ex)
                    await rpg_queue.put(None)

            # Shield extraction so DB writes complete even if client disconnects
            asyncio.create_task(_extract())

            if visual_member_data:
                async def _save_visual_memory():
                    try:
                        async with aiosqlite.connect(DATABASE_PATH, timeout=30.0) as bg_db:
                            bg_db.row_factory = aiosqlite.Row
                            from services.vision_service import analyze_and_harmonize_character_visuals
                            harmonized = await analyze_and_harmonize_character_visuals(
                                db=bg_db,
                                name=visual_member_data["name"],
                                image_path=visual_member_data["avatar_path"],
                                current_description=visual_member_data.get("description", "") or "",
                                role=visual_member_data.get("role", "") or "",
                                config=dict(config)
                            )
                            await bg_db.execute(
                                "UPDATE cast_members SET description = ? WHERE id = ?",
                                (harmonized, visual_member_data["id"])
                            )
                            cur_c = await bg_db.execute("SELECT world_id FROM conversations WHERE id = ?", (payload.conversation_id,))
                            c_info = await cur_c.fetchone()
                            if c_info:
                                p_id, w_id = payload.conversation_id, c_info["world_id"]
                                note_t = f"Apariencia: {visual_member_data['name']}"
                                cur_n = await bg_db.execute(
                                    "SELECT id FROM lore_notes WHERE conversation_id = ? AND entity_name = ? AND category = 'personaje'",
                                    (p_id, visual_member_data["name"])
                                )
                                existing_n = await cur_n.fetchone()
                                if existing_n:
                                    await bg_db.execute(
                                        "UPDATE lore_notes SET content = ?, is_active = 1 WHERE id = ?",
                                        (harmonized, existing_n["id"])
                                    )
                                else:
                                    await bg_db.execute(
                                        "INSERT INTO lore_notes (conversation_id, world_id, title, content, category, entity_name, is_active, sort_order) VALUES (?, ?, ?, ?, 'personaje', ?, 1, 10)",
                                        (p_id, w_id, note_t, harmonized, visual_member_data["name"])
                                    )
                            await bg_db.commit()
                            logger.info("[Vision Memory] Successfully memorized visual appearance for %s (id: %s)", visual_member_data['name'], visual_member_data['id'])
                    except Exception as ve:
                        logger.warning("[Vision Memory BG Error] Could not save visual memory: %s", ve)

                asyncio.create_task(_save_visual_memory())

            # Wait for extraction (up to 90s) while sending keepalive pings every 2s
            # This keeps the SSE connection alive across browser timeouts and proxies during slow extractions
            memory_results = None
            start_wait = asyncio.get_event_loop().time()
            max_wait_seconds = 90.0
            while (asyncio.get_event_loop().time() - start_wait) < max_wait_seconds:
                try:
                    memory_results = await asyncio.wait_for(rpg_queue.get(), timeout=2.0)
                    break
                except asyncio.TimeoutError:
                    yield ": ping\n\n"

            if memory_results:
                rpg_payload = {
                    'rpg_update': True,
                    'new_lore': memory_results.get('saved_lore', []),
                    'new_cast': memory_results.get('saved_cast', []),
                    'skill_updates': memory_results.get('skill_updates', []),
                    'stat_updates': memory_results.get('stat_updates', []),
                    'new_skills': memory_results.get('new_skills', []),
                    'affinity_updates': memory_results.get('affinity_updates', []),
                    'sheet_updates': memory_results.get('sheet_updates', {}),
                    'inventory_updates': memory_results.get('inventory_updates', None),
                    'tracker_updated': bool(memory_results.get('tracker_updates')),
                }
                yield f"data: {json.dumps(rpg_payload)}\n\n"

        except Exception as e:
            error_msg = str(e)
            logger.error("[LLM Stream Error] %s: %s", type(e).__name__, error_msg)
            if "AuthenticationError" in type(e).__name__ or "401" in error_msg:
                error_msg = "Error de clave API (401): la clave de OpenRouter/OpenAI es inválida o expiró."
            elif "RateLimitError" in type(e).__name__ or "429" in error_msg:
                error_msg = "Límite de solicitudes o saldo agotado (429) en el proveedor LLM."
            elif "timeout" in error_msg.lower():
                error_msg = "Tiempo de espera agotado al conectar con el modelo LLM."
            yield f"data: {json.dumps({'error': error_msg})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/api/chat/regenerate", dependencies=[Depends(rate_limit)])
async def regenerate(
    conversation_id: int,
    character_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """
    Delete the last assistant message and the last user message,
    then re-stream from the new last user message.
    """
    # Get last two messages
    cur = await db.execute(
        "SELECT id, role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 2",
        (conversation_id,),
    )
    last_two = await cur.fetchall()

    if not last_two:
        raise HTTPException(status_code=400, detail="No hay mensajes para regenerar")

    # Find the last user message to re-send
    user_msg = None
    for msg in last_two:
        if msg["role"] == "user":
            user_msg = msg["content"]
            break

    if not user_msg:
        raise HTTPException(status_code=400, detail="No se encontró mensaje de usuario")

    try:
        # Delete last assistant (and user) messages atomically
        for msg in last_two:
            await db.execute("DELETE FROM messages WHERE id = ?", (msg["id"],))
        await db.commit()
    except Exception as e:
        await db.rollback()
        logger.exception("Error al revertir mensajes para regenerar: %s", e)
        raise HTTPException(status_code=500, detail="Error al revertir los mensajes previos")

    # El protagonista vive en la partida
    cur_c = await db.execute("SELECT protagonist_name FROM conversations WHERE id = ?", (conversation_id,))
    char_row = await cur_c.fetchone()
    p_name = char_row["protagonist_name"] if char_row else "Aventurero"

    # Re-trigger stream with same user message and resolved protagonist name
    new_request = ChatRequest(
        conversation_id=conversation_id,
        message=user_msg,
        character_id=character_id,
        protagonist_name=p_name,
    )
    return await chat_stream(new_request, db)


@router.post("/api/chat/polish", response_model=PolishResponse, dependencies=[Depends(rate_limit)])
async def polish_dialogue(
    payload: PolishRequest,
    db: aiosqlite.Connection = Depends(get_db),
):
    """
    Enriches the player's input dialogue/action to advance the plot,
    add sensory depth, body language, and dramatic impact based on story context.
    """
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="El texto a mejorar no puede estar vacío")

    # 1. Fetch LLM config
    cur = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    config_row = await cur.fetchone()
    if not config_row:
        raise HTTPException(status_code=500, detail="Configuración LLM no encontrada")
    config = dict(config_row)

    # 2. Contextual info (world, character, recent messages)
    context_lines = []

    if payload.conversation_id:
        char_cur = await db.execute("SELECT protagonist_name, protagonist_description FROM conversations WHERE id = ?", (payload.conversation_id,))
        partida = await char_cur.fetchone()
        if partida and partida["protagonist_name"]:
            context_lines.append(f"Interlocutor/Personaje en escena: {partida['protagonist_name']} ({partida['protagonist_description'] or 'Personaje'})")

    if payload.conversation_id:
        # Get world info if any
        conv_cur = await db.execute(
            "SELECT c.world_id, w.name AS world_name FROM conversations c LEFT JOIN worlds w ON c.world_id = w.id WHERE c.id = ?",
            (payload.conversation_id,)
        )
        conv = await conv_cur.fetchone()
        if conv and conv["world_name"]:
            context_lines.append(f"Mundo/Ambientación: {conv['world_name']}")

        # Get recent messages (up to 4)
        msg_cur = await db.execute(
            "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 4",
            (payload.conversation_id,)
        )
        recent_msgs = await msg_cur.fetchall()
        if recent_msgs:
            context_lines.append("\nÚltimos acontecimientos en la escena:")
            for m in reversed(recent_msgs):
                prefix = "Jugador" if m["role"] == "user" else "Personaje/Narrador"
                content_snippet = m["content"][:200]
                context_lines.append(f"- {prefix}: {content_snippet}")

    context_prompt = "\n".join(context_lines) if context_lines else "La escena transcurre en una novela interactiva de rol anime."

    system_prompt = f"""Eres un maestro de escritura narrativa para videojuegos RPG anime y novelas visuales interactivas.
Tu misión es MEJORAR, ENRIQUECER y DAR PESO DRAMÁTICO a la acción o diálogo que el jugador ha escrito para su personaje, impulsando el avance de la trama.

CONTEXTO DE LA ESCENA:
{context_prompt}

DIRECTIVAS CRÍTICAS DE ESCRITURA:
1. Respeta al 100% la intención, postura y tono del jugador. No contradigas lo que quiere hacer o decir.
2. Añade lenguaje corporal, microexpresiones faciales, modulación de voz, respiración o pensamientos fugaces.
3. Si el jugador escribió una acción (ej: entre asteriscos o prosa), hazla evocadora, cinematográfica y sensorial.
4. Si el jugador escribió solo diálogo, puedes combinarlo con una acción o gesto que acentúe la emoción y la tensión del momento.
5. NO respondas por los demás personajes ni avances la conversación a un turno futuro. Solo enriquece la intervención actual del jugador.
6. Devuelve ÚNICAMENTE el texto final mejorado, sin introducciones, sin comillas envolventes meta y sin explicaciones.""".strip()

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Texto original del jugador:\n{text}\n\nEscribe la versión enriquecida y pulida:"}
    ]

    try:
        enhanced = await complete_llm_response(
            provider=config["provider"],
            model=config["model"],
            api_key=config.get("api_key", ""),
            base_url=config.get("base_url", ""),
            temperature=min(float(config.get("temperature", 0.7)), 0.75),
            max_tokens=min(int(config.get("max_tokens", 500)), 500),
            messages=messages
        )
        enhanced_clean = enhanced.strip()
        # Remove any surrounding wrapping quotes if the model wrapped the entire response in quotes
        if (enhanced_clean.startswith('"') and enhanced_clean.endswith('"')) or (enhanced_clean.startswith('“') and enhanced_clean.endswith('”')):
            enhanced_clean = enhanced_clean[1:-1].strip()
        if not enhanced_clean:
            enhanced_clean = text
        return PolishResponse(text=enhanced_clean)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al enriquecer diálogo con LLM: {str(e)}")


@router.post("/api/chat/suggestions", response_model=SuggestionsResponse, dependencies=[Depends(rate_limit)])
async def generate_chat_suggestions(
    payload: SuggestionsRequest,
    db: aiosqlite.Connection = Depends(get_db),
):
    """
    Generates 3 contextual, high-quality suggested player responses/actions
    based on the latest events and dialogue in the scene.
    """
    # 1. Fetch LLM config
    cur = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    config_row = await cur.fetchone()
    if not config_row:
        raise HTTPException(status_code=500, detail="Configuración LLM no encontrada")
    config = dict(config_row)

    # 2. Get protagonist info
    protagonist_name = "Aventurero"
    cur_prot = await db.execute("SELECT protagonist_name FROM conversations WHERE id = ?", (payload.conversation_id,))
    partida = await cur_prot.fetchone()
    if partida and partida["protagonist_name"]:
        protagonist_name = partida["protagonist_name"].strip()

    # 3. Get world info if any
    world_name = ""
    conv_cur = await db.execute(
        "SELECT c.world_id, w.name AS world_name FROM conversations c LEFT JOIN worlds w ON c.world_id = w.id WHERE c.id = ?",
        (payload.conversation_id,)
    )
    conv = await conv_cur.fetchone()
    if conv and conv["world_name"]:
        world_name = conv["world_name"]

    # 4. Get cast members
    cast_cur = await db.execute("SELECT name, role FROM cast_members WHERE conversation_id = ? ORDER BY sort_order ASC, id ASC", (payload.conversation_id,))
    cast_rows = await cast_cur.fetchall()
    cast_str = ", ".join(f"{r['name']} ({r['role']})" if r['role'] else r['name'] for r in cast_rows) if cast_rows else ""

    # 5. Get recent messages
    msg_cur = await db.execute(
        "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 4",
        (payload.conversation_id,)
    )
    recent_msgs = await msg_cur.fetchall()
    if not recent_msgs:
        return SuggestionsResponse(options=[])

    context_lines = []
    if world_name:
        context_lines.append(f"Mundo / Ambientación: {world_name}")
    context_lines.append(f"Protagonista (jugador): {protagonist_name}")
    if cast_str:
        context_lines.append(f"Otros personajes en escena: {cast_str}")

    context_lines.append("\nÚltimos acontecimientos y diálogos en la escena:")
    for m in reversed(recent_msgs):
        prefix = protagonist_name if m["role"] == "user" else "Narrador / Personajes"
        # Clean any existing OPCIONES block and bracketed status blocks from content snippet
        clean_content = re.sub(r"OPCIONES:\s*[\s\S]*$", "", m["content"]).strip()
        clean_content = re.sub(r"\[(Comandos|Misi[oó]n|Reputaci[oó]n|Estado|Afecto)\][\s\S]*?(?=\n\n|\Z)", "", clean_content).strip()
        # Keep clean narrative up to 1500 chars per turn without breaking abruptly
        if len(clean_content) > 1500:
            clean_content = clean_content[-1500:]
            first_nl = clean_content.find("\n")
            if first_nl != -1 and first_nl < 200:
                clean_content = clean_content[first_nl:].strip()
        context_lines.append(f"- {prefix}:\n{clean_content}")

    context_prompt = "\n".join(context_lines)

    system_prompt = f"""Eres el director narrativo de una novela ligera anime interactiva de alta calidad.
Tu misión es escribir exactamente 3 sugerencias u opciones de respuesta para que el jugador elija qué decir o hacer como su personaje: {protagonist_name}.

CRITERIOS ESTRICTOS DE COHERENCIA:
1. Las opciones pertenecen al protagonista ({protagonist_name}). NUNCA hables de {protagonist_name} en tercera persona ni hagas que le hable a sí mismo.
2. Deben responder DIRECTAMENTE y con total sentido a lo último que ha ocurrido o a lo último que otro personaje ha preguntado o propuesto en la escena. Si alguien hizo una propuesta o pregunta, responde a esa propuesta.
3. Proporciona 3 tonos o enfoques distintos e interesantes:
   - Opción 1: Entusiasta, cómplice, audaz o proactiva.
   - Opción 2: Cautelosa, irónica, pícara o dubitativa.
   - Opción 3: Reflexiva, estratega o prudente.
4. Cada opción DEBE estructurarse estrictamente así:
<Acción o actitud física en 1ra persona> "<Diálogo del protagonista entre comillas>"

5. Devuelve ÚNICAMENTE las 3 opciones numeradas del 1 al 3, sin introducciones ni comentarios adicionales:
1. <Acción en 1ra persona> "<Diálogo>"
2. <Acción en 1ra persona> "<Diálogo>"
3. <Acción en 1ra persona> "<Diálogo>" """.strip()

    user_prompt = f"""CONTEXTO DE LA ESCENA:
{context_prompt}

Escribe las 3 opciones de respuesta recomendadas para {protagonist_name}:"""

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt}
    ]

    try:
        raw_res = await complete_llm_response(
            provider=config["provider"],
            model=config["model"],
            api_key=config.get("api_key", ""),
            base_url=config.get("base_url", ""),
            temperature=min(float(config.get("temperature", 0.7)), 0.8),
            max_tokens=800,
            messages=messages
        )

        options = []
        for line in raw_res.strip().split("\n"):
            line = line.strip()
            if not line:
                continue
            # Remove leading numbering (1., 1), -, *, etc.) and markdown labels
            cleaned = re.sub(r"^(?:\d+[\.\)]|[-*•])\s*", "", line).strip()
            cleaned = re.sub(r"^\*\*(?:Opci[oó]n\s*\d+[:.]?|\d+[:.]?)\*\*\s*", "", cleaned, flags=re.IGNORECASE).strip()
            if not cleaned:
                continue

            # Find dialogue inside quotes anywhere in the line
            quote_match = re.search(r'[“"\'«]([^"”\'»]{2,})[”"\'»]', cleaned)
            if quote_match:
                dialogue = quote_match.group(1).strip()
                action_part = cleaned[:quote_match.start()] + cleaned[quote_match.end():]
                action = re.sub(r"\*+", "", action_part).strip().strip("-—:,. ")
                quote = f'“{dialogue}”'
                full_raw = f'{action} "{dialogue}"'.strip() if action else f'"{dialogue}"'
                options.append(SuggestionItem(rawText=full_raw, action=action, quote=quote))
            else:
                dash_match = re.split(r'\s+[—–-]\s+', cleaned, maxsplit=1)
                if len(dash_match) == 2:
                    action = dash_match[0].strip().strip("* ")
                    dialogue = dash_match[1].strip().strip("* \"'«»")
                    options.append(SuggestionItem(rawText=f'{action} "{dialogue}"', action=action, quote=f'“{dialogue}”'))
                else:
                    options.append(SuggestionItem(rawText=cleaned, action="", quote=cleaned))

        return SuggestionsResponse(options=options[:3])
    except Exception as e:
        logger.error("Error generando sugerencias con LLM: %s", e)
        return SuggestionsResponse(options=[])
