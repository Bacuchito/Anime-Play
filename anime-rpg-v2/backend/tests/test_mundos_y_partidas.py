"""Fase 1 de tasks/mundos-y-partidas.md: los personajes dejan de existir, cada
conversación pasa a ser una partida con su protagonista dentro."""
import asyncio
import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, BACKEND)

import aiosqlite  # noqa: E402
from db.schema import create_tables, run_migrations  # noqa: E402

ESQUEMA_ANTIGUO = """
CREATE TABLE worlds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
CREATE TABLE characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    world_id INTEGER REFERENCES worlds(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    avatar_path TEXT DEFAULT '',
    background_url TEXT DEFAULT '',
    system_prompt TEXT DEFAULT '',
    opening_message TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    world_id INTEGER REFERENCES worlds(id) ON DELETE SET NULL,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    title TEXT DEFAULT 'Nueva aventura',
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE character_sheets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
    tier TEXT DEFAULT 'Beginner'
);
CREATE TABLE lore_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER REFERENCES characters(id) ON DELETE CASCADE,
    world_id INTEGER REFERENCES worlds(id) ON DELETE CASCADE,
    title TEXT DEFAULT 'Nota',
    content TEXT DEFAULT '',
    category TEXT DEFAULT 'general',
    entity_name TEXT DEFAULT '',
    is_active INTEGER DEFAULT 1,
    sort_order INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);
"""


async def _prepara_base_antigua(db):
    await db.executescript(ESQUEMA_ANTIGUO)
    await db.execute("INSERT INTO worlds (id, name) VALUES (1, 'Academia')")
    await db.execute(
        "INSERT INTO characters (id, world_id, name, description, avatar_path, background_url, system_prompt, opening_message)"
        " VALUES (1, 1, 'Shin Ayun', 'El protagonista', 'shin.png', 'fondo.png', 'Eres Shin.', 'Te despiertas.')"
    )
    # Personaje sin partida: no se puede perder.
    await db.execute("INSERT INTO characters (id, world_id, name) VALUES (2, 1, 'Huérfano')")
    await db.execute("INSERT INTO conversations (id, world_id, character_id, title) VALUES (1, 1, 1, 'Partida uno')")
    await db.execute("INSERT INTO messages (conversation_id, role, content) VALUES (1, 'user', 'Hola')")
    await db.execute("INSERT INTO character_sheets (conversation_id, tier) VALUES (1, 'Beginner')")
    await db.execute(
        "INSERT INTO lore_notes (character_id, world_id, title, content, entity_name) VALUES (1, 1, 'Lyra', 'Compañera', 'Lyra')"
    )


