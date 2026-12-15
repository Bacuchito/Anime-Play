"""
Router for RPG Character Sheet, Skills, and Attributes.
"""
from fastapi import APIRouter, Depends, HTTPException, Query
import aiosqlite
import json
import re

from database import get_db, ensure_character_sheet
from models import (
    CharacterSheetOut, CharacterSheetUpdate,
    SkillCreate, SkillUpdate, SkillOut,
    AttributeCreate, AttributeUpdate, AttributeOut,
    CharacterSheetInit, CharacterSheetFull,
    VALID_SLOTS, EquipItemRequest, EquipmentSlotOut, EquipmentOut,
    InventoryDiscardRequest, InventorySellRequest, InventoryEquipRequest, InventoryActionOut
)

router = APIRouter(tags=["character_sheet"])

from services.progression import RANKS, calculate_rank_upgrade


# ─── Inventory Parsing & Mutation Utilities ───────────────────────────────────

def parse_inventory_items(inventory_str: str) -> list[dict]:
    """
    Parses an inventory string like 'Daga Mellada x2, Poción Menor de vida x3, Pan duro'
    into a list of dicts: [{'name': 'Daga Mellada', 'count': 2}, ...]
    Consolidates items with the same normalized name.
    """
    if not inventory_str or inventory_str.strip() in ("Ninguno", "Sin pertenencias"):
        return []

    raw_tokens = [t.strip() for t in re.split(r"[,;\n]+", inventory_str) if t.strip()]
    items_map: dict[str, int] = {}

    for token in raw_tokens:
        # Match trailing count like 'x3', 'x 3', '(x3)', '(3)'
        match = re.search(r"^(.*?)(?:\s*[xX]\s*|\s*\(\s*[xX]?\s*)(\d+)\s*\)?$", token)
        if match:
            name = match.group(1).strip()
            count = int(match.group(2))
        else:
            name = token.strip()
            count = 1

        if not name or name.lower() in ("ninguno", "sin pertenencias"):
            continue

        items_map[name] = items_map.get(name, 0) + max(1, count)

    return [{"name": name, "count": count} for name, count in items_map.items()]


def serialize_inventory_items(items: list[dict]) -> str:
    """Serializes a list of items back to an inventory string."""
    if not items:
        return "Ninguno"
    parts = []
    for it in items:
        name = it["name"]
        count = it.get("count", 1)
        if count > 1:
            parts.append(f"{name} x{count}")
        else:
            parts.append(name)
    return ", ".join(parts)


def remove_inventory_item(inventory_str: str, item_name: str, count: int = 1) -> str:
    """Removes or decrements an item in the inventory string."""
    items = parse_inventory_items(inventory_str)
    if not items or not item_name:
        return inventory_str

    parsed_input = parse_inventory_items(item_name)
    if parsed_input:
        target_name = parsed_input[0]["name"]
        effective_count = count if count > 1 else parsed_input[0]["count"]
    else:
        target_name = item_name.strip()
        effective_count = count

    target_low = target_name.strip().lower()

    new_items = []
    removed = False
    for it in items:
        it_low = it["name"].strip().lower()
        if (it_low == target_low or target_low in it_low or it_low in target_low) and not removed:
            if it["count"] > effective_count:
                new_items.append({"name": it["name"], "count": it["count"] - effective_count})
            removed = True
        else:
            new_items.append(it)

    return serialize_inventory_items(new_items)


def add_inventory_item(inventory_str: str, item_name: str, count: int = 1) -> str:
    """Adds or increments an item in the inventory string."""
    items = parse_inventory_items(inventory_str)
    if not item_name:
        return inventory_str

    parsed_input = parse_inventory_items(item_name)
    if parsed_input:
        target_name = parsed_input[0]["name"]
        effective_count = count if count > 1 else parsed_input[0]["count"]
    else:
        target_name = item_name.strip()
        effective_count = count

    target_low = target_name.strip().lower()

    found = False
    for it in items:
        it_low = it["name"].strip().lower()
        if it_low == target_low:
            it["count"] += effective_count
            found = True
            break

    if not found:
        items.append({"name": target_name, "count": effective_count})

    return serialize_inventory_items(items)


def get_item_sell_value(item_name: str, rank: str = "F", rarity: int = 1) -> int:
    """Calculates the default crystal value for an item."""
    r_map = {1: 30, 2: 60, 3: 150, 4: 400, 5: 1000}
    rank_map = {"F": 30, "F+": 35, "E": 50, "E+": 60, "D": 80, "D+": 100, "C": 140, "C+": 180, "B": 240, "B+": 300, "A": 450, "S": 1000}
    if rarity in r_map:
        return r_map[rarity]
    if rank.upper() in rank_map:
        return rank_map[rank.upper()]
    return 25


