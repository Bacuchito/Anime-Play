"""
World Cast router — manage persistent NPC catalog associated with a World.
"""
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
import aiosqlite

from database import get_db, UPLOADS_DIR
from models import WorldCastCreate, WorldCastUpdate, WorldCastOut
from utils import is_generic_npc_name

router = APIRouter(tags=["world_cast"])


def row_to_world_cast(row) -> dict:
    return {
        "id": row["id"],
        "world_id": row["world_id"],
        "name": row["name"],
        "role": row["role"] or "",
        "description": row["description"] or "",
        "affinity_default": row["affinity_default"] if "affinity_default" in row.keys() and row["affinity_default"] is not None else 0,
        "avatar_path": row["avatar_path"] or "",
        "sort_order": row["sort_order"] or 0,
        "created_at": row["created_at"],
    }


@router.get("/api/worlds/{world_id}/cast", response_model=list[WorldCastOut])
async def list_world_cast(world_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Fetches all persistent NPCs in a world's cast catalog."""
    cursor = await db.execute(
        "SELECT * FROM world_cast WHERE world_id = ? ORDER BY sort_order ASC, id ASC",
        (world_id,),
    )
    rows = await cursor.fetchall()
    return [row_to_world_cast(r) for r in rows]


@router.post("/api/worlds/{world_id}/cast", response_model=WorldCastOut, status_code=201)
async def create_world_cast_member(
    world_id: int,
    payload: WorldCastCreate,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Creates a new persistent NPC in the world cast catalog."""
    # Verify world exists
    cur_w = await db.execute("SELECT id FROM worlds WHERE id = ?", (world_id,))
    if not await cur_w.fetchone():
        raise HTTPException(status_code=404, detail="Mundo no encontrado")

    cand_name = payload.name.strip()
    if not cand_name:
        raise HTTPException(status_code=400, detail="El nombre del personaje no puede estar vacío")
    if is_generic_npc_name(cand_name) and cand_name.lower() != "nuevo personaje":
        raise HTTPException(
            status_code=400,
            detail=f"'{cand_name}' es un rol o combatiente genérico. El elenco del mundo está reservado para personajes con nombre propio."
        )

    cursor = await db.execute("""
        INSERT INTO world_cast (world_id, name, role, description, affinity_default, avatar_path, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (
        world_id,
        cand_name,
        payload.role.strip(),
        payload.description.strip(),
        payload.affinity_default,
        payload.avatar_path.strip(),
        payload.sort_order
    ))
    await db.commit()

    cursor2 = await db.execute("SELECT * FROM world_cast WHERE id = ?", (cursor.lastrowid,))
    return row_to_world_cast(await cursor2.fetchone())


@router.put("/api/world-cast/{member_id}", response_model=WorldCastOut)
async def update_world_cast_member(
    member_id: int,
    payload: WorldCastUpdate,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Updates an existing NPC in the world cast catalog."""
    cursor = await db.execute("SELECT * FROM world_cast WHERE id = ?", (member_id,))
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Personaje de elenco no encontrado")

    data = payload.model_dump(exclude_none=True)
    if not data:
        return row_to_world_cast(row)

    if "name" in data:
        new_name = data["name"].strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="El nombre del personaje no puede estar vacío")
        if is_generic_npc_name(new_name) and new_name.lower() != "nuevo personaje":
            raise HTTPException(
                status_code=400,
                detail=f"'{new_name}' es un rol o combatiente genérico. El elenco del mundo está reservado para personajes con nombre propio."
            )
        data["name"] = new_name

    set_clause = ", ".join(f"{k} = ?" for k in data)
    await db.execute(f"UPDATE world_cast SET {set_clause} WHERE id = ?", list(data.values()) + [member_id])
    await db.commit()

    cursor2 = await db.execute("SELECT * FROM world_cast WHERE id = ?", (member_id,))
    return row_to_world_cast(await cursor2.fetchone())


@router.delete("/api/world-cast/{member_id}", status_code=204)
async def delete_world_cast_member(member_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Deletes an NPC from the world cast catalog."""
    cur = await db.execute("DELETE FROM world_cast WHERE id = ?", (member_id,))
    await db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Personaje de elenco no encontrado")


@router.post("/api/world-cast/{member_id}/avatar")
async def upload_world_cast_avatar(
    member_id: int,
    file: UploadFile = File(...),
    db: aiosqlite.Connection = Depends(get_db),
):
    """Uploads an avatar picture for a world cast member."""
    allowed = {"image/jpeg", "image/png", "image/gif", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Tipo de archivo no permitido")
    ext = Path(file.filename).suffix.lower()
    allowed_ext = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail="Extensión de archivo no permitida")
    MAX_BYTES = 5 * 1024 * 1024
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="El archivo excede el tamaño máximo (5MB)")

    filename = f"world_cast_{member_id}_{uuid.uuid4().hex}{ext}"
    save_path = Path(UPLOADS_DIR) / filename
    with save_path.open("wb") as buffer:
        buffer.write(data)

    avatar_url = f"/uploads/{filename}"
    await db.execute("UPDATE world_cast SET avatar_path = ? WHERE id = ?", (avatar_url, member_id))
    await db.commit()
    return {"avatar_path": avatar_url}


@router.post("/api/world-cast/{member_id}/visual-scan")
async def visual_scan_world_cast_member(
    member_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """
    Multimodal vision scan of world cast catalog avatar.
    Harmonizes character physical appearance, fixes misconceptions,
    and updates the catalog template description.
    """
    from services.vision_service import analyze_and_harmonize_character_visuals

    cursor = await db.execute("SELECT * FROM world_cast WHERE id = ?", (member_id,))
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Personaje de elenco no encontrado")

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

    await db.execute("UPDATE world_cast SET description = ? WHERE id = ?", (harmonized_desc, member_id))
    await db.commit()
    cur_final = await db.execute("SELECT * FROM world_cast WHERE id = ?", (member_id,))
    return dict(await cur_final.fetchone())
