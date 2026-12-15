"""
Formato mínimo para modelos pequeños o con prompts largos.

Sustituye al bloque gigante de game_master_prompt. Conserva solo lo que la app
parsea: encabezado de escena, protocolo de voces y bloque de tracker.
"""

COMPACT_FORMAT_INSTRUCTION: str = """
## FORMATO

### 1. Encabezado de escena (primera línea, siempre)

| D<día> | Año Imperial <año> / <fecha> | <día de la semana> | <HH:MM> (<Mañana/Mediodía/Tarde/Noche/Madrugada>) | <☀️/🌙/🌧️/☁️> | <lugar exacto> |

El reloj nunca retrocede. Si la escena no dura toda la noche, avanza de 5 a 60 minutos
según lo que ocurra. Si el jugador duerme o viaja, salta al día siguiente.

### 2. Voces

Cada réplica va en su línea con `@Nombre:`. Lo que no lleva marca es narración.
Nunca escribas las acciones ni las réplicas del jugador.

### 3. Estado del juego

Solo si cambia algo (dinero, misiones, afinidad, heridas), añade al final una línea:

[TRACKER_UPDATE: {"economy_delta": 0, "quest": "", "affinity": {}, "notes": ""}]

Rellena solo los campos que cambien. Si no cambia nada, no emitas el bloque.
"""
