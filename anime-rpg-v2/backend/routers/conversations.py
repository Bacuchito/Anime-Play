"""
Conversations router — manage roleplay sessions per character.
"""
import json
from fastapi import APIRouter, Depends, HTTPException
import aiosqlite

from database import get_db, ensure_character_sheet
from models import ConversationCreate, ConversationOut
from utils import is_duplicate_person, is_generic_npc_name

router = APIRouter(prefix="/api/conversations", tags=["conversations"])



def row_to_conv(row) -> dict:
    raw_rates = row["world_gacha_rates_json"] if "world_gacha_rates_json" in row.keys() else None
    gacha_rates = None
    if raw_rates:
        try:
            gacha_rates = json.loads(raw_rates) if isinstance(raw_rates, str) else raw_rates
        except Exception:
            gacha_rates = None

    return {
        "id": row["id"],
        "character_id": None,
        "world_id": row["world_id"] if "world_id" in row.keys() else None,
        "title": row["title"],
        "protagonist_name": row["protagonist_name"] if "protagonist_name" in row.keys() else "",
        "protagonist_description": row["protagonist_description"] if "protagonist_description" in row.keys() else "",
        "protagonist_avatar": row["protagonist_avatar"] if "protagonist_avatar" in row.keys() else "",
        "protagonist_background_url": row["protagonist_background_url"] if "protagonist_background_url" in row.keys() else "",
        "system_prompt": row["system_prompt"] if "system_prompt" in row.keys() else "",
        "opening_message": row["opening_message"] if "opening_message" in row.keys() else "",
        "created_at": row["created_at"],
        "world_name": row["world_name"] if "world_name" in row.keys() else None,
        "character_name": row["protagonist_name"] if "protagonist_name" in row.keys() else None,
        "world_has_gacha": bool(row["world_has_gacha"]) if "world_has_gacha" in row.keys() and row["world_has_gacha"] is not None else False,
        "world_gacha_rates": gacha_rates,
    }


@router.get("", response_model=list[ConversationOut], include_in_schema=False)
@router.get("/", response_model=list[ConversationOut])
async def list_conversations(
    character_id: int = None,
    world_id: int = None,
    db: aiosqlite.Connection = Depends(get_db),
):
    query = """
        SELECT c.*, w.name as world_name, w.has_gacha as world_has_gacha, w.gacha_rates_json as world_gacha_rates_json
        FROM conversations c
        LEFT JOIN worlds w ON c.world_id = w.id
    """
    params = []
    conditions = []
    if world_id:
        conditions.append("c.world_id = ?")
        params.append(world_id)

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += " ORDER BY c.created_at DESC"
    cursor = await db.execute(query, tuple(params))
    rows = await cursor.fetchall()
    return [row_to_conv(r) for r in rows]


@router.get("/{conversation_id}", response_model=ConversationOut)
async def get_conversation(
    conversation_id: int, db: aiosqlite.Connection = Depends(get_db)
):
    cursor = await db.execute(
        """
        SELECT c.*, w.name as world_name, w.has_gacha as world_has_gacha, w.gacha_rates_json as world_gacha_rates_json
        FROM conversations c
        LEFT JOIN worlds w ON c.world_id = w.id
        WHERE c.id = ?
        """,
        (conversation_id,),
    )
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Conversación no encontrada")
    return row_to_conv(row)


