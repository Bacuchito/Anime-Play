"""
Cast Members router - manage secondary characters in a conversation/story.
"""
import uuid
import shutil
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
import aiosqlite

from database import get_db, UPLOADS_DIR
from models import CastMemberCreate, CastMemberUpdate, CastMemberOut
from utils import is_duplicate_person, is_generic_npc_name

router = APIRouter(tags=["cast"])


def row_to_cast(row) -> dict:
    return {
        "id": row["id"],
        "conversation_id": row["conversation_id"],
        "name": row["name"],
        "avatar_path": row["avatar_path"] or "",
        "role": row["role"] or "",
        "relationship": row["relationship"] if "relationship" in row.keys() and row["relationship"] is not None else "",
        "description": row["description"] or "",
        "affinity": row["affinity"] if "affinity" in row.keys() and row["affinity"] is not None else 0,
        "track_affinity": bool(row["track_affinity"]) if "track_affinity" in row.keys() and row["track_affinity"] is not None else True,
        "is_deceased": bool(row["is_deceased"]) if "is_deceased" in row.keys() and row["is_deceased"] is not None else False,
        "sort_order": row["sort_order"],
        "created_at": row["created_at"],
    }


@router.get("/api/conversations/{conversation_id}/cast", response_model=list[CastMemberOut])
async def list_cast(conversation_id: int, db: aiosqlite.Connection = Depends(get_db)):
    cursor = await db.execute(
        "SELECT * FROM cast_members WHERE conversation_id = ? ORDER BY affinity DESC, name COLLATE NOCASE ASC, sort_order ASC, id ASC",
        (conversation_id,),
    )
    rows = await cursor.fetchall()
    return [row_to_cast(r) for r in rows if not is_generic_npc_name(r["name"])]


@router.post("/api/conversations/{conversation_id}/cast", response_model=CastMemberOut, status_code=201)
async def create_cast_member(
    conversation_id: int,
    payload: CastMemberCreate,
    db: aiosqlite.Connection = Depends(get_db),
):
    # Verify conversation exists and get protagonist name
    cur_conv = await db.execute(
        """
        SELECT c.id, ch.name as protagonist_name 
        FROM conversations c 
        LEFT JOIN characters ch ON c.character_id = ch.id 
        WHERE c.id = ?
        """,
        (conversation_id,)
    )
    conv_row = await cur_conv.fetchone()
    if not conv_row:
        raise HTTPException(status_code=404, detail="Conversación no encontrada")

    cand_name = payload.name.strip()
    if not cand_name:
        raise HTTPException(status_code=400, detail="El nombre del personaje no puede estar vacío")

    if is_generic_npc_name(cand_name) and cand_name.lower() != "nuevo personaje":
        raise HTTPException(
            status_code=400,
            detail=f"'{cand_name}' es un rol o combatiente genérico. El elenco está reservado únicamente para personajes con nombre propio."
        )

    protagonist_name = conv_row["protagonist_name"] or ""
    if protagonist_name and is_duplicate_person(cand_name, protagonist_name):
        raise HTTPException(
            status_code=400,
            detail=f"'{cand_name}' es el protagonista de esta historia y no puede añadirse al elenco secundario."
        )

    # Check for existing cast duplicate in this conversation
    cur_cast = await db.execute(
        "SELECT id, name FROM cast_members WHERE conversation_id = ?",
        (conversation_id,)
    )
    existing_cast = await cur_cast.fetchall()
    for member in existing_cast:
        if is_duplicate_person(cand_name, member["name"]):
            raise HTTPException(
                status_code=400,
                detail=f"El personaje '{cand_name}' ya existe en el elenco de esta historia (coincide con '{member['name']}')."
            )

    track_aff_val = 1 if payload.track_affinity else 0
    is_dec_val = 1 if payload.is_deceased else 0
    cursor = await db.execute(
        "INSERT INTO cast_members (conversation_id, name, avatar_path, role, relationship, description, affinity, track_affinity, is_deceased, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (conversation_id, cand_name, payload.avatar_path, payload.role, payload.relationship, payload.description, payload.affinity, track_aff_val, is_dec_val, payload.sort_order),
    )
    await db.commit()
    cursor2 = await db.execute("SELECT * FROM cast_members WHERE id = ?", (cursor.lastrowid,))
    return row_to_cast(await cursor2.fetchone())


