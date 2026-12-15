"""
Vision service — multimodal image analysis and visual memory storage for characters and cast members.
Converts character avatar images into canonical visual descriptions and persists them in memory.
"""
import io
import os
import base64
import logging
from pathlib import Path
from typing import Optional, Tuple
import aiosqlite
import httpx
from PIL import Image

from database import UPLOADS_DIR
from services.llm_adapters import complete_llm_response

logger = logging.getLogger(__name__)


def prepare_vision_image(image_path: str, max_size: int = 1024, quality: int = 85) -> Tuple[str, str]:
    """
    Loads an image from local disk or URL, resizes to max_size preserving aspect ratio,
    and returns (mime_type, base64_str).
    """
    if not image_path:
        raise ValueError("Ruta de imagen no proporcionada")

    img_bytes = None
    mime_type = "image/jpeg"

    # 1. Handle remote URL
    if image_path.startswith(("http://", "https://")):
        with httpx.Client(timeout=15.0) as client:
            resp = client.get(image_path)
            if resp.status_code >= 400:
                raise ValueError(f"No se pudo descargar la imagen remota: HTTP {resp.status_code}")
            img_bytes = resp.content
    else:
        # 2. Handle local file path
        clean_path = image_path.lstrip("/\\")
        candidate_paths = [
            Path(image_path),
            Path(UPLOADS_DIR) / Path(clean_path).name,
            Path(UPLOADS_DIR) / clean_path.replace("uploads/", "").replace("uploads\\", ""),
            Path(UPLOADS_DIR).parent / clean_path,
        ]

        found_path = None
        for p in candidate_paths:
            if p.is_file():
                found_path = p
                break

        if not found_path:
            raise FileNotFoundError(f"Archivo de imagen no encontrado en el servidor: {image_path}")

        with open(found_path, "rb") as f:
            img_bytes = f.read()

    # 3. Process image with Pillow
    img = Image.open(io.BytesIO(img_bytes))

    # Resize if exceeding max_size
    width, height = img.size
    if width > max_size or height > max_size:
        img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)

    # Determine optimal output format
    ext = Path(image_path).suffix.lower()
    if ext == ".png" and img.mode in ("RGBA", "LA"):
        out_format = "PNG"
        mime_type = "image/png"
    elif ext == ".webp":
        out_format = "WEBP"
        mime_type = "image/webp"
    else:
        # Convert to RGB for clean JPEG compression
        if img.mode != "RGB":
            img = img.convert("RGB")
        out_format = "JPEG"
        mime_type = "image/jpeg"

    buf = io.BytesIO()
    if out_format == "JPEG":
        img.save(buf, format=out_format, quality=quality, optimize=True)
    elif out_format == "WEBP":
        img.save(buf, format=out_format, quality=quality)
    else:
        img.save(buf, format=out_format)

    b64_str = base64.b64encode(buf.getvalue()).decode("utf-8")
    return mime_type, b64_str


async def analyze_and_harmonize_character_visuals(
    db: aiosqlite.Connection,
    name: str,
    image_path: str,
    current_description: str = "",
    role: str = "",
    config: Optional[dict] = None
) -> str:
    """
    Sends the character's image to the vision LLM, harmonizing visual details
    with existing personality/tone and fixing contradictions (e.g. wrong gender or attire).
    Returns the harmonized description text.
    """
    if not config:
        cur_cfg = await db.execute("SELECT * FROM llm_config WHERE id = 1")
        config = await cur_cfg.fetchone()
        if not config:
            raise ValueError("Configuración de LLM no encontrada")

    mime_type, b64_img = prepare_vision_image(image_path)

    prompt = f"""Eres el Director de Arte y Game Master de un juego de rol anime. Se te proporciona la imagen canónica oficial del personaje '{name}' y su descripción textual previa:
---
{current_description.strip() if current_description else 'Sin descripción previa registrada.'}
---
TAREA DE ARMONIZACIÓN VISUAL Y MEMORIA:
1. Inspecciona con máxima atención la imagen:
   - Género real, edad aparente, corte y color de cabello, ojos y rostro.
   - Atuendo y vestimenta (tipo de prenda, cortes, colores, estilo de ropa, falda/pantalón, escotes, calzado o medias).
   - Accesorios, armas, complementos visibles y porte/expresión.
2. Corrige cualquier error o contradicción de la descripción anterior (por ejemplo, si la descripción decía hombre/veterano con traje y la imagen es una mujer con cheongsam/vestido, corrige de inmediato el género y la ropa).
3. Conserva y fusiona los elementos psicológicos válidos de la descripción anterior (personalidad, tono de voz, modismos, vínculos y actitud).
4. Estructura el resultado de forma limpia para la ficha de memoria del Game Master con estas secciones:
   **Personalidad:** ...
   **Apariencia Visual:** ...
   **Voz y Tono:** ...
   **Actitud y Rasgos:** ...
5. Límite: máximo 800 caracteres. Redacta en español directo y evocador, sin saludos ni introducciones."""

    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64_img}"}}
            ]
        }
    ]

    provider = config["provider"]
    model = config["model"]
    api_key = config["api_key"] or ""
    base_url = config["base_url"] or ""

    logger.info("[Vision Service] Analyzing image for character '%s' using %s (%s)...", name, provider, model)

    harmonized_text = await complete_llm_response(
        provider=provider,
        model=model,
        api_key=api_key,
        base_url=base_url,
        temperature=0.4,
        max_tokens=800,
        messages=messages
    )

    cleaned = harmonized_text.strip()
    return cleaned