@router.post("", response_model=ConversationOut, status_code=201, include_in_schema=False)
@router.post("/", response_model=ConversationOut, status_code=201)
async def create_conversation(
    payload: ConversationCreate, db: aiosqlite.Connection = Depends(get_db)
):
    # Los clientes antiguos todavía pueden mandar character_id: se copian sus datos.
    datos = {
        "name": payload.protagonist_name,
        "description": payload.protagonist_description,
        "avatar": payload.protagonist_avatar,
        "background": payload.protagonist_background_url,
        "system_prompt": payload.system_prompt,
        "opening_message": payload.opening_message,
    }
    character_world_id = None
    if payload.character_id:
        cur = await db.execute("SELECT * FROM characters WHERE id = ?", (payload.character_id,))
        char_row = await cur.fetchone()
        if not char_row:
            raise HTTPException(status_code=404, detail="Personaje no encontrado")
        character_world_id = char_row["world_id"]
        for destino, origen in (
            ("name", "name"), ("description", "description"), ("avatar", "avatar_path"),
            ("background", "background_url"), ("system_prompt", "system_prompt"),
            ("opening_message", "opening_message"),
        ):
            if not datos[destino] and origen in char_row.keys() and char_row[origen]:
                datos[destino] = char_row[origen]

    if not datos["name"].strip():
        raise HTTPException(status_code=422, detail="La partida necesita un protagonista")

    character_name = datos["name"].strip()

    effective_world_id = payload.world_id if payload.world_id is not None else character_world_id

    cursor = await db.execute(
        "INSERT INTO conversations (world_id, title, protagonist_name, protagonist_description, protagonist_avatar, protagonist_background_url, system_prompt, opening_message)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (effective_world_id, payload.title, datos["name"], datos["description"], datos["avatar"],
         datos["background"], datos["system_prompt"], datos["opening_message"]),
    )
    await db.commit()
    conv_id = cursor.lastrowid

    # La escena inicial de la partida abre el historial, si la hay.
    # El preset del mundo trae un nombre de ejemplo: se cambia por el que eligió el jugador.
    opening_msg = datos["opening_message"]
    if opening_msg and opening_msg.strip() and effective_world_id:
        cur_preset = await db.execute(
            "SELECT protagonist_name FROM worlds WHERE id = ?", (effective_world_id,)
        )
        fila_preset = await cur_preset.fetchone()
        preset_name = (fila_preset["protagonist_name"] if fila_preset else "") or ""
        if preset_name and preset_name != character_name:
            opening_msg = opening_msg.replace(preset_name, character_name)

    if opening_msg and opening_msg.strip():
        await db.execute(
            "INSERT INTO messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
            (conv_id, opening_msg.strip()),
        )
        await db.commit()

    # Automatically initialize character sheet for this conversation (with custom attributes if given)
    initial_attrs = [a.model_dump() for a in payload.initial_attributes] if payload.initial_attributes else None
    await ensure_character_sheet(db, conv_id, custom_attributes=initial_attrs, initial_inventory=payload.initial_inventory)

    # Automatically clone World Cast snapshot to conversation's cast_members
    if effective_world_id:
        cur_wc = await db.execute(
            "SELECT * FROM world_cast WHERE world_id = ? ORDER BY sort_order ASC, id ASC",
            (effective_world_id,)
        )
        wc_rows = await cur_wc.fetchall()
        for wc in wc_rows:
            # Never clone a generic mob or a member that matches the protagonist
            if is_generic_npc_name(wc["name"]):
                continue
            if character_name and is_duplicate_person(wc["name"], character_name):
                continue

            await db.execute("""
                INSERT INTO cast_members (
                    conversation_id, name, avatar_path, role, description, affinity, sort_order, origin_world_cast_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                conv_id,
                wc["name"],
                wc["avatar_path"] or "",
                wc["role"] or "",
                wc["description"] or "",
                wc["affinity_default"] if "affinity_default" in wc.keys() and wc["affinity_default"] is not None else 0,
                wc["sort_order"] or 0,
                wc["id"]
            ))

    await db.commit()

    cursor2 = await db.execute(
        """
        SELECT c.*, w.name as world_name, w.has_gacha as world_has_gacha, w.gacha_rates_json as world_gacha_rates_json
        FROM conversations c
        LEFT JOIN worlds w ON c.world_id = w.id
        WHERE c.id = ?
        """,
        (conv_id,),
    )
    row = await cursor2.fetchone()
    return row_to_conv(row)


@router.put("/{conversation_id}/title")
async def update_title(
    conversation_id: int,
    title: str,
    db: aiosqlite.Connection = Depends(get_db),
):
    await db.execute(
        "UPDATE conversations SET title = ? WHERE id = ?",
        (title, conversation_id),
    )
    await db.commit()
    return {"ok": True}


@router.delete("/{conversation_id}", status_code=204)
async def delete_conversation(
    conversation_id: int, db: aiosqlite.Connection = Depends(get_db)
):
    await db.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
    await db.commit()
