"""
Database schema definition and migrations for AnimeRPG Local.
"""
import aiosqlite
from db.connection import DATABASE_PATH


async def create_tables(db: aiosqlite.Connection):
    """Creates the initial database tables if they do not already exist."""
    await db.executescript("""
        PRAGMA journal_mode=WAL;
        PRAGMA foreign_keys=ON;

        CREATE TABLE IF NOT EXISTS worlds (
            id                   INTEGER PRIMARY KEY AUTOINCREMENT,
            name                 TEXT NOT NULL,
            description          TEXT DEFAULT '',
            rules                TEXT DEFAULT '',
            background_url       TEXT DEFAULT '',
            has_gacha            INTEGER DEFAULT 0,
            world_type           TEXT DEFAULT 'story_chat',
            tone                 TEXT DEFAULT '',
            visual_style         TEXT DEFAULT '',
            protagonist_name     TEXT DEFAULT '',
            protagonist_description TEXT DEFAULT '',
            opening_message      TEXT DEFAULT '',
            tracker_config_json  TEXT DEFAULT '{}',
            created_at           TEXT DEFAULT (datetime('now'))
        );

        -- El mundo por trozos: cada fila es un hecho con nombre y palabras clave.
        -- Solo entra al prompt lo que el turno necesita.
        CREATE TABLE IF NOT EXISTS world_entries (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            world_id     INTEGER NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
            entry_title  TEXT NOT NULL,
            section      TEXT DEFAULT '',
            body         TEXT NOT NULL,
            keywords     TEXT DEFAULT '',
            always_on    INTEGER DEFAULT 0,
            created_at   TEXT DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_world_entries_world ON world_entries(world_id);

        CREATE TABLE IF NOT EXISTS conversation_tracker_state (
            id                  INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id     INTEGER NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
            economy_amount      INTEGER DEFAULT 0,
            faction_state_json  TEXT DEFAULT '{}',
            player_rank         TEXT DEFAULT '',
            player_faction      TEXT DEFAULT '',
            player_affiliation  TEXT DEFAULT '',
            active_quest        TEXT DEFAULT '',
            active_quest_json   TEXT DEFAULT '{}',
            active_subobjective TEXT DEFAULT '',
            threat_level        TEXT DEFAULT '',
            survival_json       TEXT DEFAULT '{}',
            reputation_label    TEXT DEFAULT '',
            reputation_level    INTEGER DEFAULT 1,
            world_entities_json TEXT DEFAULT '{}',
            custom_metric_value TEXT DEFAULT '',
            agenda_json         TEXT DEFAULT '[]',
            updated_at          TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS characters (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            world_id    INTEGER REFERENCES worlds(id) ON DELETE SET NULL,
            name        TEXT NOT NULL,
            description TEXT DEFAULT '',
            avatar_path TEXT DEFAULT '',
            background_url TEXT DEFAULT '',
            system_prompt   TEXT DEFAULT '',
            opening_message TEXT DEFAULT '',
            created_at  TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS conversations (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            world_id     INTEGER REFERENCES worlds(id) ON DELETE SET NULL,
            title        TEXT DEFAULT 'Nueva aventura',
            protagonist_name           TEXT DEFAULT '',
            protagonist_description    TEXT DEFAULT '',
            protagonist_avatar         TEXT DEFAULT '',
            protagonist_background_url TEXT DEFAULT '',
            system_prompt    TEXT DEFAULT '',
            opening_message  TEXT DEFAULT '',
            created_at   TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS messages (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            role            TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
            content         TEXT NOT NULL,
            created_at      TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS lore_notes (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            character_id INTEGER REFERENCES characters(id) ON DELETE CASCADE,
            conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
            world_id     INTEGER REFERENCES worlds(id) ON DELETE CASCADE,
            title        TEXT NOT NULL DEFAULT 'Nota',
            content      TEXT NOT NULL DEFAULT '',
            category     TEXT DEFAULT 'general',
            entity_name  TEXT DEFAULT '',
            is_active    INTEGER NOT NULL DEFAULT 1,
            sort_order   INTEGER NOT NULL DEFAULT 0,
            created_at   TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS llm_config (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            provider    TEXT NOT NULL DEFAULT 'openrouter',
            model       TEXT NOT NULL DEFAULT 'openai/gpt-4o-mini',
            api_key     TEXT DEFAULT '',
            base_url    TEXT DEFAULT '',
            temperature REAL DEFAULT 0.85,
            max_tokens  INTEGER DEFAULT 1500,
            context_messages INTEGER DEFAULT 30,
            updated_at  TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS llm_presets (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            name             TEXT NOT NULL,
            provider         TEXT NOT NULL,
            model            TEXT NOT NULL,
            api_key          TEXT DEFAULT '',
            base_url         TEXT DEFAULT '',
            temperature      REAL DEFAULT 0.85,
            max_tokens       INTEGER DEFAULT 4096,
            context_messages INTEGER DEFAULT 30,
            is_active        INTEGER DEFAULT 0,
            created_at       TEXT DEFAULT (datetime('now')),
            updated_at       TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS cast_members (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            name            TEXT NOT NULL,
            avatar_path     TEXT DEFAULT '',
            role            TEXT DEFAULT '',
            relationship    TEXT DEFAULT '',
            description     TEXT DEFAULT '',
            affinity        INTEGER DEFAULT 0,
            track_affinity  INTEGER DEFAULT 1,
            is_deceased     INTEGER DEFAULT 0,
            sort_order      INTEGER DEFAULT 0,
            created_at      TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS character_sheets (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
            tier            TEXT DEFAULT 'Beginner',
            affiliation     TEXT DEFAULT 'Academia Lumencia (1er año)',
            title           TEXT DEFAULT 'Ninguno',
            status          TEXT DEFAULT 'Normal 🟢',
            condition       TEXT DEFAULT 'Normal',
            inventory       TEXT DEFAULT 'Guitarra',
            updated_at      TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS character_skills (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            name            TEXT NOT NULL,
            rank            TEXT DEFAULT 'F+',
            xp              INTEGER DEFAULT 0,
            category        TEXT DEFAULT 'Martial',
            description     TEXT DEFAULT '',
            sort_order      INTEGER DEFAULT 0,
            created_at      TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS character_attributes (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            name            TEXT NOT NULL,
            rank            TEXT DEFAULT 'F+',
            xp              INTEGER DEFAULT 0,
            sort_order      INTEGER DEFAULT 0,
            created_at      TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS character_equipment (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            slot            TEXT NOT NULL,
            item_name       TEXT NOT NULL,
            item_rank       TEXT DEFAULT 'F',
            item_rarity     INTEGER DEFAULT 1,
            item_element    TEXT DEFAULT 'Neutral',
            item_data_json  TEXT DEFAULT '{}',
            equipped_at     TEXT DEFAULT (datetime('now')),
            UNIQUE(conversation_id, slot)
        );

        CREATE TABLE IF NOT EXISTS world_cast (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            world_id         INTEGER NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
            name             TEXT NOT NULL,
            role             TEXT DEFAULT '',
            description      TEXT DEFAULT '',
            affinity_default INTEGER DEFAULT 0,
            avatar_path      TEXT DEFAULT '',
            sort_order       INTEGER DEFAULT 0,
            created_at       TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS gacha_banners (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            name             TEXT NOT NULL,
            type             TEXT NOT NULL CHECK(type IN ('character', 'weapon', 'standard')),
            title            TEXT NOT NULL,
            subtitle         TEXT DEFAULT '',
            description      TEXT DEFAULT '',
            banner_image     TEXT DEFAULT '',
            featured_5star   TEXT DEFAULT '',
            featured_4stars  TEXT DEFAULT '',
            cost_per_pull    INTEGER DEFAULT 160,
            created_at       TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS gacha_items (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL,
            type        TEXT NOT NULL CHECK(type IN ('character', 'weapon', 'skill', 'item', 'armor')),
            rarity      INTEGER NOT NULL CHECK(rarity BETWEEN 1 AND 5),
            element     TEXT DEFAULT 'Neutral',
            description TEXT DEFAULT '',
            avatar_url  TEXT DEFAULT '',
            rank        TEXT DEFAULT 'F',
            banner_type TEXT DEFAULT 'all',
            stats_json  TEXT DEFAULT '{}',
            created_at  TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS gacha_user_state (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
            crystals        INTEGER DEFAULT 1600,
            pity_4_star     INTEGER DEFAULT 0,
            pity_5_star     INTEGER DEFAULT 0,
            total_pulls     INTEGER DEFAULT 0,
            updated_at      TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS gacha_pulls_history (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            banner_id       INTEGER REFERENCES gacha_banners(id) ON DELETE SET NULL,
            item_id         INTEGER REFERENCES gacha_items(id) ON DELETE SET NULL,
            item_name       TEXT NOT NULL,
            item_type       TEXT NOT NULL,
            rarity          INTEGER NOT NULL,
            created_at      TEXT DEFAULT (datetime('now'))
        );

        -- Insert default LLM config if none exists
        INSERT OR IGNORE INTO llm_config (id, provider, model, temperature, max_tokens)
        SELECT 1, 'openrouter', 'deepseek/deepseek-v4-flash-0731', 0.85, 4096
        WHERE NOT EXISTS (SELECT 1 FROM llm_config WHERE id = 1);
    """)


