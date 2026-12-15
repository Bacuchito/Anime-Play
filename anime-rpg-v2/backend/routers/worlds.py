"""
Worlds Router — CRUD endpoints for roleplay worlds / settings.
"""
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
import aiosqlite
import json
import uuid
from pathlib import Path
from typing import List
from database import get_db, UPLOADS_DIR
from models import WorldCreate, WorldUpdate, WorldOut

router = APIRouter(prefix="/api/worlds", tags=["worlds"])


def row_to_world(row) -> dict:
    d = dict(row)
    d["has_gacha"] = bool(d.get("has_gacha"))
    d["world_type"] = d.get("world_type") or "story_chat"
    d["tone"] = d.get("tone") or ""
    d["visual_style"] = d.get("visual_style") or ""
    d["protagonist_name"] = d.get("protagonist_name") or ""
    d["protagonist_description"] = d.get("protagonist_description") or ""
    d["opening_message"] = d.get("opening_message") or ""
    raw_rates = d.pop("gacha_rates_json", None)
    if raw_rates:
        try:
            d["gacha_rates"] = json.loads(raw_rates) if isinstance(raw_rates, str) else raw_rates
        except Exception:
            d["gacha_rates"] = None
    else:
        d["gacha_rates"] = None
    raw_tracker = d.pop("tracker_config_json", None)
    if raw_tracker:
        try:
            parsed = json.loads(raw_tracker) if isinstance(raw_tracker, str) else raw_tracker
            d["tracker_config"] = parsed if parsed else None
        except Exception:
            d["tracker_config"] = None
    else:
        d["tracker_config"] = None
    return d


@router.get("", response_model=List[WorldOut], include_in_schema=False)
@router.get("/", response_model=List[WorldOut])
async def list_worlds(db: aiosqlite.Connection = Depends(get_db)):
    """List all available worlds."""
    async with db.execute("SELECT * FROM worlds ORDER BY id ASC") as cursor:
        rows = await cursor.fetchall()
        return [row_to_world(r) for r in rows]


@router.get("/saves", include_in_schema=False)
async def list_saves(db: aiosqlite.Connection = Depends(get_db)):
    """Una partida por mundo: la conversación más reciente de cada uno."""
    async with db.execute(
        """
        SELECT c.world_id, c.id AS conversation_id, c.title, c.created_at
        FROM conversations c
        JOIN (
            SELECT world_id, MAX(id) AS ultima
            FROM conversations
            WHERE world_id IS NOT NULL
            GROUP BY world_id
        ) t ON t.ultima = c.id
        ORDER BY c.id DESC
        """
    ) as cursor:
        filas = await cursor.fetchall()
    return [dict(f) for f in filas]


@router.post("/{world_id}/session", include_in_schema=False)
async def open_session(world_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Devuelve la partida del mundo; si no existe, la crea con su personaje principal."""
    async with db.execute(
        "SELECT id FROM conversations WHERE world_id = ? ORDER BY id DESC LIMIT 1",
        (world_id,),
    ) as cursor:
        existente = await cursor.fetchone()
    if existente:
        return {"conversation_id": existente["id"], "created": False}

    async with db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)) as cursor:
        world = await cursor.fetchone()
    if not world:
        raise HTTPException(status_code=404, detail="Mundo no encontrado")

    async with db.execute(
        "SELECT name, description, avatar_path, background_url, system_prompt, opening_message "
        "FROM characters WHERE world_id = ? ORDER BY id ASC LIMIT 1",
        (world_id,),
    ) as cursor:
        personaje = await cursor.fetchone()

    if personaje:
        protagonista = {
            "name": personaje["name"],
            "description": personaje["description"] or "",
            "avatar": personaje["avatar_path"] or "",
            "background": personaje["background_url"] or "",
            "system_prompt": personaje["system_prompt"] or "",
            "opening_message": personaje["opening_message"] or "",
        }
    else:
        protagonista = {
            "name": f"Narrador de {world['name']}",
            "description": "",
            "avatar": "",
            "background": "",
            "system_prompt": f"Eres el narrador y director de juego del mundo «{world['name']}». "
            f"{world['description'] or ''}\n{world['rules'] or ''}",
            "opening_message": "",
        }

    cursor = await db.execute(
        "INSERT INTO conversations (world_id, title, protagonist_name, protagonist_description, "
        "protagonist_avatar, protagonist_background_url, system_prompt, opening_message) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (
            world_id,
            world["name"],
            protagonista["name"],
            protagonista["description"],
            protagonista["avatar"],
            protagonista["background"],
            protagonista["system_prompt"],
            protagonista["opening_message"],
        ),
    )
    conversation_id = cursor.lastrowid

    opening = protagonista["opening_message"]

    if opening:
        await db.execute(
            "INSERT INTO messages (conversation_id, role, content) VALUES (?, 'assistant', ?)",
            (conversation_id, opening),
        )
    await db.commit()
    return {"conversation_id": conversation_id, "created": True}


@router.post("", response_model=WorldOut, status_code=status.HTTP_201_CREATED, include_in_schema=False)
@router.post("/", response_model=WorldOut, status_code=status.HTTP_201_CREATED)
async def create_world(data: WorldCreate, db: aiosqlite.Connection = Depends(get_db)):
    """Create a new roleplay world."""
    rates_json = json.dumps(data.gacha_rates) if data.gacha_rates else "{}"
    tracker_json = json.dumps(data.tracker_config) if data.tracker_config else "{}"
    cursor = await db.execute(
        """
        INSERT INTO worlds (name, description, rules, background_url, world_type, tone, visual_style,
                            protagonist_name, protagonist_description, opening_message,
                            has_gacha, gacha_rates_json, tracker_config_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (data.name, data.description, data.rules, data.background_url, data.world_type, data.tone,
         data.visual_style, data.protagonist_name, data.protagonist_description, data.opening_message,
         1 if data.has_gacha else 0, rates_json, tracker_json),
    )
    await db.commit()
    world_id = cursor.lastrowid
    async with db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)) as cur:
        row = await cur.fetchone()
        return row_to_world(row)


