"""
Context Detector - Heuristics and regex detection for user message contexts,
including solitude, combat, erotic, step-by-step actions, and history sanitization.
"""
import re
from typing import Optional


def is_explicit_social_action(msg_low: str) -> bool:
    """Detects whether the user message indicates an explicit social interaction."""
    if any(q in msg_low for q in ['"', '«', '“', '”', 'hola', 'buenas', 'hey', 'oigan', 'ustedes']):
        return True
    clean_text = re.sub(r"\*.*?\*", "", msg_low)
    if '?' in clean_text or '¿' in clean_text:
        return True
    social_terms = [
        r"\bcontra\b", r"\bversus\b", r"\bvs\b", r"\bpega\b", r"\bpegar\b",
        r"\bchica[s]?\b", r"\bchico[s]?\b", r"\balumno[s]?\b", r"\bestudiante[s]?\b",
        r"\bcompañer[ao][s]?\b", r"\bprofesor[a]?\b", r"\bmaestr[ao]\b", r"\brival[es]?\b",
        r"\bhabl[oóar]\b", r"\bpregunt[oóar]\b", r"\bsalud[oóar]\b", r"\bconduc[eir]\b",
        r"\bconvers[oóar]\b", r"\bcharl[oóar]\b", r"\bpractic[oóar] con\b", r"\bluch[oóar] con\b",
        r"\bpelear con\b", r"\bsparring\b", r"\bcombate con\b", r"\bveo a\b", r"\bveo que\b",
        r"\bobservo a\b", r"\bcon ustedes\b", r"\bustedes\b", r"\bellas?\b", r"\bellos?\b",
        r"\bvoy (al?|hacia|donde)\b", r"\bllego (al?|a)\b", r"\bentro (al?|a)\b", r"\bvisito\b",
        r"\brecuerda[s]?\b", r"\bapuest\w*\b", r"\btienes\b", r"\btiene\b", r"\btenemos\b",
        r"\bchance\b", r"\bganar\b", r"\bperder\b", r"\bcontigo\b", r"\bconmigo\b",
        r"\boye\b", r"\bmira\b", r"\bescucha\b", r"\bdime\b", r"\bdile\b", r"\bdices\b", r"\bdijo\b",
        r"\bjunto[s]?\b", r"\bamig[ao][s]?\b"
    ]
    return any(re.search(p, msg_low) for p in social_terms)


def detect_combat_context(user_message: str) -> bool:
    """Detects whether the user is engaged in combat, sparring, or dice rolls."""
    msg_low = user_message.lower()
    patterns = [
        r"tirada de dados", r"resultado\s*=\s*\d+", r"1d20", r"d20",
        r"\bcombate\b", r"\bentrenar contra\b", r"\bpelea\b", r"\bsparring\b",
        r"\batac\w*\b", r"\bgolpe\w*\b", r"\besquiv\w*\b", r"\bbloque\w*\b",
        r"\bduelo\b", r"\bdefens\w*\b", r"\bcontraata\w*\b",
        r"\bpega\b", r"\bpegar\b", r"\bimpacto\b", r"\bguardia\b"
    ]
    return any(re.search(p, msg_low) for p in patterns)


def detect_step_by_step_context(user_message: str) -> bool:
    """Detects whether the user is asking for slow, deliberate, step-by-step scene pacing."""
    msg_low = user_message.lower()
    patterns = [
        r"\bdespacio\b", r"\blento\b", r"\bpoco a poco\b", r"\bpaso a paso\b",
        r"\bb[aá]jale\b", r"\bvas muy r[aá]pido\b", r"\bmasaje\w*\b",
        r"\bcaricia\b", r"\bacarici\w*\b", r"\bboca arriba\b", r"\btoco\b", r"\btocar\b",
        r"\bbeso\b", r"\bbesar\b", r"\bsusurro\b", r"\bsusurrar\b"
    ]
    return any(re.search(p, msg_low) for p in patterns)