async def _migra_partidas_con_protagonista(db: aiosqlite.Connection):
    """Convierte cada conversación en una partida con su protagonista dentro.

    Sustituye conversations.character_id por los campos del protagonista y
    engancha lore_notes a la partida. Los personajes sin conversación generan
    una partida, para no perder datos.
    """
    async with db.execute("PRAGMA table_info(conversations)") as cur:
        columnas = {fila[1] for fila in await cur.fetchall()}
    if not columnas or "character_id" not in columnas:
        return

    # lore_notes gana conversation_id y se rellena antes de tocar conversations.
    async with db.execute("PRAGMA table_info(lore_notes)") as cur:
        columnas_notas = {fila[1] for fila in await cur.fetchall()}
    if columnas_notas and "conversation_id" not in columnas_notas:
        await db.execute(
            "ALTER TABLE lore_notes ADD COLUMN conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE"
        )
    if columnas_notas:
        await db.execute(
            """
            UPDATE lore_notes
               SET conversation_id = (
                   SELECT c.id FROM conversations c WHERE c.character_id = lore_notes.character_id LIMIT 1
               )
             WHERE conversation_id IS NULL AND character_id IS NOT NULL
            """
        )

    # Reconstruir conversations sin character_id. Sin desactivar las claves
    # foráneas, DROP TABLE borraría en cascada mensajes y fichas.
    await db.commit()
    await db.execute("PRAGMA foreign_keys=OFF")
    async with db.execute("PRAGMA foreign_keys") as cur:
        (fk_activas,) = await cur.fetchone()
    if fk_activas:
        raise RuntimeError(
            "No se pudieron desactivar las claves foráneas; se aborta la migración de partidas para no perder datos."
        )

    await db.execute(
        """
        CREATE TABLE conversations_partidas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            world_id INTEGER REFERENCES worlds(id) ON DELETE SET NULL,
            title TEXT DEFAULT 'Nueva aventura',
            protagonist_name TEXT DEFAULT '',
            protagonist_description TEXT DEFAULT '',
            protagonist_avatar TEXT DEFAULT '',
            protagonist_background_url TEXT DEFAULT '',
            system_prompt TEXT DEFAULT '',
            opening_message TEXT DEFAULT '',
            created_at TEXT DEFAULT (datetime('now'))
        )
        """
    )
    await db.execute(
        """
        INSERT INTO conversations_partidas
            (id, world_id, title, protagonist_name, protagonist_description,
             protagonist_avatar, protagonist_background_url, system_prompt,
             opening_message, created_at)
        SELECT c.id, c.world_id, c.title,
               COALESCE(NULLIF(ch.name, ''), 'Protagonista'), COALESCE(ch.description, ''),
               COALESCE(ch.avatar_path, ''), COALESCE(ch.background_url, ''),
               COALESCE(ch.system_prompt, ''), COALESCE(ch.opening_message, ''),
               c.created_at
          FROM conversations c
          LEFT JOIN characters ch ON ch.id = c.character_id
        """
    )
    await db.execute(
        """
        INSERT INTO conversations_partidas
            (world_id, title, protagonist_name, protagonist_description,
             protagonist_avatar, protagonist_background_url, system_prompt, opening_message)
        SELECT ch.world_id, ch.name, ch.name, COALESCE(ch.description, ''),
               COALESCE(ch.avatar_path, ''), COALESCE(ch.background_url, ''),
               COALESCE(ch.system_prompt, ''), COALESCE(ch.opening_message, '')
          FROM characters ch
         WHERE NOT EXISTS (SELECT 1 FROM conversations c WHERE c.character_id = ch.id)
        """
    )
    await db.execute("DROP TABLE conversations")
    await db.execute("ALTER TABLE conversations_partidas RENAME TO conversations")
    await db.execute("PRAGMA foreign_keys=ON")