@router.put("/api/cast/{cast_id}", response_model=CastMemberOut)
async def update_cast_member(
    cast_id: int,
    payload: CastMemberUpdate,
    db: aiosqlite.Connection = Depends(get_db),
):
    cursor = await db.execute("SELECT * FROM cast_members WHERE id = ?", (cast_id,))
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Personaje no encontrado")

    data = payload.model_dump(exclude_none=True)
    if not data:
        return row_to_cast(row)

    if "track_affinity" in data:
        data["track_affinity"] = 1 if data["track_affinity"] else 0

    if "is_deceased" in data:
        data["is_deceased"] = 1 if data["is_deceased"] else 0

    if "name" in data:
        new_name = data["name"].strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="El nombre del personaje no puede estar vacío")
        if is_generic_npc_name(new_name) and new_name.lower() != "nuevo personaje":
            raise HTTPException(
                status_code=400,
                detail=f"'{new_name}' es un rol o combatiente genérico. El elenco está reservado únicamente para personajes con nombre propio."
            )
        data["name"] = new_name

        conv_id = row["conversation_id"]
        cur_p = await db.execute(
            """
            SELECT ch.name as protagonist_name 
            FROM conversations c 
            LEFT JOIN characters ch ON c.character_id = ch.id 
            WHERE c.id = ?
            """,
            (conv_id,)
        )
        p_row = await cur_p.fetchone()
        protagonist_name = p_row["protagonist_name"] if p_row else ""
        if protagonist_name and is_duplicate_person(new_name, protagonist_name):
            raise HTTPException(
                status_code=400,
                detail=f"'{new_name}' es el protagonista de esta historia y no puede usarse para un personaje secundario."
            )

        cur_others = await db.execute(
            "SELECT id, name FROM cast_members WHERE conversation_id = ? AND id != ?",
            (conv_id, cast_id)
        )
        for m in await cur_others.fetchall():
            if is_duplicate_person(new_name, m["name"]):
                raise HTTPException(
                    status_code=400,
                    detail=f"Ya existe otro personaje en el elenco con un nombre similar ('{m['name']}')."
                )

    set_clause = ", ".join(f"{k} = ?" for k in data)
    await db.execute(f"UPDATE cast_members SET {set_clause} WHERE id = ?", list(data.values()) + [cast_id])
    await db.commit()
    cursor2 = await db.execute("SELECT * FROM cast_members WHERE id = ?", (cast_id,))
    return row_to_cast(await cursor2.fetchone())


@router.delete("/api/cast/{cast_id}", status_code=204)
async def delete_cast_member(cast_id: int, db: aiosqlite.Connection = Depends(get_db)):
    await db.execute("DELETE FROM cast_members WHERE id = ?", (cast_id,))
    await db.commit()


@router.post("/api/cast/{cast_id}/avatar")
async def upload_cast_avatar(
    cast_id: int,
    file: UploadFile = File(...),
    db: aiosqlite.Connection = Depends(get_db),
):
    allowed = {
        "image/jpeg", "image/png", "image/gif", "image/webp", "image/avif", "image/bmp",
        "image/x-png", "image/pjpeg", "image/jfif", "application/octet-stream"
    }
    ext = Path(file.filename or "").suffix.lower()
    allowed_ext = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".bmp", ".jfif"}
    if ext not in allowed_ext and file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Formato de imagen no permitido (.jpg, .png, .webp, .gif, .avif, .bmp, .jfif)")
    if ext not in allowed_ext:
        ext = ".png"
    MAX_BYTES = 25 * 1024 * 1024
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="El archivo excede el tamaño máximo (25MB)")
    filename = f"cast_{cast_id}_{uuid.uuid4().hex}{ext}"
    save_path = Path(UPLOADS_DIR) / filename
    with save_path.open("wb") as buffer:
        buffer.write(data)
    avatar_url = f"/uploads/{filename}"
    await db.execute("UPDATE cast_members SET avatar_path = ? WHERE id = ?", (avatar_url, cast_id))
    await db.commit()
    return {"avatar_path": avatar_url}


@router.post("/api/cast/{cast_id}/visual-scan", response_model=CastMemberOut)
async def visual_scan_cast_member(
    cast_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """
    Multimodal vision scan of cast member avatar.
    Harmonizes character physical appearance, fixes misconceptions (e.g. gender/outfit),
    and saves the canonical visual memory to the character sheet and lore.
    """
    from services.vision_service import analyze_and_harmonize_character_visuals

    cursor = await db.execute("SELECT * FROM cast_members WHERE id = ?", (cast_id,))
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Personaje no encontrado")

    avatar_path = row["avatar_path"] or ""
    if not avatar_path:
        raise HTTPException(status_code=400, detail="El personaje no tiene imagen de avatar para analizar")

    try:
        harmonized_desc = await analyze_and_harmonize_character_visuals(
            db=db,
            name=row["name"],
            image_path=avatar_path,
            current_description=row["description"] or "",
            role=row["role"] or "",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error durante el escaneo de visión IA: {str(e)}")

    await db.execute("UPDATE cast_members SET description = ? WHERE id = ?", (harmonized_desc, cast_id))

    # Persist in lore_notes as high-priority appearance memory
    try:
        cur_conv = await db.execute("SELECT world_id FROM conversations WHERE id = ?", (row["conversation_id"],))
        conv_data = await cur_conv.fetchone()
        if conv_data:
            conv_id = row["conversation_id"]
            w_id = conv_data["world_id"]
            note_title = f"Apariencia: {row['name']}"
            cur_note = await db.execute(
                "SELECT id FROM lore_notes WHERE conversation_id = ? AND entity_name = ? AND category = 'personaje'",
                (conv_id, row["name"])
            )
            existing_note = await cur_note.fetchone()
            if existing_note:
                await db.execute(
                    "UPDATE lore_notes SET content = ?, is_active = 1 WHERE id = ?",
                    (harmonized_desc, existing_note["id"])
                )
            else:
                await db.execute(
                    "INSERT INTO lore_notes (conversation_id, world_id, title, content, category, entity_name, is_active, sort_order) VALUES (?, ?, ?, ?, 'personaje', ?, 1, 10)",
                    (conv_id, w_id, note_title, harmonized_desc, row["name"])
                )
    except Exception as ex:
        # Non-fatal if lore note update fails
        pass

    await db.commit()
    cur_final = await db.execute("SELECT * FROM cast_members WHERE id = ?", (cast_id,))
    return row_to_cast(await cur_final.fetchone())