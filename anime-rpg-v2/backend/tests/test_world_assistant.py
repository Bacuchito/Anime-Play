"""Tarea 2 del plan creador-mundo-ia: turno del asistente de creación de mundos (LLM simulado)."""
import asyncio
import json
import os
import sys
import unittest

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, BACKEND)

from services.world_assistant import (  # noqa: E402
    AssistantOutputError,
    AssistantUnavailableError,
    parse_assistant_output,
    run_assistant_turn,
)

BORRADOR_VACIO = {
    "name": "",
    "description": "",
    "rules": "",
    "tone": "",
    "world_type": "story_chat",
    "visual_style": "",
    "image_prompt": "",
}

CONFIG = {
    "provider": "opencode-go",
    "model": "deepseek-v4.1-flash",
    "api_key": "",
    "base_url": "",
    "temperature": 0.7,
    "max_tokens": 800,
}


class ParseoDeLaRespuestaTest(unittest.TestCase):
    def test_json_valido_actualiza_solo_los_campos_recibidos(self):
        raw = json.dumps({
            "reply": "¿Qué tono quieres?",
            "draft": {"name": "Academia Arcana", "world_type": "visual_novel"},
        })
        respuesta, borrador = parse_assistant_output(raw, BORRADOR_VACIO)
        self.assertEqual(respuesta, "¿Qué tono quieres?")
        self.assertEqual(borrador["name"], "Academia Arcana")
        self.assertEqual(borrador["world_type"], "visual_novel")
        self.assertEqual(borrador["description"], "")

    def test_acepta_json_dentro_de_bloque_markdown(self):
        raw = "```json\n{\"reply\": \"Hola\", \"draft\": {}}\n```"
        respuesta, _ = parse_assistant_output(raw, BORRADOR_VACIO)
        self.assertEqual(respuesta, "Hola")

    def test_texto_sin_json_lanza_error_controlado(self):
        with self.assertRaises(AssistantOutputError):
            parse_assistant_output("No sé en qué puedo ayudarte", BORRADOR_VACIO)

    def test_json_roto_lanza_error_controlado(self):
        with self.assertRaises(AssistantOutputError):
            parse_assistant_output('{"reply": "x", "draft": {', BORRADOR_VACIO)

    def test_falta_reply_lanza_error_controlado(self):
        with self.assertRaises(AssistantOutputError):
            parse_assistant_output(json.dumps({"draft": {"name": "A"}}), BORRADOR_VACIO)

    def test_tipo_de_mundo_invalido_conserva_el_anterior(self):
        raw = json.dumps({"reply": "ok", "draft": {"world_type": "rpg_de_mesa"}})
        _, borrador = parse_assistant_output(raw, BORRADOR_VACIO)
        self.assertEqual(borrador["world_type"], "story_chat")

    def test_descarta_claves_que_no_son_del_borrador(self):
        raw = json.dumps({"reply": "ok", "draft": {"name": "A", "api_key": "secreto", "admin": True}})
        _, borrador = parse_assistant_output(raw, BORRADOR_VACIO)
        self.assertNotIn("api_key", borrador)
        self.assertNotIn("admin", borrador)

    def test_recorta_el_nombre_a_150_caracteres(self):
        raw = json.dumps({"reply": "ok", "draft": {"name": "x" * 400}})
        _, borrador = parse_assistant_output(raw, BORRADOR_VACIO)
        self.assertEqual(len(borrador["name"]), 150)


class TurnoDelAsistenteTest(unittest.TestCase):
    def test_pasa_historial_y_configuracion_al_modelo(self):
        capturado = {}

        async def llm_falso(**kwargs):
            capturado.update(kwargs)
            return json.dumps({"reply": "Vale", "draft": {"name": "Aethel"}})

        historial = [{"role": "user", "content": "Quiero un mundo de magia antigua"}]
        respuesta, borrador = asyncio.run(
            run_assistant_turn(CONFIG, historial, BORRADOR_VACIO, llm_call=llm_falso)
        )
        self.assertEqual(respuesta, "Vale")
        self.assertEqual(borrador["name"], "Aethel")
        self.assertEqual(capturado["provider"], "opencode-go")
        self.assertEqual(capturado["model"], "deepseek-v4.1-flash")
        self.assertEqual(capturado["messages"][0]["role"], "system")
        self.assertIn("Quiero un mundo de magia antigua", json.dumps(capturado["messages"], ensure_ascii=False))

    def test_limita_el_historial_a_los_ultimos_12_mensajes(self):
        capturado = {}

        async def llm_falso(**kwargs):
            capturado.update(kwargs)
            return json.dumps({"reply": "ok", "draft": {}})

        historial = [{"role": "user", "content": f"mensaje {i}"} for i in range(30)]
        asyncio.run(run_assistant_turn(CONFIG, historial, BORRADOR_VACIO, llm_call=llm_falso))
        conversacion = [m for m in capturado["messages"] if m["role"] != "system"]
        self.assertEqual(len(conversacion), 12)
        self.assertEqual(conversacion[-1]["content"], "mensaje 29")
        self.assertNotIn("mensaje 0", json.dumps(conversacion, ensure_ascii=False))

    def test_fallo_del_modelo_se_convierte_en_error_controlado(self):
        async def llm_roto(**kwargs):
            raise RuntimeError("timeout del proveedor")

        historial = [{"role": "user", "content": "hola"}]
        with self.assertRaises(AssistantUnavailableError):
            asyncio.run(run_assistant_turn(CONFIG, historial, BORRADOR_VACIO, llm_call=llm_roto))


if __name__ == "__main__":
    unittest.main()