def detect_solitude_context(user_message: str, recent_history: Optional[list[dict]] = None) -> bool:
    """Detects whether the protagonist is in a solo scene (training alone, sleeping, etc.)."""
    msg_low = user_message.lower()

    # Combat, sparring, or step-by-step actions are NEVER solitary
    if detect_combat_context(user_message) or detect_step_by_step_context(user_message):
        return False

    # Never enforce solitude if the user is interacting socially, greeting, or talking to someone
    if is_explicit_social_action(msg_low):
        return False

    # Restrictive/adverbial uses of 'solo' (meaning "only / just") are NEVER solitude
    if re.search(r"\bno sol[oa]\b|\btan solo\b|\bsolo (?:es|era|fue|quiero|quer[ií]a|dije|digo|pregunto|pregunt[eé]|ped[ií]|mir|pens|habl|un|una|unos|unas|por|para|si|con|le|les|te|me|se|nos|t[uú]|el|la|los|las|eso|esto)\b", msg_low):
        return False

    # Explicit solitude or dismissal commands (must be strict compound phrases)
    explicit_dismissal = [
        r"\bse va\b", r"\bse fue\b", r"\bse vaya\b", r"\bte puedes ir\b",
        r"\bvete\b", r"\bm[aá]rchate\b", r"\bd[eé]jame\b", r"\bse retira\b",
        r"\bse retire\b", r"\bentrenar sol[oa]\b", r"\bentreno sol[oa]\b",
        r"\bestoy sol[oa]\b", r"\bquedarme sol[oa]\b", r"\bme quedo sol[oa]\b",
        r"\bmeditar sol[oa]\b", r"\bmedito sol[oa]\b",
        r"\bquiero estar sol[oa]\b", r"\ba solas\b", r"\bpor mi cuenta\b",
        r"\bnecesito concentraci[oó]n\b", r"\bme retiro a solas\b"
    ]
    if any(re.search(p, msg_low) for p in explicit_dismissal):
        return True

    # Note: Bare "solo" is purposefully NOT matched here because in Spanish "solo" is overwhelmingly adverbial ("only/just").

    # If recent history had someone leaving and user is doing a solo skill/training/meditation action
    if recent_history:
        recent_texts = [m.get("content", "").lower() for m in recent_history[-2:]]
        combined = " ".join(recent_texts)
        someone_left = any(re.search(p, combined) for p in [
            r"se retir[oó]", r"se march[oó]", r"se alej[oó]", r"se fue\b"
        ])
        self_action = any(re.search(p, msg_low) for p in [
            r"espada a solas", r"katas?\b", r"tirada a solas", r"medit\w* a solas", r"duermo\b", r"descanso\b"
        ])
        if someone_left and self_action:
            return True

    return False


def detect_erotic_context(user_message: str, recent_history: Optional[list[dict]] = None) -> bool:
    """Detects whether the interaction has entered an erotic, romantic, or sensual context."""
    msg_low = user_message.lower()
    patterns = [
        r"\btrasero\b", r"\bnalgas?\b", r"\bgl[uú]teos?\b", r"\bgemid\w*\b", r"\bgim\w*\b",
        r"\bdesnud\w*\b", r"\bdesvest\w*\b", r"\bropa interior\b", r"\bpechos?\b",
        r"\bsenos?\b", r"\bbusto\b", r"\bmuslos?\b", r"\bentrepierna\b", r"\bintim\w*\b",
        r"\bcaliente\b", r"\bcochin\w*\b", r"\ber[oó]tic\w*\b", r"\bsensual\w*\b",
        r"\bexcit\w*\b", r"\bplacer\b", r"\blamiendo\b", r"\blamer\b", r"\blabios\b",
        r"\bcuello\b", r"\bbeso apasionado\b", r"\blengua\b", r"\bpenet\w*\b",
        r"\broz\w*\b", r"\bfrot\w*\b", r"\bcaricia [ií]ntima\b", r"\btocar abajo\b",
        r"\bbajar la mano\b", r"\bsubir la falda\b", r"\bjade\w*\b", r"\bchupar\b",
        r"\bmamada\b", r"\bsexo\b", r"\borgasmo\b", r"\bvenirse\b", r"\bcorrerse\b",
        r"\berect\w*\b", r"\bmiembro\b", r"\bpantal[oó]n\b", r"\bbulto\b",
        r"\bdeseos?\s*primitivos?\b", r"\bexcitad\w*\b", r"\bexcitaci[oó]n\b",
        r"\bhaciendo algo\b", r"\bvoy a explotar\b", r"\bno puedo aguantar\w*\b"
    ]
    if any(re.search(p, msg_low) for p in patterns):
        return True
    if recent_history:
        recent_texts = [m.get("content", "").lower() for m in recent_history[-3:]]
        combined = " ".join(recent_texts)
        if any(re.search(p, combined) for p in [r"\bdesnud\w*\b", r"\bmasaje\b", r"\btrasero\b", r"\bgl[uú]teos?\b", r"\bgemid\w*\b"]):
            if any(re.search(p, msg_low) for p in [r"\btoco\b", r"\bbajo\b", r"\bmano\b", r"\bcaricia\b", r"\baprieto\b", r"\bdespacio\b", r"\bdedos\b"]):
                return True
    return False


