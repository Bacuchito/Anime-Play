"""
Characters router — CRUD for anime characters.
"""
import os
import uuid
import shutil
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import JSONResponse
import aiosqlite

from database import get_db, UPLOADS_DIR
from models import CharacterCreate, CharacterUpdate, CharacterOut

router = APIRouter(prefix="/api/characters", tags=["characters"])


def row_to_char(row) -> dict:
    return {
        "id": row["id"],
        "world_id": row["world_id"] if "world_id" in row.keys() else None,
        "name": row["name"],
        "description": row["description"] or "",
        "avatar_path": row["avatar_path"] or "",
        "background_url": row["background_url"] or "",
        "system_prompt": row["system_prompt"] or "",
        "opening_message": row["opening_message"] or "",
        "created_at": row["created_at"],
    }


@router.get("", response_model=list[CharacterOut], include_in_schema=False)
@router.get("/", response_model=list[CharacterOut])
async def list_characters(
    world_id: int = None,
    db: aiosqlite.Connection = Depends(get_db)
):
    if world_id:
        cursor = await db.execute(
            "SELECT * FROM characters WHERE world_id = ? ORDER BY created_at DESC",
            (world_id,)
        )
    else:
        cursor = await db.execute(
            "SELECT * FROM characters ORDER BY created_at DESC"
        )
    rows = await cursor.fetchall()
    return [row_to_char(r) for r in rows]


@router.get("/{character_id}", response_model=CharacterOut)
async def get_character(character_id: int, db: aiosqlite.Connection = Depends(get_db)):
    cursor = await db.execute(
        "SELECT * FROM characters WHERE id = ?", (character_id,)
    )
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Personaje no encontrado")
    return row_to_char(row)


@router.post("", response_model=CharacterOut, status_code=201, include_in_schema=False)
@router.post("/", response_model=CharacterOut, status_code=201)
async def create_character(
    payload: CharacterCreate, db: aiosqlite.Connection = Depends(get_db)
):
    cursor = await db.execute(
        """
        INSERT INTO characters (world_id, name, description, avatar_path, background_url, system_prompt, opening_message)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            payload.world_id,
            payload.name,
            payload.description,
            payload.avatar_path,
            payload.background_url,
            payload.system_prompt,
            payload.opening_message,
        ),
    )
    await db.commit()
    char_id = cursor.lastrowid
    cursor2 = await db.execute("SELECT * FROM characters WHERE id = ?", (char_id,))
    row = await cursor2.fetchone()
    return row_to_char(row)


@router.put("/{character_id}", response_model=CharacterOut)
async def update_character(
    character_id: int,
    payload: CharacterUpdate,
    db: aiosqlite.Connection = Depends(get_db),
):
    cursor = await db.execute(
        "SELECT * FROM characters WHERE id = ?", (character_id,)
    )
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Personaje no encontrado")

    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if not updates:
        return row_to_char(row)

    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [character_id]
    await db.execute(f"UPDATE characters SET {set_clause} WHERE id = ?", values)
    await db.commit()

    cursor2 = await db.execute("SELECT * FROM characters WHERE id = ?", (character_id,))
    updated = await cursor2.fetchone()
    return row_to_char(updated)


@router.delete("/{character_id}", status_code=204)
async def delete_character(character_id: int, db: aiosqlite.Connection = Depends(get_db)):
    await db.execute("DELETE FROM characters WHERE id = ?", (character_id,))
    await db.commit()


@router.post("/{character_id}/avatar")
async def upload_avatar(
    character_id: int,
    file: UploadFile = File(...),
    db: aiosqlite.Connection = Depends(get_db),
):
    """Upload a local avatar image for a character with strict validation."""
    # Verify character exists first
    cur = await db.execute("SELECT id FROM characters WHERE id = ?", (character_id,))
    if not await cur.fetchone():
        raise HTTPException(status_code=404, detail="Personaje no encontrado")

    # Validate MIME content-type
    allowed_types = {"image/jpeg", "image/png", "image/gif", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Tipo de archivo no permitido (solo JPG, PNG, GIF o WEBP)")

    # Validate file extension strictly
    allowed_ext = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    ext = Path(file.filename or "").suffix.lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail="Extensión de archivo no permitida")

    # Enforce 5MB max payload size to prevent disk exhaustion DoS
    MAX_BYTES = 5 * 1024 * 1024
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="El archivo excede el tamaño máximo permitido (5MB)")

    # Save file safely with sanitized UUID name
    filename = f"char_{character_id}_{uuid.uuid4().hex}{ext}"
    save_path = Path(UPLOADS_DIR) / filename

    with save_path.open("wb") as buffer:
        buffer.write(data)

    # Store relative URL path
    avatar_url = f"/uploads/{filename}"
    await db.execute(
        "UPDATE characters SET avatar_path = ? WHERE id = ?",
        (avatar_url, character_id),
    )
    await db.commit()

    return {"avatar_path": avatar_url}