class MigracionAMundosYPartidasTest(unittest.TestCase):
    def test_la_partida_hereda_el_protagonista(self):
        asyncio.run(self._migra())

    async def _migra(self):
        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await _prepara_base_antigua(db)
            await create_tables(db)
            await run_migrations(db)

            async with db.execute("SELECT * FROM conversations WHERE id = 1") as cur:
                partida = dict(await cur.fetchone())
            self.assertEqual(partida["protagonist_name"], "Shin Ayun")
            self.assertEqual(partida["protagonist_description"], "El protagonista")
            self.assertEqual(partida["protagonist_avatar"], "shin.png")
            self.assertEqual(partida["protagonist_background_url"], "fondo.png")
            self.assertEqual(partida["system_prompt"], "Eres Shin.")
            self.assertEqual(partida["opening_message"], "Te despiertas.")
            self.assertEqual(partida["title"], "Partida uno")
            self.assertNotIn("character_id", partida)

    def test_se_puede_crear_una_partida_sin_personaje(self):
        asyncio.run(self._crea_sin_personaje())

    async def _crea_sin_personaje(self):
        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await _prepara_base_antigua(db)
            await create_tables(db)
            await run_migrations(db)
            await db.execute(
                "INSERT INTO conversations (world_id, title, protagonist_name) VALUES (1, 'Otra', 'Nadie')"
            )
            await db.commit()
            async with db.execute("SELECT COUNT(*) FROM conversations WHERE title = 'Otra'") as cur:
                (n,) = await cur.fetchone()
            self.assertEqual(n, 1)

    def test_el_personaje_sin_partida_gana_una(self):
        asyncio.run(self._huerfano())

    async def _huerfano(self):
        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await _prepara_base_antigua(db)
            await create_tables(db)
            await run_migrations(db)
            async with db.execute(
                "SELECT id, protagonist_name FROM conversations WHERE protagonist_name = 'Huérfano'"
            ) as cur:
                filas = await cur.fetchall()
            self.assertEqual(len(filas), 1)

    def test_no_se_pierden_mensajes_ni_fichas(self):
        asyncio.run(self._conserva())

    async def _conserva(self):
        async with aiosqlite.connect(":memory:") as db:
            await _prepara_base_antigua(db)
            await create_tables(db)
            await run_migrations(db)
            async with db.execute("SELECT COUNT(*) FROM messages WHERE conversation_id = 1") as cur:
                (mensajes,) = await cur.fetchone()
            async with db.execute("SELECT COUNT(*) FROM character_sheets WHERE conversation_id = 1") as cur:
                (fichas,) = await cur.fetchone()
            self.assertEqual(mensajes, 1)
            self.assertEqual(fichas, 1)

    def test_las_notas_cuelgan_de_la_partida(self):
        asyncio.run(self._notas())

    async def _notas(self):
        async with aiosqlite.connect(":memory:") as db:
            await _prepara_base_antigua(db)
            await create_tables(db)
            await run_migrations(db)
            async with db.execute("SELECT conversation_id FROM lore_notes WHERE entity_name = 'Lyra'") as cur:
                (conversacion,) = await cur.fetchone()
            self.assertEqual(conversacion, 1)

    def test_migrar_dos_veces_no_falla(self):
        asyncio.run(self._dos_veces())

    async def _dos_veces(self):
        async with aiosqlite.connect(":memory:") as db:
            await _prepara_base_antigua(db)
            await create_tables(db)
            await run_migrations(db)
            await run_migrations(db)

    def test_partida_con_personaje_borrado_recibe_nombre_por_defecto(self):
        asyncio.run(self._personaje_borrado())

    async def _personaje_borrado(self):
        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await _prepara_base_antigua(db)
            # Partida que apunta a un personaje que ya no existe.
            await db.execute("INSERT INTO conversations (world_id, character_id, title) VALUES (1, 99, 'Huérfana')")
            await create_tables(db)
            await run_migrations(db)
            async with db.execute("SELECT protagonist_name FROM conversations WHERE title = 'Huérfana'") as cur:
                (nombre,) = await cur.fetchone()
            self.assertEqual(nombre, "Protagonista")


class CrearPartidaTest(unittest.TestCase):
    def test_crear_partida_solo_con_protagonista(self):
        asyncio.run(self._crea_sin_personaje())

    async def _crea_sin_personaje(self):
        from models import ConversationCreate
        from routers.conversations import create_conversation

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            await db.execute("INSERT INTO worlds (name) VALUES ('Academia')")
            await db.commit()

            partida = await create_conversation(
                ConversationCreate(
                    world_id=1, title="Uno", protagonist_name="Kira", opening_message="Amanece."
                ),
                db,
            )
            self.assertEqual(partida["protagonist_name"], "Kira")
            self.assertIsNone(partida["character_id"])
            async with db.execute(
                "SELECT role, content FROM messages WHERE conversation_id = ?", (partida["id"],)
            ) as cur:
                mensaje = await cur.fetchone()
            self.assertEqual(mensaje["role"], "assistant")
            self.assertEqual(mensaje["content"], "Amanece.")

    def test_cliente_antiguo_con_character_id_copia_sus_datos(self):
        asyncio.run(self._puente())

    async def _puente(self):
        from models import ConversationCreate
        from routers.conversations import create_conversation

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            await db.execute("INSERT INTO worlds (name) VALUES ('Academia')")
            await db.execute(
                "INSERT INTO characters (world_id, name, description) VALUES (1, 'Shin', 'El protagonista')"
            )
            await db.commit()

            partida = await create_conversation(
                ConversationCreate(world_id=1, title="Dos", character_id=1), db
            )
            self.assertEqual(partida["protagonist_name"], "Shin")
            self.assertEqual(partida["protagonist_description"], "El protagonista")

    def test_partida_sin_protagonista_se_rechaza(self):
        asyncio.run(self._rechaza())

    async def _rechaza(self):
        from fastapi import HTTPException
        from models import ConversationCreate
        from routers.conversations import create_conversation

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            with self.assertRaises(HTTPException) as ctx:
                await create_conversation(ConversationCreate(world_id=None, title="Vacía"), db)
            self.assertEqual(ctx.exception.status_code, 422)


