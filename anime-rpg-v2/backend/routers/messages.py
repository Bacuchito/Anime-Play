"""
Messages router — get, edit, and delete messages in a conversation.
"""
from fastapi import APIRouter, Depends, HTTPException
import aiosqlite

from database import get_db
from models import MessageOut, MessageUpdate

router = APIRouter(tags=["messages"])


def row_to_msg(row) -> dict:
    return {
        "id": row["id"],
        "conversation_id": row["conversation_id"],
        "role": row["role"],
        "content": row["content"],
        "created_at": row["created_at"],
    }


@router.get("/api/conversations/{conversation_id}/messages", response_model=list[MessageOut])
async def list_messages(
    conversation_id: int, db: aiosqlite.Connection = Depends(get_db)
):
    cursor = await db.execute(
        "SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC",
        (conversation_id,),
    )
    rows = await cursor.fetchall()
    return [row_to_msg(r) for r in rows]


@router.put("/api/messages/{message_id}", response_model=MessageOut)
async def update_message(
    message_id: int,
    payload: MessageUpdate,
    db: aiosqlite.Connection = Depends(get_db),
):
    cursor = await db.execute("SELECT * FROM messages WHERE id = ?", (message_id,))
    row = await cursor.fetchone()

    # Fallback if message_id not found (e.g. client optimistic timestamp or desynchronized ID)
    if not row and payload.conversation_id:
        query = "SELECT * FROM messages WHERE conversation_id = ?"
        params = [payload.conversation_id]
        if payload.role:
            query += " AND role = ?"
            params.append(payload.role)
        query += " ORDER BY id DESC LIMIT 1"
        c_fb = await db.execute(query, tuple(params))
        row = await c_fb.fetchone()
        if row:
            message_id = row["id"]

    if not row:
        raise HTTPException(status_code=404, detail="Mensaje no encontrado")

    await db.execute(
        "UPDATE messages SET content = ? WHERE id = ?",
        (payload.content, message_id),
    )
    await db.commit()

    cursor2 = await db.execute("SELECT * FROM messages WHERE id = ?", (message_id,))
    updated = await cursor2.fetchone()
    return row_to_msg(updated)


@router.delete("/api/messages/{message_id}", status_code=204)
async def delete_message(
    message_id: int, db: aiosqlite.Connection = Depends(get_db)
):
    await db.execute("DELETE FROM messages WHERE id = ?", (message_id,))
    await db.commit()


@router.delete("/api/conversations/{conversation_id}/messages/last", status_code=204)
async def delete_last_message(
    conversation_id: int, db: aiosqlite.Connection = Depends(get_db)
):
    """Delete the last message in a conversation (for regenerate)."""
    cursor = await db.execute(
        "SELECT id FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1",
        (conversation_id,),
    )
    row = await cursor.fetchone()
    if row:
        await db.execute("DELETE FROM messages WHERE id = ?", (row["id"],))
        await db.commit()


@router.delete("/api/conversations/{conversation_id}/messages/last-two", status_code=204)
async def delete_last_two_messages(
    conversation_id: int, db: aiosqlite.Connection = Depends(get_db)
):
    """Delete trailing assistant message(s) and the preceding user message for regeneration safely."""
    cursor = await db.execute(
        "SELECT id, role FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 5",
        (conversation_id,),
    )
    rows = await cursor.fetchall()
    if not rows:
        return

    to_delete = []
    for r in rows:
        to_delete.append(r["id"])
        if r["role"] == "user":
            break

    for mid in to_delete:
        await db.execute("DELETE FROM messages WHERE id = ?", (mid,))
    await db.commit()