async def _get_equipment_out(conv_id: int, db: aiosqlite.Connection) -> EquipmentOut:
    cur = await db.execute(
        "SELECT * FROM character_equipment WHERE conversation_id = ?",
        (conv_id,)
    )
    rows = await cur.fetchall()
    slots_map = {slot: None for slot in VALID_SLOTS}
    for r in rows:
        row_dict = dict(r)
        if row_dict["slot"] in slots_map:
            slots_map[row_dict["slot"]] = EquipmentSlotOut(**row_dict)
    return EquipmentOut(slots=slots_map)


@router.get("/api/conversations/{conv_id}/sheet", response_model=CharacterSheetFull)
async def get_character_sheet(conv_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Fetches the full character sheet, skills, attributes, and equipment for a conversation."""
    await ensure_character_sheet(db, conv_id)
    await db.commit()

    # Sheet info
    cur = await db.execute("SELECT * FROM character_sheets WHERE conversation_id = ?", (conv_id,))
    sheet_row = await cur.fetchone()
    if not sheet_row:
        raise HTTPException(status_code=404, detail="Ficha no encontrada")

    # Skills
    cur = await db.execute(
        "SELECT * FROM character_skills WHERE conversation_id = ? ORDER BY sort_order ASC, id ASC",
        (conv_id,)
    )
    skills_rows = await cur.fetchall()

    # Attributes
    cur = await db.execute(
        "SELECT * FROM character_attributes WHERE conversation_id = ? ORDER BY sort_order ASC, id ASC",
        (conv_id,)
    )
    attr_rows = await cur.fetchall()

    # Equipment
    eq_out = await _get_equipment_out(conv_id, db)

    return CharacterSheetFull(
        sheet=CharacterSheetOut(**dict(sheet_row)),
        skills=[SkillOut(**dict(s)) for s in skills_rows],
        attributes=[AttributeOut(**dict(a)) for a in attr_rows],
        equipment=eq_out.slots,
    )


@router.put("/api/conversations/{conv_id}/sheet", response_model=CharacterSheetOut)
async def update_character_sheet(
    conv_id: int,
    payload: CharacterSheetUpdate,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Updates general character sheet metadata (tier, title, status, inventory, etc.)."""
    await ensure_character_sheet(db, conv_id)
    
    data = payload.model_dump(exclude_none=True)
    if data:
        data["updated_at"] = "datetime('now')"
        set_clause = ", ".join(f"{k} = ?" for k in data if k != "updated_at")
        set_clause += ", updated_at = datetime('now')"
        values = [v for k, v in data.items() if k != "updated_at"] + [conv_id]
        await db.execute(f"UPDATE character_sheets SET {set_clause} WHERE conversation_id = ?", values)
        await db.commit()

    cur = await db.execute("SELECT * FROM character_sheets WHERE conversation_id = ?", (conv_id,))
    row = await cur.fetchone()
    return CharacterSheetOut(**dict(row))


@router.post("/api/conversations/{conv_id}/skills", response_model=SkillOut)
async def create_skill(
    conv_id: int,
    payload: SkillCreate,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Adds a new skill to the character sheet."""
    await ensure_character_sheet(db, conv_id)

    cur = await db.execute("""
        INSERT INTO character_skills (conversation_id, name, rank, xp, category, description, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (conv_id, payload.name.strip(), payload.rank, payload.xp, payload.category, payload.description, payload.sort_order))
    await db.commit()

    cur = await db.execute("SELECT * FROM character_skills WHERE id = ?", (cur.lastrowid,))
    row = await cur.fetchone()
    return SkillOut(**dict(row))


@router.put("/api/skills/{skill_id}", response_model=SkillOut)
async def update_skill(
    skill_id: int,
    payload: SkillUpdate,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Updates an existing skill."""
    data = payload.model_dump(exclude_none=True)
    if data:
        set_clause = ", ".join(f"{k} = ?" for k in data)
        values = list(data.values()) + [skill_id]
        await db.execute(f"UPDATE character_skills SET {set_clause} WHERE id = ?", values)
        await db.commit()

    cur = await db.execute("SELECT * FROM character_skills WHERE id = ?", (skill_id,))
    row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Skill no encontrada")
    return SkillOut(**dict(row))


@router.delete("/api/skills/{skill_id}")
async def delete_skill(skill_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Deletes a skill from the character sheet."""
    cur = await db.execute("DELETE FROM character_skills WHERE id = ?", (skill_id,))
    await db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Skill no encontrada")
    return {"status": "ok"}


@router.put("/api/attributes/{attr_id}", response_model=AttributeOut)
async def update_attribute(
    attr_id: int,
    payload: AttributeUpdate,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Updates an attribute rank and xp."""
    data = payload.model_dump(exclude_none=True)
    if data:
        set_clause = ", ".join(f"{k} = ?" for k in data)
        values = list(data.values()) + [attr_id]
        await db.execute(f"UPDATE character_attributes SET {set_clause} WHERE id = ?", values)
        await db.commit()

    cur = await db.execute("SELECT * FROM character_attributes WHERE id = ?", (attr_id,))
    row = await cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Atributo no encontrado")
    return AttributeOut(**dict(row))


@router.post("/api/conversations/{conv_id}/attributes", response_model=AttributeOut)
async def create_attribute(
    conv_id: int,
    payload: AttributeCreate,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Adds a new custom attribute to the character sheet."""
    await ensure_character_sheet(db, conv_id)
    cur = await db.execute("""
        INSERT INTO character_attributes (conversation_id, name, rank, xp, sort_order)
        VALUES (?, ?, ?, ?, ?)
    """, (conv_id, payload.name.strip(), payload.rank.strip(), payload.xp, payload.sort_order))
    await db.commit()

    cur2 = await db.execute("SELECT * FROM character_attributes WHERE id = ?", (cur.lastrowid,))
    row = await cur2.fetchone()
    return AttributeOut(**dict(row))


@router.delete("/api/attributes/{attr_id}")
async def delete_attribute(attr_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Deletes an attribute from the character sheet."""
    cur = await db.execute("DELETE FROM character_attributes WHERE id = ?", (attr_id,))
    await db.commit()
    if cur.rowcount == 0:
        raise HTTPException(status_code=404, detail="Atributo no encontrado")
    return {"status": "ok"}


@router.post("/api/conversations/{conv_id}/sheet/init", response_model=CharacterSheetFull)
async def init_character_sheet_custom(
    conv_id: int,
    payload: CharacterSheetInit,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Initializes or configures a character sheet with custom attributes and metadata."""
    await ensure_character_sheet(db, conv_id)
    if payload.attributes is not None:
        await db.execute("DELETE FROM character_attributes WHERE conversation_id = ?", (conv_id,))
        for idx, attr in enumerate(payload.attributes):
            await db.execute("""
                INSERT INTO character_attributes (conversation_id, name, rank, xp, sort_order)
                VALUES (?, ?, ?, ?, ?)
            """, (conv_id, attr.name.strip(), attr.rank.strip(), attr.xp, attr.sort_order or (idx + 1)))

    sheet_updates = {}
    if payload.tier is not None: sheet_updates["tier"] = payload.tier
    if payload.affiliation is not None: sheet_updates["affiliation"] = payload.affiliation
    if payload.title is not None: sheet_updates["title"] = payload.title
    if payload.status is not None: sheet_updates["status"] = payload.status
    if payload.condition is not None: sheet_updates["condition"] = payload.condition
    if payload.inventory is not None: sheet_updates["inventory"] = payload.inventory

    if sheet_updates:
        set_clause = ", ".join(f"{k} = ?" for k in sheet_updates)
        values = list(sheet_updates.values()) + [conv_id]
        await db.execute(f"UPDATE character_sheets SET {set_clause}, updated_at = datetime('now') WHERE conversation_id = ?", values)

    await db.commit()
    return await get_character_sheet(conv_id, db)


@router.post("/api/conversations/{conv_id}/sheet/reset", response_model=CharacterSheetFull)
async def reset_character_sheet(conv_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Resets the character sheet for a conversation to pure baseline 0."""
    # Delete all skills for this conversation
    await db.execute("DELETE FROM character_skills WHERE conversation_id = ?", (conv_id,))

    # Reset all attributes to F, 0 XP
    await db.execute("UPDATE character_attributes SET rank = 'F', xp = 0 WHERE conversation_id = ?", (conv_id,))

    # Reset equipment
    await db.execute("DELETE FROM character_equipment WHERE conversation_id = ?", (conv_id,))

    # Reset sheet metadata
    await db.execute("""
        UPDATE character_sheets 
        SET tier = 'Beginner', affiliation = 'Ninguna', title = 'Ninguno', 
            status = 'Normal 🟢', condition = 'Normal', inventory = 'Ninguno',
            updated_at = datetime('now')
        WHERE conversation_id = ?
    """, (conv_id,))
    await db.commit()

    return await get_character_sheet(conv_id, db)


@router.get("/api/conversations/{conv_id}/equipment", response_model=EquipmentOut)
async def get_equipment(conv_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Fetches the equipped items for all 9 slots in a conversation."""
    await ensure_character_sheet(db, conv_id)
    return await _get_equipment_out(conv_id, db)


@router.put("/api/conversations/{conv_id}/equipment", response_model=EquipmentOut)
async def equip_item(
    conv_id: int,
    payload: EquipItemRequest,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Equips or updates an item in a specific slot."""
    await ensure_character_sheet(db, conv_id)
    if payload.slot not in VALID_SLOTS:
        raise HTTPException(status_code=400, detail=f"Slot inválido: {payload.slot}")

    await db.execute("""
        INSERT INTO character_equipment (
            conversation_id, slot, item_name, item_rank, item_rarity, item_element, item_data_json, equipped_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(conversation_id, slot) DO UPDATE SET
            item_name = excluded.item_name,
            item_rank = excluded.item_rank,
            item_rarity = excluded.item_rarity,
            item_element = excluded.item_element,
            item_data_json = excluded.item_data_json,
            equipped_at = datetime('now')
    """, (
        conv_id,
        payload.slot,
        payload.item_name.strip(),
        payload.item_rank.strip() if payload.item_rank else "F",
        payload.item_rarity,
        payload.item_element.strip() if payload.item_element else "Neutral",
        payload.item_data_json or "{}"
    ))
    await db.commit()
    return await _get_equipment_out(conv_id, db)


@router.delete("/api/conversations/{conv_id}/equipment/{slot}", response_model=EquipmentOut)
async def unequip_item(
    conv_id: int,
    slot: str,
    return_to_inventory: bool = Query(True),
    db: aiosqlite.Connection = Depends(get_db)
):
    """Unequips (clears) an item from a specific slot, returning it to inventory by default."""
    await ensure_character_sheet(db, conv_id)
    if slot not in VALID_SLOTS:
        raise HTTPException(status_code=400, detail=f"Slot inválido: {slot}")

    if return_to_inventory:
        cur_prev = await db.execute("SELECT item_name FROM character_equipment WHERE conversation_id = ? AND slot = ?", (conv_id, slot))
        prev_row = await cur_prev.fetchone()
        if prev_row and prev_row[0]:
            cur_inv = await db.execute("SELECT inventory FROM character_sheets WHERE conversation_id = ?", (conv_id,))
            inv_row = await cur_inv.fetchone()
            curr_inv = inv_row[0] if inv_row else ""
            new_inv = add_inventory_item(curr_inv, prev_row[0], 1)
            await db.execute("UPDATE character_sheets SET inventory = ?, updated_at = datetime('now') WHERE conversation_id = ?", (new_inv, conv_id))

    await db.execute(
        "DELETE FROM character_equipment WHERE conversation_id = ? AND slot = ?",
        (conv_id, slot)
    )
    await db.commit()
    return await _get_equipment_out(conv_id, db)


# ─── Interactive Inventory Endpoints ──────────────────────────────────────────

@router.post("/api/conversations/{conv_id}/inventory/discard", response_model=InventoryActionOut)
async def discard_inventory_item(
    conv_id: int,
    payload: InventoryDiscardRequest,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Discards / drops an item from the character's inventory."""
    await ensure_character_sheet(db, conv_id)
    cur = await db.execute("SELECT inventory FROM character_sheets WHERE conversation_id = ?", (conv_id,))
    row = await cur.fetchone()
    curr_inv = row[0] if row else ""
    new_inv = remove_inventory_item(curr_inv, payload.item_name, payload.count)
    await db.execute("UPDATE character_sheets SET inventory = ?, updated_at = datetime('now') WHERE conversation_id = ?", (new_inv, conv_id))
    await db.commit()
    return InventoryActionOut(
        inventory=new_inv,
        message=f"{payload.item_name} descartado del inventario."
    )


@router.post("/api/conversations/{conv_id}/inventory/sell", response_model=InventoryActionOut)
async def sell_inventory_item(
    conv_id: int,
    payload: InventorySellRequest,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Sells an item from inventory to earn Gacha crystals (💎)."""
    await ensure_character_sheet(db, conv_id)
    cur = await db.execute("SELECT inventory FROM character_sheets WHERE conversation_id = ?", (conv_id,))
    row = await cur.fetchone()
    curr_inv = row[0] if row else ""

    # Check if item exists in gacha_items for accurate rarity pricing
    unit_val = payload.crystals_earned
    if unit_val is None:
        cur_gi = await db.execute("SELECT rarity, rank FROM gacha_items WHERE LOWER(name) = LOWER(?) LIMIT 1", (payload.item_name.strip(),))
        gi_row = await cur_gi.fetchone()
        if gi_row:
            unit_val = get_item_sell_value(payload.item_name, rank=gi_row[1] or "F", rarity=gi_row[0] or 1)
        else:
            unit_val = get_item_sell_value(payload.item_name)

    total_earned = unit_val * payload.count
    new_inv = remove_inventory_item(curr_inv, payload.item_name, payload.count)

    # Update inventory
    await db.execute("UPDATE character_sheets SET inventory = ?, updated_at = datetime('now') WHERE conversation_id = ?", (new_inv, conv_id))

    # Update crystals in gacha_user_state
    cur_u = await db.execute("SELECT crystals FROM gacha_user_state WHERE conversation_id = ?", (conv_id,))
    u_row = await cur_u.fetchone()
    if u_row:
        new_crystals = u_row[0] + total_earned
        await db.execute("UPDATE gacha_user_state SET crystals = ?, updated_at = datetime('now') WHERE conversation_id = ?", (new_crystals, conv_id))
    else:
        new_crystals = 1600 + total_earned
        await db.execute("""
            INSERT INTO gacha_user_state (conversation_id, crystals, pity_4_star, pity_5_star, total_pulls)
            VALUES (?, ?, 0, 0, 0)
        """, (conv_id, new_crystals))

    await db.commit()
    return InventoryActionOut(
        inventory=new_inv,
        crystals=new_crystals,
        crystals_earned=total_earned,
        message=f"Vendido {payload.item_name} x{payload.count} por +{total_earned} 💎 Cristales."
    )


@router.post("/api/conversations/{conv_id}/inventory/equip", response_model=InventoryActionOut)
async def equip_from_inventory(
    conv_id: int,
    payload: InventoryEquipRequest,
    db: aiosqlite.Connection = Depends(get_db)
):
    """Equips an item directly from inventory into a slot, returning previous item to inventory if present."""
    await ensure_character_sheet(db, conv_id)
    if payload.slot not in VALID_SLOTS:
        raise HTTPException(status_code=400, detail=f"Slot inválido: {payload.slot}")

    # 1. Current inventory
    cur = await db.execute("SELECT inventory FROM character_sheets WHERE conversation_id = ?", (conv_id,))
    row = await cur.fetchone()
    curr_inv = row[0] if row else ""

    # 2. Check if previous item was equipped in this slot
    cur_prev = await db.execute("SELECT item_name FROM character_equipment WHERE conversation_id = ? AND slot = ?", (conv_id, payload.slot))
    prev_row = await cur_prev.fetchone()
    prev_item_name = prev_row[0] if prev_row and prev_row[0] else None

    # 3. Equip new item
    await db.execute("""
        INSERT INTO character_equipment (
            conversation_id, slot, item_name, item_rank, item_rarity, item_element, item_data_json, equipped_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(conversation_id, slot) DO UPDATE SET
            item_name = excluded.item_name,
            item_rank = excluded.item_rank,
            item_rarity = excluded.item_rarity,
            item_element = excluded.item_element,
            item_data_json = excluded.item_data_json,
            equipped_at = datetime('now')
    """, (
        conv_id,
        payload.slot,
        payload.item_name.strip(),
        payload.item_rank.strip() if payload.item_rank else "F",
        payload.item_rarity,
        payload.item_element.strip() if payload.item_element else "Neutral",
        "{}"
    ))

    # 4. Remove 1 count of equipped item from inventory
    inv_after_remove = remove_inventory_item(curr_inv, payload.item_name, 1)

    # 5. Return previous item to inventory if present
    final_inv = inv_after_remove
    if prev_item_name and prev_item_name.strip().lower() != payload.item_name.strip().lower():
        final_inv = add_inventory_item(inv_after_remove, prev_item_name, 1)

    await db.execute("UPDATE character_sheets SET inventory = ?, updated_at = datetime('now') WHERE conversation_id = ?", (final_inv, conv_id))
    await db.commit()

    eq_out = await _get_equipment_out(conv_id, db)
    return InventoryActionOut(
        inventory=final_inv,
        equipped=eq_out.slots,
        message=f"{payload.item_name} equipado en {payload.slot}."
    )

