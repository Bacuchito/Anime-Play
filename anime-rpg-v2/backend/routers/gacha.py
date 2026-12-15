"""
Gacha Router - Astral Wheel & Destiny Summoning System for Anime RPG v2.
Handles banners, rates, pity system, currency, and automatic RPG synchronization
(companions to cast_members, skills to character_skills, weapons to inventory).
"""
import random
import json
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
import aiosqlite

from database import get_db
from models import UpdateGachaRatesRequest

router = APIRouter(prefix="/api/gacha", tags=["gacha"])


class PullRequest(BaseModel):
    conversation_id: int
    banner_id: int = 1
    count: int = 1  # 1 or 10


class AddCrystalsRequest(BaseModel):
    conversation_id: int
    amount: int = 1600


class CreationPullRequest(BaseModel):
    category: str = 'characters'  # 'characters' or 'equipment'
    count: int = 10


@router.post("/pull-creation")
async def pull_creation(req: CreationPullRequest, db: aiosqlite.Connection = Depends(get_db)):
    """
    Invocación de Gacha exclusiva para la Fase de Creación del Mundo:
    - category='characters': Invoca compañeros (1★ - 5★) para el elenco inicial del mundo.
    - category='equipment': Invoca armas, armaduras y equipo (1★ - 5★) para el protagonista.
    """
    if req.count not in (1, 10):
        raise HTTPException(status_code=400, detail="Solo se permiten tiradas de 1 o 10.")

    # 1. Cargar ítems según la categoría
    if req.category == 'characters':
        cur = await db.execute("SELECT * FROM gacha_items WHERE type = 'character'")
    else:
        cur = await db.execute("SELECT * FROM gacha_items WHERE type IN ('weapon', 'armor', 'item', 'skill')")
    
    all_items = [dict(r) for r in await cur.fetchall()]
    if not all_items:
        cur = await db.execute("SELECT * FROM gacha_items")
        all_items = [dict(r) for r in await cur.fetchall()]

    pool_5 = [i for i in all_items if i["rarity"] == 5]
    pool_4 = [i for i in all_items if i["rarity"] == 4]
    pool_3 = [i for i in all_items if i["rarity"] == 3]
    pool_2 = [i for i in all_items if i["rarity"] == 2]
    pool_1 = [i for i in all_items if i["rarity"] == 1]

    results = []
    has_guaranteed_epic = False

    for idx in range(req.count):
        if idx == req.count - 1 and not has_guaranteed_epic:
            roll = random.random()
            if roll < 0.25 and pool_5:
                selected = random.choice(pool_5)
            else:
                selected = random.choice(pool_4) if pool_4 else (pool_5[0] if pool_5 else all_items[0])
            has_guaranteed_epic = True
        else:
            roll = random.random()
            if roll < 0.05 and pool_5:
                selected = random.choice(pool_5)
                has_guaranteed_epic = True
            elif roll < 0.20 and pool_4:
                selected = random.choice(pool_4)
                has_guaranteed_epic = True
            elif roll < 0.45 and pool_3:
                selected = random.choice(pool_3)
            elif roll < 0.75 and pool_2:
                selected = random.choice(pool_2)
            else:
                selected = random.choice(pool_1) if pool_1 else (random.choice(pool_2) if pool_2 else random.choice(all_items))

        results.append(selected)

    max_rarity = max(i["rarity"] for i in results)
    return {
        "category": req.category,
        "results": results,
        "max_rarity": max_rarity,
        "message": f"¡Invocación de {req.count} {req.category} completada con éxito!"
    }


@router.get("/banners")
async def get_banners(db: aiosqlite.Connection = Depends(get_db)):
    """Obtiene todos los banners de invocación disponibles."""
    cur = await db.execute("SELECT * FROM gacha_banners ORDER BY id ASC")
    rows = await cur.fetchall()
    return [dict(r) for r in rows]


@router.get("/state/{conversation_id}")
async def get_gacha_state(conversation_id: int, db: aiosqlite.Connection = Depends(get_db)):
    """Obtiene o inicializa el estado de gacha del aventurero (cristales, pity, historial)."""
    cur = await db.execute("SELECT * FROM gacha_user_state WHERE conversation_id = ?", (conversation_id,))
    state = await cur.fetchone()
    
    if not state:
        await db.execute("""
            INSERT INTO gacha_user_state (conversation_id, crystals, pity_4_star, pity_5_star, total_pulls)
            VALUES (?, 1600, 0, 0, 0)
        """, (conversation_id,))
        await db.commit()
        cur = await db.execute("SELECT * FROM gacha_user_state WHERE conversation_id = ?", (conversation_id,))
        state = await cur.fetchone()

    # Obtener historial reciente (últimos 15)
    hist_cur = await db.execute("""
        SELECT * FROM gacha_pulls_history 
        WHERE conversation_id = ? 
        ORDER BY id DESC LIMIT 15
    """, (conversation_id,))
    history = [dict(h) for h in await hist_cur.fetchall()]

    return {
        "state": dict(state),
        "history": history
    }