async def run_migrations(db: aiosqlite.Connection):
    """Executes safe dynamic migrations on existing tables."""
    await _migra_partidas_con_protagonista(db)
    # Migrar gacha_items si tiene restricción antigua rarity IN (3, 4, 5)
    async with db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='gacha_items'") as cur:
        row = await cur.fetchone()
        if row and "rarity IN (3, 4, 5)" in row[0]:
            await db.execute("ALTER TABLE gacha_items RENAME TO gacha_items_old")
            await db.execute("""
                CREATE TABLE gacha_items (
                    id          INTEGER PRIMARY KEY AUTOINCREMENT,
                    name        TEXT NOT NULL,
                    type        TEXT NOT NULL CHECK(type IN ('character', 'weapon', 'skill', 'item', 'armor')),
                    rarity      INTEGER NOT NULL CHECK(rarity BETWEEN 1 AND 5),
                    element     TEXT DEFAULT 'Neutral',
                    description TEXT DEFAULT '',
                    avatar_url  TEXT DEFAULT '',
                    rank        TEXT DEFAULT 'F',
                    banner_type TEXT DEFAULT 'all',
                    stats_json  TEXT DEFAULT '{}',
                    created_at  TEXT DEFAULT (datetime('now'))
                )
            """)
            await db.execute("INSERT INTO gacha_items SELECT * FROM gacha_items_old")
            await db.execute("DROP TABLE gacha_items_old")

    # Migraciones dinámicas seguras para bases de datos existentes
    async with db.execute("PRAGMA table_info(worlds)") as cursor:
        cols = [row[1] for row in await cursor.fetchall()]
        if "has_gacha" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN has_gacha INTEGER DEFAULT 0")
        if "gacha_rates_json" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN gacha_rates_json TEXT DEFAULT '{}'")
        if "world_type" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN world_type TEXT DEFAULT 'story_chat'")
        if "tone" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN tone TEXT DEFAULT ''")
        if "visual_style" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN visual_style TEXT DEFAULT ''")
        if "protagonist_name" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN protagonist_name TEXT DEFAULT ''")
        if "protagonist_description" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN protagonist_description TEXT DEFAULT ''")
        if "opening_message" not in cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN opening_message TEXT DEFAULT ''")

    async with db.execute("PRAGMA table_info(characters)") as cursor:
        cols = [row[1] for row in await cursor.fetchall()]
        if "world_id" not in cols:
            await db.execute("ALTER TABLE characters ADD COLUMN world_id INTEGER REFERENCES worlds(id) ON DELETE SET NULL")

    async with db.execute("PRAGMA table_info(conversations)") as cursor:
        cols = [row[1] for row in await cursor.fetchall()]
        if "world_id" not in cols:
            await db.execute("ALTER TABLE conversations ADD COLUMN world_id INTEGER REFERENCES worlds(id) ON DELETE SET NULL")

    async with db.execute("PRAGMA table_info(cast_members)") as cursor:
        cols = [row[1] for row in await cursor.fetchall()]
        if "affinity" not in cols:
            await db.execute("ALTER TABLE cast_members ADD COLUMN affinity INTEGER DEFAULT 0")
        if "origin_world_cast_id" not in cols:
            await db.execute("ALTER TABLE cast_members ADD COLUMN origin_world_cast_id INTEGER REFERENCES world_cast(id) ON DELETE SET NULL")
        if "relationship" not in cols:
            await db.execute("ALTER TABLE cast_members ADD COLUMN relationship TEXT DEFAULT ''")
        if "track_affinity" not in cols:
            await db.execute("ALTER TABLE cast_members ADD COLUMN track_affinity INTEGER DEFAULT 1")
        if "is_deceased" not in cols:
            await db.execute("ALTER TABLE cast_members ADD COLUMN is_deceased INTEGER DEFAULT 0")

    async with db.execute("PRAGMA table_info(lore_notes)") as cursor:
        table_info = await cursor.fetchall()
        cols = [row[1] for row in table_info]
        if "category" not in cols:
            await db.execute("ALTER TABLE lore_notes ADD COLUMN category TEXT DEFAULT 'general'")
        if "entity_name" not in cols:
            await db.execute("ALTER TABLE lore_notes ADD COLUMN entity_name TEXT DEFAULT ''")
        if "world_id" not in cols:
            await db.execute("ALTER TABLE lore_notes ADD COLUMN world_id INTEGER REFERENCES worlds(id) ON DELETE CASCADE")

        char_col = next((r for r in table_info if r[1] == "character_id"), None)
        if char_col and char_col[3] == 1:
            # character_id was NOT NULL; recreate table to allow nullable character_id for world-level notes
            await db.execute("""
                CREATE TABLE lore_notes_migrated (
                    id           INTEGER PRIMARY KEY AUTOINCREMENT,
                    character_id INTEGER REFERENCES characters(id) ON DELETE CASCADE,
                    world_id     INTEGER REFERENCES worlds(id) ON DELETE CASCADE,
                    title        TEXT NOT NULL DEFAULT 'Nota',
                    content      TEXT NOT NULL DEFAULT '',
                    category     TEXT DEFAULT 'general',
                    entity_name  TEXT DEFAULT '',
                    is_active    INTEGER NOT NULL DEFAULT 1,
                    sort_order   INTEGER NOT NULL DEFAULT 0,
                    created_at   TEXT DEFAULT (datetime('now'))
                )
            """)
            await db.execute("""
                INSERT INTO lore_notes_migrated (id, character_id, world_id, title, content, category, entity_name, is_active, sort_order, created_at)
                SELECT id, character_id, world_id, title, content, category, entity_name, is_active, sort_order, created_at FROM lore_notes
            """)
            await db.execute("DROP TABLE lore_notes")
            await db.execute("ALTER TABLE lore_notes_migrated RENAME TO lore_notes")

    # Migración de tabla character_equipment si no existe
    async with db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='character_equipment'") as cur:
        if not await cur.fetchone():
            await db.execute("""
                CREATE TABLE character_equipment (
                    id              INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                    slot            TEXT NOT NULL,
                    item_name       TEXT NOT NULL,
                    item_rank       TEXT DEFAULT 'F',
                    item_rarity     INTEGER DEFAULT 1,
                    item_element    TEXT DEFAULT 'Neutral',
                    item_data_json  TEXT DEFAULT '{}',
                    equipped_at     TEXT DEFAULT (datetime('now')),
                    UNIQUE(conversation_id, slot)
                )
            """)

    # Migración: añadir tracker_config_json a worlds si no existe
    async with db.execute("PRAGMA table_info(worlds)") as cursor:
        world_cols = [row[1] for row in await cursor.fetchall()]
        if "tracker_config_json" not in world_cols:
            await db.execute("ALTER TABLE worlds ADD COLUMN tracker_config_json TEXT DEFAULT '{}'")

    # Migración: crear conversation_tracker_state si no existe
    async with db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='conversation_tracker_state'") as cur:
        if not await cur.fetchone():
            await db.execute("""
                CREATE TABLE conversation_tracker_state (
                    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id     INTEGER NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
                    economy_amount      INTEGER DEFAULT 0,
                    faction_state_json  TEXT DEFAULT '{}',
                    player_rank         TEXT DEFAULT '',
                    player_faction      TEXT DEFAULT '',
                    player_affiliation  TEXT DEFAULT '',
                    active_quest        TEXT DEFAULT '',
                    active_quest_json   TEXT DEFAULT '{}',
                    active_subobjective TEXT DEFAULT '',
                    threat_level        TEXT DEFAULT '',
                    survival_json       TEXT DEFAULT '{}',
                    reputation_label    TEXT DEFAULT '',
                    reputation_level    INTEGER DEFAULT 1,
                    world_entities_json TEXT DEFAULT '{}',
                    custom_metric_value TEXT DEFAULT '',
                    agenda_json         TEXT DEFAULT '[]',
                    updated_at          TEXT DEFAULT (datetime('now'))
                )
            """)
        else:
            async with db.execute("PRAGMA table_info(conversation_tracker_state)") as p_cur:
                state_cols = [row[1] for row in await p_cur.fetchall()]
                if "active_quest_json" not in state_cols:
                    await db.execute("ALTER TABLE conversation_tracker_state ADD COLUMN active_quest_json TEXT DEFAULT '{}'")
                if "agenda_json" not in state_cols:
                    await db.execute("ALTER TABLE conversation_tracker_state ADD COLUMN agenda_json TEXT DEFAULT '[]'")


async def init_db():
    """Initialize the database schema and run migrations.

    The database starts empty by design: no demo worlds, characters or media
    are bundled. Users create their own content from scratch.
    """
    async with aiosqlite.connect(DATABASE_PATH, timeout=30.0) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA busy_timeout = 30000;")
        await create_tables(db)
        await run_migrations(db)
        await db.commit()