class LorePorPartidaTest(unittest.TestCase):
    def test_crear_y_listar_notas_de_una_partida(self):
        asyncio.run(self._flujo())

    async def _flujo(self):
        from models import LoreNoteCreate
        from routers.lore import create_lore_for_conversation, create_lore_for_world, list_lore_by_conversation

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            await db.execute("INSERT INTO worlds (name) VALUES ('Academia')")
            await db.execute(
                "INSERT INTO conversations (world_id, title, protagonist_name) VALUES (1, 'Uno', 'Kira')"
            )
            await db.commit()

            nota = await create_lore_for_conversation(
                1, LoreNoteCreate(title="Torre", content="Arde", category="location"), db
            )
            self.assertEqual(nota["conversation_id"], 1)
            self.assertEqual(nota["world_id"], 1)

            await create_lore_for_world(1, LoreNoteCreate(title="Reino", content="Llueve"), db)

            lista = await list_lore_by_conversation(1, None, db)
            self.assertEqual(sorted(n["title"] for n in lista), ["Reino", "Torre"])

    def test_partida_inexistente_responde_404(self):
        asyncio.run(self._sin_partida())

    async def _sin_partida(self):
        from fastapi import HTTPException
        from routers.lore import list_lore_by_conversation

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            with self.assertRaises(HTTPException) as ctx:
                await list_lore_by_conversation(99, None, db)
            self.assertEqual(ctx.exception.status_code, 404)


class SesionDeMundoTest(unittest.TestCase):
    def test_abrir_sesion_crea_partida_sin_personaje(self):
        asyncio.run(self._abre())

    async def _abre(self):
        from routers.worlds import open_session

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            await db.execute("INSERT INTO worlds (name, description) VALUES ('Academia', 'Magia')")
            await db.commit()

            res = await open_session(1, db)
            self.assertTrue(res["created"])

            async with db.execute(
                "SELECT world_id, protagonist_name FROM conversations WHERE id = ?",
                (res["conversation_id"],),
            ) as cur:
                fila = await cur.fetchone()
            self.assertEqual(fila["world_id"], 1)
            self.assertEqual(fila["protagonist_name"], "Narrador de Academia")

    def test_abrir_sesion_reutiliza_la_partida_existente(self):
        asyncio.run(self._reutiliza())

    async def _reutiliza(self):
        from routers.worlds import open_session

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            await db.execute("INSERT INTO worlds (name) VALUES ('Academia')")
            await db.execute(
                "INSERT INTO conversations (world_id, title, protagonist_name) VALUES (1, 'Uno', 'Kira')"
            )
            await db.commit()

            res = await open_session(1, db)
            self.assertFalse(res["created"])
            self.assertEqual(res["conversation_id"], 1)


class SourcebookTest(unittest.TestCase):
    def test_respeta_el_tope_de_caracteres(self):
        from services.prompt_builder import _pick_sourcebook

        notas = [
            {"id": 1, "title": "A", "content": "x" * 100, "sort_order": 0},
            {"id": 2, "title": "B", "content": "y" * 1900, "sort_order": 10},
            {"id": 3, "title": "C", "content": "z" * 200, "sort_order": 20},
        ]
        self.assertEqual([n["title"] for n in _pick_sourcebook(notas)], ["A", "B"])

    def test_va_aparte_del_lore_normal(self):
        from services.prompt_builder import select_relevant_lore_notes

        notas = [
            {"id": 1, "category": "sourcebook", "title": "S", "content": "s", "is_active": 1},
            {"id": 2, "category": "general", "title": "G", "content": "g", "is_active": 1},
        ]
        seleccion = select_relevant_lore_notes(notas)
        self.assertEqual([n["title"] for n in seleccion["sourcebook"]], ["S"])
        self.assertNotIn("S", [n["title"] for n in seleccion["general"]])

    def test_las_secciones_apagadas_no_entran(self):
        from services.prompt_builder import select_relevant_lore_notes

        notas = [
            {"id": 1, "category": "sourcebook", "title": "Activa", "content": "a", "is_active": 1},
            {"id": 2, "category": "sourcebook", "title": "Apagada", "content": "b", "is_active": 0},
        ]
        seleccion = select_relevant_lore_notes(notas)
        self.assertEqual([n["title"] for n in seleccion["sourcebook"]], ["Activa"])


if __name__ == "__main__":
    unittest.main()