@router.post("/add-crystals")
async def add_crystals(req: AddCrystalsRequest, db: aiosqlite.Connection = Depends(get_db)):
    """Añade Cristales Estelares al aventurero para pruebas o recompensas."""
    if req.amount <= 0:
        raise HTTPException(status_code=400, detail="La cantidad debe ser mayor a 0")

    # Asegurar que el estado exista
    cur = await db.execute("SELECT id, crystals FROM gacha_user_state WHERE conversation_id = ?", (req.conversation_id,))
    row = await cur.fetchone()
    if not row:
        await db.execute("""
            INSERT INTO gacha_user_state (conversation_id, crystals, pity_4_star, pity_5_star, total_pulls)
            VALUES (?, ?, 0, 0, 0)
        """, (req.conversation_id, req.amount + 1600))
    else:
        await db.execute("""
            UPDATE gacha_user_state 
            SET crystals = crystals + ?, updated_at = datetime('now')
            WHERE conversation_id = ?
        """, (req.amount, req.conversation_id))
    
    await db.commit()
    cur = await db.execute("SELECT * FROM gacha_user_state WHERE conversation_id = ?", (req.conversation_id,))
    return {"state": dict(await cur.fetchone())}


@router.post("/update-rates")
async def update_gacha_rates(req: UpdateGachaRatesRequest, db: aiosqlite.Connection = Depends(get_db)):
    """Actualiza las probabilidades de gacha del mundo correspondiente a una conversación."""
    cur = await db.execute("SELECT world_id FROM conversations WHERE id = ?", (req.conversation_id,))
    row = await cur.fetchone()
    if not row or not row[0]:
        raise HTTPException(status_code=404, detail="Mundo de la conversación no encontrado")
    world_id = row[0]

    rates_json = json.dumps(req.rates)
    await db.execute("UPDATE worlds SET gacha_rates_json = ? WHERE id = ?", (rates_json, world_id))
    await db.commit()
    return {"ok": True, "world_id": world_id, "rates": req.rates}