@router.get("/{world_id}", response_model=WorldOut)
async def get_world(world_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Get a single world by ID."""
    async with db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)) as cursor:
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Mundo no encontrado")
        return row_to_world(row)


@router.put("/{world_id}", response_model=WorldOut)
async def update_world(world_id: int, data: WorldUpdate, db: aiosqlite.Connection = Depends(get_db)):
    """Update world details."""
    async with db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)) as cursor:
        if not await cursor.fetchone():
            raise HTTPException(status_code=404, detail="Mundo no encontrado")

    dump = data.model_dump(exclude_unset=True)
    if "gacha_rates" in dump:
        rates = dump.pop("gacha_rates")
        dump["gacha_rates_json"] = json.dumps(rates) if rates else "{}"
    if "has_gacha" in dump:
        dump["has_gacha"] = 1 if dump["has_gacha"] else 0
    if "tracker_config" in dump:
        tc = dump.pop("tracker_config")
        dump["tracker_config_json"] = json.dumps(tc) if tc else "{}"

    fields = []
    values = []
    for key, val in dump.items():
        fields.append(f"{key} = ?")
        values.append(val)

    if not fields:
        async with db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)) as cur:
            return row_to_world(await cur.fetchone())

    values.append(world_id)
    await db.execute(f"UPDATE worlds SET {', '.join(fields)} WHERE id = ?", values)
    await db.commit()

    async with db.execute("SELECT * FROM worlds WHERE id = ?", (world_id,)) as cur:
        return row_to_world(await cur.fetchone())


@router.delete("/{world_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_world(world_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Delete a world."""
    async with db.execute("SELECT id FROM worlds WHERE id = ?", (world_id,)) as cursor:
        if not await cursor.fetchone():
            raise HTTPException(status_code=404, detail="Mundo no encontrado")

    await db.execute("DELETE FROM worlds WHERE id = ?", (world_id,))
    await db.commit()
    return None


@router.post("/upload-image")
async def upload_world_image_standalone(
    file: UploadFile = File(...)
):
    """Upload a world cover/background image prior to world creation or standalone."""
    allowed_types = {"image/jpeg", "image/png", "image/gif", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Tipo de archivo no permitido (solo JPG, PNG, GIF o WEBP)")

    allowed_ext = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    ext = Path(file.filename or "").suffix.lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail="Extensión de archivo no permitida")

    MAX_BYTES = 5 * 1024 * 1024  # 5MB
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="El archivo excede el tamaño máximo permitido (5MB)")

    filename = f"world_{uuid.uuid4().hex}{ext}"
    save_path = Path(UPLOADS_DIR) / filename
    with save_path.open("wb") as buffer:
        buffer.write(data)

    return {"image_url": f"/uploads/{filename}"}


@router.post("/{world_id}/image")
async def upload_world_image(
    world_id: int,
    file: UploadFile = File(...),
    db: aiosqlite.Connection = Depends(get_db),
):
    """Upload and set a cover/background image for an existing world."""
    cur = await db.execute("SELECT id FROM worlds WHERE id = ?", (world_id,))
    if not await cur.fetchone():
        raise HTTPException(status_code=404, detail="Mundo no encontrado")

    allowed_types = {"image/jpeg", "image/png", "image/gif", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Tipo de archivo no permitido (solo JPG, PNG, GIF o WEBP)")

    allowed_ext = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    ext = Path(file.filename or "").suffix.lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail="Extensión de archivo no permitida")

    MAX_BYTES = 5 * 1024 * 1024
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="El archivo excede el tamaño máximo permitido (5MB)")

    filename = f"world_{world_id}_{uuid.uuid4().hex}{ext}"
    save_path = Path(UPLOADS_DIR) / filename
    with save_path.open("wb") as buffer:
        buffer.write(data)

    image_url = f"/uploads/{filename}"
    await db.execute("UPDATE worlds SET background_url = ? WHERE id = ?", (image_url, world_id))
    await db.commit()

    return {"background_url": image_url}

