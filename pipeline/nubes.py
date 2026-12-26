"""Las nubes de ayer, a partir de las fotos diarias de dos satélites meteorológicos (NASA GIBS)."""

from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from pipeline.fuentes import descargar

URL_NUBES = (
    "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
    "&LAYERS=VIIRS_{satelite}_CorrectedReflectance_TrueColor&CRS=EPSG:4326&BBOX=-90,-180,90,180"
    "&WIDTH=8192&HEIGHT=4096&FORMAT=image/jpeg&TIME={dia}"
)
SATELITES = ("NOAA20", "NOAA21")
SUELO = Path(__file__).parent.parent / "site" / "img" / "dia-chica.webp"
ANCHO = 4096


class SinNubes(Exception):
    """No hay fotos útiles de ese día. La página anda igual, sin nubes."""


def bajar(crudo: Path, dia: date) -> list[Path]:
    return [descargar(URL_NUBES.format(satelite=s, dia=dia), crudo / f"nubes_{s}.jpg") for s in SATELITES]


def _blancura(imagen: Image.Image) -> np.ndarray:
    """El canal más oscuro: alto solo en lo blanco. El mar, la arena y la selva quedan bajos."""
    return np.asarray(imagen.convert("RGB"), dtype=np.float32).min(axis=2) / 255


def mascara(fotos: list[Image.Image], suelo: Image.Image) -> Image.Image:
    """Gris: 0 despejado, 255 tapado."""
    capas = []
    for foto in fotos:
        vacio = np.asarray(foto.convert("RGB")).max(axis=2) < 6
        capas.append(np.where(vacio, np.nan, _blancura(foto)))
    # el reflejo del sol en el mar cae en lugares distintos para cada satélite: el mínimo lo borra
    blanco = np.nan_to_num(np.fmin.reduce(capas), nan=0.0)
    base = _blancura(suelo.resize(fotos[0].size, Image.BILINEAR))
    exceso = (blanco - base) / np.maximum(1 - base, 0.15)
    densidad = np.clip((exceso - 0.1) / 0.85, 0, 1)
    # donde es noche polar no hay foto: el borde se difumina en vez de cortarse
    hay_foto = Image.fromarray((~np.isnan(np.fmin.reduce(capas)) * 255).astype(np.uint8))
    difuso = np.asarray(hay_foto.filter(ImageFilter.GaussianBlur(hay_foto.width / 140)), dtype=np.float32) / 255
    return Image.fromarray((densidad * np.clip(difuso * 2 - 1, 0, 1) * 255).astype(np.uint8))


def preparar(archivos: list[Path], destino: Path, ancho: int = ANCHO) -> Path:
    fotos = []
    for archivo in archivos:
        with Image.open(archivo) as foto:
            foto = foto.convert("RGB")
        if (np.asarray(foto.resize((200, 100))).max(axis=2) > 6).mean() > 0.3:
            fotos.append(foto)
    if not fotos:
        raise SinNubes("los satélites no publicaron fotos de ese día")
    with Image.open(SUELO) as suelo:
        gris = mascara(fotos, suelo.convert("RGB"))
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".parcial")
    gris.resize((ancho, ancho // 2), Image.LANCZOS).save(parcial, format="WEBP", quality=62, method=4)
    parcial.replace(destino)
    return destino
