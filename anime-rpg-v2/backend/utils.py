"""
General utility functions for Anime RPG v2 backend.
"""
import re
import unicodedata
from typing import Any


def _safe_int(val: Any, default: int = 0) -> int:
    """Safely convert value or LLM output into an integer without throwing ValueError or TypeError."""
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return int(val)
    if isinstance(val, str):
        m = re.search(r"[-+]?\d+", val.strip())
        if m:
            try:
                return int(m.group(0))
            except ValueError:
                return default
    return default


def normalize_name(text: str) -> str:
    """Normalize names: lowercase, strip accents, and remove superfluous whitespace."""
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    stripped = "".join(c for c in nfkd if not unicodedata.combining(c))
    return stripped.lower().strip()


def is_duplicate_person(cand_name: str, target_name: str) -> bool:
    """
    Determine if cand_name and target_name refer to the same individual.
    Handles honorifics, titles, accents, and sub-name matches (e.g. 'Aurelia' vs 'Directora Aurelia von Rosenberg').
    Avoids false positives for different names that share sub-strings (e.g. 'Mia' vs 'Damian', 'Ana' vs 'Mariana').
    """
    c = normalize_name(cand_name)
    t = normalize_name(target_name)
    if not c or not t:
        return False
    if c == t:
        return True

    stop_words = {
        "profesor", "profesora", "lord", "lady", "don", "dona", "dona",
        "maestro", "maestra", "director", "directora", "el", "la", "los", "las",
        "de", "del", "von", "van", "san", "santa"
    }

    c_words = {w for w in re.findall(r"[a-z0-9]+", c) if w not in stop_words}
    t_words = {w for w in re.findall(r"[a-z0-9]+", t) if w not in stop_words}

    if not c_words or not t_words:
        return c == t

    # Prefer multi-character tokens to ignore stray single initials
    c_meaningful = {w for w in c_words if len(w) > 1} or c_words
    t_meaningful = {w for w in t_words if len(w) > 1} or t_words

    return c_meaningful.issubset(t_meaningful) or t_meaningful.issubset(c_meaningful)


