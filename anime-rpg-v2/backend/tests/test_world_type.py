"""Tarea 1 del plan creador-mundo-ia: tipo de mundo (story_chat | visual_novel)."""
import asyncio
import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, BACKEND)

import aiosqlite  # noqa: E402
from pydantic import ValidationError  # noqa: E402
from models import WorldCreate, WorldOut  # noqa: E402
from db.schema import create_tables, run_migrations  # noqa: E402


class TipoDeMundoEnModeloTest(unittest.TestCase):
    def test_por_defecto_es_historia_por_chat(self):
        self.assertEqual(WorldCreate(name="Aethelgard").world_type, "story_chat")

    def test_acepta_novela_visual(self):
        mundo = WorldCreate(name="Academia", world_type="visual_novel")
        self.assertEqual(mundo.world_type, "visual_novel")

    def test_rechaza_un_tipo_desconocido(self):
        with self.assertRaises(ValidationError):
            WorldCreate(name="Academia", world_type="rpg_de_mesa")

    def test_salida_sin_campo_se_lee_como_historia_por_chat(self):
        salida = WorldOut(
            id=1, name="x", description="", rules="", background_url="", created_at="2026-01-01",
        )
        self.assertEqual(salida.world_type, "story_chat")


class TipoDeMundoEnMigracionTest(unittest.TestCase):
    def test_base_antigua_gana_la_columna_con_valor_por_defecto(self):
        asyncio.run(self._migra_base_antigua())

    async def _migra_base_antigua(self):
        async with aiosqlite.connect(":memory:") as db:
            # Tabla worlds de antes de esta tarea: sin world_type.
            await db.execute(
                "CREATE TABLE worlds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)"
            )
            await db.execute("INSERT INTO worlds (name) VALUES ('Antiguo')")
            await create_tables(db)  # CREATE IF NOT EXISTS: worlds no cambia aquí
            await run_migrations(db)

            async with db.execute("PRAGMA table_info(worlds)") as cur:
                columnas = [fila[1] for fila in await cur.fetchall()]
            self.assertIn("world_type", columnas)

            async with db.execute("SELECT world_type FROM worlds WHERE name = 'Antiguo'") as cur:
                (valor,) = await cur.fetchone()
            self.assertEqual(valor, "story_chat")

    def test_migrar_dos_veces_no_falla(self):
        asyncio.run(self._migra_dos_veces())

    async def _migra_dos_veces(self):
        async with aiosqlite.connect(":memory:") as db:
            await db.execute(
                "CREATE TABLE worlds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)"
            )
            await create_tables(db)
            await run_migrations(db)
            await run_migrations(db)  # segunda pasada: no debe intentar añadir la columna otra vez


class TipoDeMundoEnEndpointTest(unittest.TestCase):
    def test_crear_mundo_guarda_y_devuelve_el_tipo(self):
        asyncio.run(self._crea_mundo())

    async def _crea_mundo(self):
        from routers.worlds import create_world

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            creado = await create_world(
                WorldCreate(name="Academia", world_type="visual_novel"), db
            )
            self.assertEqual(creado["world_type"], "visual_novel")

            por_defecto = await create_world(WorldCreate(name="Sin tipo"), db)
            self.assertEqual(por_defecto["world_type"], "story_chat")


class TonoYEstiloVisualTest(unittest.TestCase):
    def test_modelo_acepta_tono_y_estilo_con_valor_por_defecto_vacio(self):
        mundo = WorldCreate(name="Academia", tone="Épico", visual_style="Gótico")
        self.assertEqual(mundo.tone, "Épico")
        self.assertEqual(mundo.visual_style, "Gótico")
        self.assertEqual(WorldCreate(name="Sin nada").tone, "")
        self.assertEqual(WorldCreate(name="Sin nada").visual_style, "")

    def test_crear_mundo_guarda_tono_y_estilo(self):
        asyncio.run(self._crea_con_tono())

    async def _crea_con_tono(self):
        from routers.worlds import create_world

        async with aiosqlite.connect(":memory:") as db:
            db.row_factory = aiosqlite.Row
            await create_tables(db)
            await run_migrations(db)
            creado = await create_world(
                WorldCreate(name="Academia", tone="Épico", visual_style="Gótico"), db
            )
            self.assertEqual(creado["tone"], "Épico")
            self.assertEqual(creado["visual_style"], "Gótico")

    def test_base_antigua_gana_tono_y_estilo(self):
        asyncio.run(self._migra_tono())

    async def _migra_tono(self):
        async with aiosqlite.connect(":memory:") as db:
            await db.execute(
                "CREATE TABLE worlds (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL)"
            )
            await db.execute("INSERT INTO worlds (name) VALUES ('Antiguo')")
            await create_tables(db)
            await run_migrations(db)
            async with db.execute("PRAGMA table_info(worlds)") as cur:
                columnas = [fila[1] for fila in await cur.fetchall()]
            self.assertIn("tone", columnas)
            self.assertIn("visual_style", columnas)
            async with db.execute("SELECT tone, visual_style FROM worlds WHERE name = 'Antiguo'") as cur:
                tono, estilo = await cur.fetchone()
            self.assertEqual(tono, "")
            self.assertEqual(estilo, "")


if __name__ == "__main__":
    unittest.main()