@router.post("/pull")
async def execute_pull(req: PullRequest, db: aiosqlite.Connection = Depends(get_db)):
    """
    Ejecuta 1 o 10 tiradas gacha con cálculo de pity y sincronización RPG automática:
    - 5★: Base según tasa configurada, Soft Pity a partir de tirada 40 (+5% por pull), Hard Pity en 60.
    - 4★: Base según tasa configurada, Garantizado cada 10 tiradas (Hard Pity 10).
    - 3★, 2★, 1★: Distribución proporcional según las tasas configuradas por el usuario.
    """
    if req.count not in (1, 10):
        raise HTTPException(status_code=400, detail="Solo se pueden realizar tiradas de 1 o 10.")

    # 1. Obtener banner
    b_cur = await db.execute("SELECT * FROM gacha_banners WHERE id = ?", (req.banner_id,))
    banner = await b_cur.fetchone()
    if not banner:
        raise HTTPException(status_code=404, detail="El banner seleccionado no existe.")
    banner = dict(banner)

    cost = req.count * banner.get("cost_per_pull", 160)

    # 2. Obtener o crear estado de usuario
    s_cur = await db.execute("SELECT * FROM gacha_user_state WHERE conversation_id = ?", (req.conversation_id,))
    state = await s_cur.fetchone()
    if not state:
        await db.execute("""
            INSERT INTO gacha_user_state (conversation_id, crystals, pity_4_star, pity_5_star, total_pulls)
            VALUES (?, 1600, 0, 0, 0)
        """, (req.conversation_id,))
        await db.commit()
        s_cur = await db.execute("SELECT * FROM gacha_user_state WHERE conversation_id = ?", (req.conversation_id,))
        state = await s_cur.fetchone()
    state = dict(state)

    if state["crystals"] < cost:
        raise HTTPException(
            status_code=400, 
            detail=f"Cristales insuficientes. Necesitas {cost} 💎 y tienes {state['crystals']} 💎."
        )

    # 3. Cargar tasas de invocación configuradas en el mundo
    rates_cur = await db.execute("""
        SELECT w.gacha_rates_json 
        FROM conversations c
        LEFT JOIN worlds w ON c.world_id = w.id
        WHERE c.id = ?
    """, (req.conversation_id,))
    rates_row = await rates_cur.fetchone()
    world_rates = None
    if rates_row and rates_row[0]:
        try:
            world_rates = json.loads(rates_row[0]) if isinstance(rates_row[0], str) else rates_row[0]
        except Exception:
            world_rates = None

    r5 = float(world_rates.get("rate_5", 1.5)) if world_rates else 1.5
    r4 = float(world_rates.get("rate_4", 8.5)) if world_rates else 8.5
    r3 = float(world_rates.get("rate_3", 25.0)) if world_rates else 25.0
    r2 = float(world_rates.get("rate_2", 35.0)) if world_rates else 35.0
    r1 = float(world_rates.get("rate_1", 30.0)) if world_rates else 30.0

    # Pity / Garantizados config
    pity_enabled = bool(world_rates.get("pity_enabled", True)) if world_rates else True
    pity_4_threshold = int(world_rates.get("pity_4_threshold", 10)) if world_rates else 10
    pity_5_threshold = int(world_rates.get("pity_5_threshold", 60)) if world_rates else 60
    soft_pity_start = max(1, pity_5_threshold - 20)  # Soft pity starts 20 pulls before hard pity

    total_r = r5 + r4 + r3 + r2 + r1
    if total_r <= 0:
        r5, r4, r3, r2, r1 = 1.5, 8.5, 25.0, 35.0, 30.0
        total_r = 100.0

    p5 = r5 / total_r
    p4 = r4 / total_r
    p3 = r3 / total_r
    p2 = r2 / total_r
    p1 = r1 / total_r

    # 4. Cargar ítems disponibles
    items_cur = await db.execute("SELECT * FROM gacha_items")
    all_items = [dict(r) for r in await items_cur.fetchall()]
    
    pool_5star = [i for i in all_items if i["rarity"] == 5]
    pool_4star = [i for i in all_items if i["rarity"] == 4]
    pool_3star = [i for i in all_items if i["rarity"] == 3]
    pool_2star = [i for i in all_items if i["rarity"] == 2]
    pool_1star = [i for i in all_items if i["rarity"] == 1]

    # Filtrar por tipo de banner (Segregación estricta entre Personajes y Armas/Equipo)
    if banner["type"] == "character":
        c5 = [i for i in pool_5star if i["type"] == "character"]
        c4 = [i for i in pool_4star if i["type"] == "character"]
        c3 = [i for i in pool_3star if i["type"] == "character"]
        c2 = [i for i in pool_2star if i["type"] == "character"]
        c1 = [i for i in pool_1star if i["type"] == "character"]
        pool_5star = c5 if c5 else [i for i in all_items if i["type"] == "character"]
        pool_4star = c4 if c4 else pool_5star
        pool_3star = c3 if c3 else pool_4star
        pool_2star = c2 if c2 else pool_3star
        pool_1star = c1 if c1 else pool_2star
    else:
        e5 = [i for i in pool_5star if i["type"] != "character"]
        e4 = [i for i in pool_4star if i["type"] != "character"]
        e3 = [i for i in pool_3star if i["type"] != "character"]
        e2 = [i for i in pool_2star if i["type"] != "character"]
        e1 = [i for i in pool_1star if i["type"] != "character"]
        pool_5star = e5 if e5 else [i for i in all_items if i["type"] != "character"]
        pool_4star = e4 if e4 else pool_5star
        pool_3star = e3 if e3 else pool_4star
        pool_2star = e2 if e2 else pool_3star
        pool_1star = e1 if e1 else pool_2star

    # 5. Ejecutar Tiradas
    pulled_results = []
    current_pity_4 = state["pity_4_star"]
    current_pity_5 = state["pity_5_star"]
    total_pulls = state["total_pulls"]

    for _ in range(req.count):
        current_pity_4 += 1
        current_pity_5 += 1
        total_pulls += 1

        # A. Determinar si es 5★
        is_5_star = False
        if pity_enabled and current_pity_5 >= pity_5_threshold:
            is_5_star = True
        elif pity_enabled and current_pity_5 >= soft_pity_start:
            soft_pity_rate = p5 + (current_pity_5 - soft_pity_start) * 0.05
            if random.random() <= soft_pity_rate:
                is_5_star = True
        else:
            if random.random() <= p5:
                is_5_star = True

        if is_5_star:
            rarity = 5
            current_pity_5 = 0
            # Si banner tiene featured_5star, 50% de probabilidad de ser el destacado
            featured_name = banner.get("featured_5star", "")
            featured_item = next((i for i in pool_5star if i["name"] == featured_name), None)
            if featured_item and random.random() < 0.5:
                selected_item = featured_item
            else:
                selected_item = random.choice(pool_5star)
        else:
            # B. Determinar si es 4★
            is_4_star = False
            if pity_enabled and current_pity_4 >= pity_4_threshold:
                is_4_star = True
            elif random.random() <= p4:
                is_4_star = True

            if is_4_star:
                rarity = 4
                current_pity_4 = 0
                selected_item = random.choice(pool_4star)
            else:
                # C. Tirada proporcional entre 3★, 2★ y 1★
                rem_total = p3 + p2 + p1
                if rem_total <= 0:
                    selected_item = random.choice(pool_3star)
                else:
                    rem_roll = random.random() * rem_total
                    if rem_roll <= p3:
                        rarity = 3
                        selected_item = random.choice(pool_3star)
                    elif rem_roll <= (p3 + p2):
                        rarity = 2
                        selected_item = random.choice(pool_2star)
                    else:
                        rarity = 1
                        selected_item = random.choice(pool_1star)

        pulled_results.append(selected_item)

        # 5. Sincronización Automática con el Sistema RPG
        if selected_item["type"] == "character":
            # Verificar si ya existe en cast_members
            c_check = await db.execute(
                "SELECT id, affinity FROM cast_members WHERE conversation_id = ? AND name = ?",
                (req.conversation_id, selected_item["name"])
            )
            existing_cast = await c_check.fetchone()
            if not existing_cast:
                await db.execute("""
                    INSERT INTO cast_members (conversation_id, name, avatar_path, role, description, affinity, sort_order)
                    VALUES (?, ?, ?, ?, ?, 25, 0)
                """, (
                    req.conversation_id,
                    selected_item["name"],
                    selected_item.get("avatar_url", ""),
                    f"Héroe {selected_item['rarity']}★ ({selected_item['element']})",
                    selected_item["description"]
                ))
            else:
                # Duplicado: Aumentar afinidad en +15
                await db.execute("""
                    UPDATE cast_members 
                    SET affinity = MIN(affinity + 15, 100)
                    WHERE id = ?
                """, (existing_cast[0],))

        elif selected_item["type"] == "skill":
            # Verificar si ya existe en character_skills
            sk_check = await db.execute(
                "SELECT id FROM character_skills WHERE conversation_id = ? AND name = ?",
                (req.conversation_id, selected_item["name"])
            )
            if not await sk_check.fetchone():
                await db.execute("""
                    INSERT INTO character_skills (conversation_id, name, rank, xp, category, description, sort_order)
                    VALUES (?, ?, ?, 0, 'Astral', ?, 0)
                """, (
                    req.conversation_id,
                    selected_item["name"],
                    selected_item.get("rank", "A"),
                    selected_item["description"]
                ))

        elif selected_item["type"] in ("weapon", "item"):
            # Añadir al inventario en character_sheets
            sheet_cur = await db.execute(
                "SELECT inventory FROM character_sheets WHERE conversation_id = ?",
                (req.conversation_id,)
            )
            sheet_row = await sheet_cur.fetchone()
            if sheet_row:
                curr_inv = sheet_row[0] or ""
                if not curr_inv or curr_inv in ("Ninguno", "Guitarra"):
                    new_inv = selected_item["name"]
                else:
                    new_inv = f"{curr_inv}, {selected_item['name']}"
                await db.execute(
                    "UPDATE character_sheets SET inventory = ? WHERE conversation_id = ?",
                    (new_inv, req.conversation_id)
                )

        # Registrar en el historial de tiradas
        await db.execute("""
            INSERT INTO gacha_pulls_history (conversation_id, banner_id, item_id, item_name, item_type, rarity)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (
            req.conversation_id,
            req.banner_id,
            selected_item["id"],
            selected_item["name"],
            selected_item["type"],
            selected_item["rarity"]
        ))

    # 6. Actualizar estado del usuario
    new_crystals = state["crystals"] - cost
    await db.execute("""
        UPDATE gacha_user_state
        SET crystals = ?, pity_4_star = ?, pity_5_star = ?, total_pulls = ?, updated_at = datetime('now')
        WHERE conversation_id = ?
    """, (new_crystals, current_pity_4, current_pity_5, total_pulls, req.conversation_id))

    await db.commit()

    # 7. Determinar rareza máxima obtenida para la animación
    max_rarity = max(i["rarity"] for i in pulled_results)

    return {
        "results": pulled_results,
        "max_rarity": max_rarity,
        "state": {
            "crystals": new_crystals,
            "pity_4_star": current_pity_4,
            "pity_5_star": current_pity_5,
            "total_pulls": total_pulls
        },
        "message": f"¡Invocación de {req.count} bendiciones completada con éxito!"
    }