def is_generic_npc_name(name: str) -> bool:
    """
    Check if an NPC name is a generic nameless mob, role, grunt, or situational description
    (e.g., 'Guardia Demoníaco', 'Soldado Raso', 'Elfo Descontento', 'Alquimista Demacrado', 'Esbirro de Malakor').
    Returns True for generic entities (which should NEVER be added to cast),
    Returns False for entities with actual individual proper names (e.g. 'Duriel', 'Reina Dia', 'Tariq, Alquimista de Fuego').
    """
    if not name:
        return True

    clean = normalize_name(name)
    words = [w for w in re.split(r'[^a-z0-9]+', clean) if w]
    if not words:
        return True

    articles = {'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas'}
    core_words = [w for w in words if w not in articles]
    if not core_words:
        return True

    # Minion / mob group formations (e.g. "Esbirro de Malakor", "Guardias de la Reina", "Tropas imperiales")
    minion_roots = {
        'esbirro', 'esbirros', 'guardia', 'guardias', 'soldado', 'soldados',
        'seguidor', 'seguidores', 'subordinado', 'subordinados', 'maton', 'matones',
        'sicario', 'sicarios', 'lacayo', 'lacayos', 'adepto', 'adeptos',
        'cultista', 'cultistas', 'siervo', 'siervos', 'tropas', 'tropa', 'ejercito'
    }
    if core_words[0] in minion_roots and len(core_words) > 1 and core_words[1] in {'de', 'del', 'para'}:
        return True

    # Starters that are NEVER individual proper names in fantasy/anime RPG:
    # (e.g., "Guardia ...", "Soldado ...", "Aldeano ...", "Elfo ...", "Joven ...", "Alquimista ...", "Desertor ...")
    generic_starters = {
        'guardia', 'guardias', 'soldado', 'soldados', 'aldeano', 'aldeanos', 'aldeana',
        'campesino', 'campesinos', 'campesina', 'posadero', 'posadera', 'tabernero',
        'tabernera', 'mercader', 'mercaderes', 'comerciante', 'tendero', 'tendera',
        'anciano', 'anciana', 'ancianos', 'joven', 'jovenes', 'chico', 'chica', 'chicos',
        'nino', 'nina', 'bandido', 'bandidos', 'ladron', 'ladrones', 'ladrona',
        'asaltante', 'asaltantes', 'desertor', 'desertores', 'esbirro', 'esbirros',
        'maton', 'matones', 'sicario', 'sicarios', 'centinela', 'centinelas',
        'vigilante', 'vigilantes', 'portero', 'porteros', 'inspector', 'inspectores',
        'alquimista', 'alquimistas', 'cliente', 'clientes', 'viajero', 'viajeros',
        'viajera', 'recluta', 'reclutas', 'novato', 'novatos', 'guardaespaldas',
        'monstruo', 'monstruos', 'bestia', 'bestias', 'criatura', 'criaturas',
        'lobo', 'lobos', 'goblin', 'goblins', 'esqueleto', 'esqueletos',
        'zombi', 'zombis', 'zombie', 'zombies', 'slime', 'slimes', 'fantasma',
        'espectro', 'golem', 'dragon', 'vampiro', 'demonio', 'demonios', 'demonia',
        'orco', 'orcos', 'enano', 'enanos', 'enana', 'elfo', 'elfos', 'elfa', 'elfas',
        'humano', 'humanos', 'humana', 'voz', 'voces', 'narrador', 'sombra', 'sombras',
        'figura', 'presencia', 'desconocido', 'desconocida', 'extrano', 'extrana',
        'forastero', 'forastera', 'enemigo', 'oponente', 'rival'
    }

    first_w = core_words[0]
    if first_w in generic_starters:
        return True

    # Generic role / profession / mob vocabulary for any other combinations
    generic_vocab = {
        'guardia', 'soldado', 'posadero', 'posadera', 'tabernero', 'tabernera',
        'mercader', 'comerciante', 'tendero', 'anciano', 'anciana', 'bandido',
        'asaltante', 'desertor', 'ladron', 'ladrona', 'alquimista', 'cliente',
        'desconocido', 'desconocida', 'voz', 'narrador', 'inspector',
        'aldeano', 'aldeana', 'campesino', 'campesina', 'viajero', 'viajera',
        'recluta', 'novato', 'centinela', 'portero', 'vigilante', 'oficial',
        'maton', 'esbirro', 'sicario', 'mercenario', 'guardaespaldas', 'capataz',
        'caballero', 'mago', 'brujo', 'hechicero', 'nigromante', 'sacerdote',
        'cultista', 'guerrero', 'arquero', 'espadachin', 'cazador', 'asesino',
        'peon', 'lacayo', 'sirviente', 'esclavo', 'prisionero', 'rehen',
        'elfo', 'elfa', 'demonio', 'demonia', 'orco', 'enano', 'enana', 'humano', 'humana',
        'monstruo', 'bestia', 'criatura', 'lobo', 'goblin', 'esqueleto', 'zombi', 'zombie', 'slime',
        'hombre', 'mujer', 'chico', 'chica', 'nino', 'nina', 'joven', 'senor', 'senora',
        'extrano', 'extrana', 'forastero', 'forastera', 'enemigo', 'rival', 'oponente',
        'demoniaco', 'demoniaca', 'elfico', 'elfica', 'salvaje', 'descontento', 'descontenta',
        'demacrado', 'demacrada', 'misterioso', 'misteriosa', 'siniestro', 'siniestra',
        'oscuro', 'oscura', 'raso', 'rasa', 'pesado', 'ligero', 'armado', 'renegado',
        'imperial', 'real', 'fronterizo', 'agresivo', 'muerto', 'herido', 'callejero',
        'asustado', 'asustada', 'furioso', 'furiosa', 'valiente', 'cobarde', 'corrupto',
        'convoy', 'puerta', 'puesto', 'torre', 'muralla', 'cueva', 'posada', 'taberna',
        'camino', 'bosque', 'caravana', 'calle', 'hacha', 'espada', 'arco', 'lanza', 'escudo'
    }

    stop = {'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'en', 'por', 'con', 'sin', 'y', 'o'}
    meaningful = [w for w in words if w not in stop and not w.isdigit()]
    if not meaningful:
        return True

    if all(w in generic_vocab for w in meaningful):
        return True

    return False
