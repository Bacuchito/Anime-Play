"""
Lore Notes router — manage lore/memory notes injected into each prompt.
Organized modularly by Category (location, character, faction, general) and Entity.
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
import aiosqlite

from database import get_db
from models import LoreNoteCreate, LoreNoteUpdate, LoreNoteOut

router = APIRouter(tags=["lore"])


def row_to_lore(row) -> dict:
    return {
        "id": row["id"],
        "conversation_id": row["conversation_id"] if "conversation_id" in row.keys() else None,
        "world_id": row["world_id"] if "world_id" in row.keys() else None,
        "title": row["title"],
        "content": row["content"] or "",
        "category": row["category"] if "category" in row.keys() and row["category"] else "general",
        "entity_name": row["entity_name"] if "entity_name" in row.keys() and row["entity_name"] else "",
        "is_active": bool(row["is_active"]),
        "sort_order": row["sort_order"] or 0,
        "created_at": row["created_at"],
    }


@router.get("/api/conversations/{conversation_id}/lore", response_model=list[LoreNoteOut])
async def list_lore_by_conversation(
    conversation_id: int,
    category: Optional[str] = None,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Fetches lore notes of a save (and the notes of its world)."""
    cur_c = await db.execute("SELECT world_id FROM conversations WHERE id = ?", (conversation_id,))
    c_row = await cur_c.fetchone()
    if not c_row:
        raise HTTPException(status_code=404, detail="Partida no encontrada")
    world_id = c_row["world_id"] if "world_id" in c_row.keys() else None

    query = """
        SELECT * FROM lore_notes 
        WHERE (conversation_id = ? OR (world_id IS NOT NULL AND world_id = ?))
    """
    params = [conversation_id, world_id if world_id else -1]

    if category:
        query += " AND category = ?"
        params.append(category)

    query += " ORDER BY CASE WHEN entity_name IS NOT NULL AND entity_name != '' THEN 0 ELSE 1 END, entity_name COLLATE NOCASE ASC, title COLLATE NOCASE ASC, id ASC"
    cursor = await db.execute(query, params)
    rows = await cursor.fetchall()
    return [row_to_lore(r) for r in rows]


@router.get("/api/worlds/{world_id}/lore", response_model=list[LoreNoteOut])
async def list_lore_by_world(
    world_id: int,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Fetches world-level lore notes."""
    cursor = await db.execute(
        "SELECT * FROM lore_notes WHERE world_id = ? ORDER BY CASE WHEN entity_name IS NOT NULL AND entity_name != '' THEN 0 ELSE 1 END, entity_name COLLATE NOCASE ASC, title COLLATE NOCASE ASC, id ASC",
        (world_id,)
    )
    rows = await cursor.fetchall()
    return [row_to_lore(r) for r in rows]


@router.post("/api/conversations/{conversation_id}/lore", response_model=LoreNoteOut, status_code=201)
async def create_lore_for_conversation(
    conversation_id: int,
    payload: LoreNoteCreate,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Creates a lore note tied to a save (or inherits its world)."""
    cur_c = await db.execute("SELECT world_id FROM conversations WHERE id = ?", (conversation_id,))
    c_row = await cur_c.fetchone()
    if not c_row:
        raise HTTPException(status_code=404, detail="Partida no encontrada")
    effective_world_id = payload.world_id or c_row["world_id"]

    cursor = await db.execute(
        """
        INSERT INTO lore_notes (conversation_id, world_id, title, content, category, entity_name, is_active, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            conversation_id,
            effective_world_id,
            payload.title.strip(),
            payload.content.strip(),
            payload.category.strip() or "general",
            payload.entity_name.strip(),
            int(payload.is_active),
            payload.sort_order
        ),
    )
    await db.commit()
    note_id = cursor.lastrowid

    cursor2 = await db.execute("SELECT * FROM lore_notes WHERE id = ?", (note_id,))
    row = await cursor2.fetchone()
    return row_to_lore(row)


@router.post("/api/worlds/{world_id}/lore", response_model=LoreNoteOut, status_code=201)
async def create_lore_for_world(
    world_id: int,
    payload: LoreNoteCreate,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Creates a lore note tied to a world."""
    cursor = await db.execute(
        """
        INSERT INTO lore_notes (world_id, title, content, category, entity_name, is_active, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            world_id,
            payload.title.strip(),
            payload.content.strip(),
            payload.category.strip() or "general",
            payload.entity_name.strip(),
            int(payload.is_active),
            payload.sort_order
        ),
    )
    await db.commit()
    note_id = cursor.lastrowid

    cursor2 = await db.execute("SELECT * FROM lore_notes WHERE id = ?", (note_id,))
    row = await cursor2.fetchone()
    return row_to_lore(row)


@router.put("/api/lore/{note_id}", response_model=LoreNoteOut)
async def update_lore(
    note_id: int,
    payload: LoreNoteUpdate,
    db: aiosqlite.Connection = Depends(get_db),
):
    cursor = await db.execute("SELECT * FROM lore_notes WHERE id = ?", (note_id,))
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Nota no encontrada")

    data = payload.model_dump(exclude_none=True)
    if "is_active" in data:
        data["is_active"] = int(data["is_active"])

    if not data:
        return row_to_lore(row)

    set_clause = ", ".join(f"{k} = ?" for k in data)
    values = list(data.values()) + [note_id]
    await db.execute(f"UPDATE lore_notes SET {set_clause} WHERE id = ?", values)
    await db.commit()

    cursor2 = await db.execute("SELECT * FROM lore_notes WHERE id = ?", (note_id,))
    updated = await cursor2.fetchone()
    return row_to_lore(updated)


@router.delete("/api/lore/{note_id}", status_code=204)
async def delete_lore(note_id: int, db: aiosqlite.Connection = Depends(get_db)):
    await db.execute("DELETE FROM lore_notes WHERE id = ?", (note_id,))
    await db.commit()
