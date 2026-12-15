"""Pruebas de regresión para recencia de lore, prompt compacto y detección de elenco."""
import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, BACKEND)

from services.prompt_builder import build_system_prompt, select_relevant_lore_notes  # noqa: E402
from services.world_entries import detect_present_cast  # noqa: E402


class RecenciaDeLoreTest(unittest.TestCase):
    def test_notas_con_id_alto_priorizan_las_mas_recientes(self):
        notas = [
            {
                "id": 1500 + i,
                "title": f"Evento {i}",
                "content": f"Detalle del evento {i}",
                "category": "location",
                "entity_name": f"Lugar {i}",
                "is_active": 1,
                "sort_order": 0,
            }
            for i in range(10)
        ]

        elegidas = select_relevant_lore_notes(
            notas,
            query_context="Continuar",
            user_message="Continuar",
            max_locations=3,
        )
        ids_elegidos = [n["id"] for n in elegidas["locations"]]
        self.assertEqual(ids_elegidos, [1509, 1508, 1507])


class PromptCompactoTest(unittest.TestCase):
    def test_modo_compacto_recorta_instrucciones_y_conserva_contexto(self):
        cast = [{"name": "Frieren", "role": "Maga", "description": "Elfa milenaria", "affinity": 10}]
        lore = [{"id": 1600, "title": "Sótano oculto", "content": "Hay una cama debajo.", "category": "location", "entity_name": "Sótano", "is_active": 1}]

        largo = build_system_prompt("", lore, cast, protagonist_name="Sergio", compact=False)
        corto = build_system_prompt("", lore, cast, protagonist_name="Sergio", compact=True)

        self.assertLess(len(corto), len(largo) * 0.45)
        self.assertIn("Frieren", corto)
        self.assertIn("Hay una cama debajo.", corto)


class DeteccionDeElencoTest(unittest.TestCase):
    def test_detecta_etiquetas_emoji_y_arroba(self):
        hist_emoji = [{"role": "assistant", "content": '💬 Fern | "Buenos días."\n💬 Stark | "Hola."'}]
        hist_arroba = [{"role": "assistant", "content": '@Narrador: Avanza.\n@Fern: "Buenos días."\n@Übel: "Qué curioso."'}]

        self.assertEqual(detect_present_cast(hist_emoji), ["Fern", "Stark"])
        self.assertEqual(detect_present_cast(hist_arroba), ["Fern", "Übel"])


if __name__ == "__main__":
    unittest.main()
