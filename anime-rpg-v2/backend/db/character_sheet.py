"""
Character sheet and base attributes initialization logic.
"""
import aiosqlite
from typing import Optional, List, Union


async def ensure_character_sheet(
    db: aiosqlite.Connection,
    conversation_id: int,
    custom_attributes: Optional[list] = None,
    initial_inventory: Optional[str] = None
):
    """Garantiza que exista una ficha de personaje y atributos base para la conversación."""
    cur = await db.execute("SELECT id FROM character_sheets WHERE conversation_id = ?", (conversation_id,))
    if await cur.fetchone():
        return

    inv_val = initial_inventory.strip() if initial_inventory and initial_inventory.strip() else 'Ninguno'
    # 1. Crear ficha base limpia
    await db.execute("""
        INSERT INTO character_sheets (conversation_id, tier, affiliation, title, status, condition, inventory)
        VALUES (?, 'Beginner', 'Ninguna', 'Ninguno', 'Normal 🟢', 'Normal', ?)
    """, (conversation_id, inv_val))

    # 2. Crear atributos base (personalizados o por defecto)
    if custom_attributes and len(custom_attributes) > 0:
        for idx, attr in enumerate(custom_attributes):
            name = attr.get("name") if isinstance(attr, dict) else getattr(attr, "name", f"Stat {idx+1}")
            rank = attr.get("rank", "F") if isinstance(attr, dict) else getattr(attr, "rank", "F")
            xp = attr.get("xp", 0) if isinstance(attr, dict) else getattr(attr, "xp", 0)
            order = attr.get("sort_order", idx + 1) if isinstance(attr, dict) else getattr(attr, "sort_order", idx + 1)
            await db.execute("""
                INSERT INTO character_attributes (conversation_id, name, rank, xp, sort_order)
                VALUES (?, ?, ?, ?, ?)
            """, (conversation_id, name.strip(), rank.strip(), int(xp), order))
    else:
        default_attrs = [
            ("Body", "F", 0, 1),
            ("Mana", "F", 0, 2),
            ("INT", "F", 0, 3),
            ("Divinity", "F", 0, 4),
        ]
        for name, rank, xp, order in default_attrs:
            await db.execute("""
                INSERT INTO character_attributes (conversation_id, name, rank, xp, sort_order)
                VALUES (?, ?, ?, ?, ?)
            """, (conversation_id, name, rank, xp, order))

    # 3. Las habilidades empiezan vacías ([]) para cada nueva historia.