def sanitize_history_cliches(content: str, protagonist_name: Optional[str] = None) -> str:
    """Strips ventriloquism lines and repetitive canned clichés from conversation history."""
    if not content:
        return ""
    # 1. Strip any ventriloquism lines where assistant scripted the protagonist (e.g. 💬 Sergio Lattke | "...")
    if protagonist_name:
        p_first = protagonist_name.strip().split()[0]
        p_regex = rf"(?:\n+|^)💬\s*(?:{re.escape(protagonist_name)}|{re.escape(p_first)})\s*\|[^\n]*"
        content = re.sub(p_regex, "", content, flags=re.IGNORECASE)
    else:
        content = re.sub(r"(?:\n+|^)💬\s*(?:Sergio Lattke|Sergio|Aventurero)\s*\|[^\n]*", "", content, flags=re.IGNORECASE)

    # 2. Remove repetitive canned phrases and endings from history so the LLM does not copy them in loop
    patterns = [
        r"(?:\n+|^)Al finalizar la (?:pr[aá]ctica|clase|sesi[oó]n)[^\n]*(?:\n+[^\n]*)*?\b(?:academia de Duelistas|superar las barreras|enfrentar los que vendr[ií]an)[^\n]*",
        r"(?:\n+|^)La academia de Duelistas, llena de oportunidades[^\n]*",
        r"La tensi[oó]n en el aire era palpable, cada segundo era crucial[^\n]*",
        r"El combate continuaba en curso, con ambos estudiantes dispuestos a demostrar su destreza[^\n]*",
        r"El campo de entrenamiento vibraba con la intensidad del combate, el sol dorado iluminaba las siluetas de Sergio y Alexis\.\s*",
        r"tus manos son como el roce de nubes en un día de primavera[^\n]*",
        r"La (?:sesión de masaje|noche) continuó con una sensación de armonía y progreso entre ellos[^\n]*",
    ]
    for p in patterns:
        content = re.sub(p, "", content, flags=re.IGNORECASE)
    return content.strip()


def filter_protagonist_dialogue(text: str, protagonist_name: Optional[str] = None) -> str:
    """Removes any dialogue lines mistakenly attributed to the protagonist in assistant output."""
    if not text:
        return ""
    if protagonist_name:
        p_first = protagonist_name.strip().split()[0]
        p_regex = rf"(?:\n+|^)💬\s*(?:{re.escape(protagonist_name)}|{re.escape(p_first)})\s*\|[^\n]*"
        text = re.sub(p_regex, "", text, flags=re.IGNORECASE)
    else:
        text = re.sub(r"(?:\n+|^)💬\s*(?:Sergio Lattke|Sergio|Aventurero)\s*\|[^\n]*", "", text, flags=re.IGNORECASE)
    return text.strip()
