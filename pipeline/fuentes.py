"""Descarga las tres fuentes y las guarda tal como llegan."""

import http.client
import json
import shutil
import urllib.request
from pathlib import Path

URL_CELESTRAK = "https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=json"
URL_GCAT = "https://planet4589.org/space/gcat/tsv/cat/{nombre}"
# satcat llega hasta el número 69999; los satélites desde el 100000 están en satcat100k
CATALOGOS_GCAT = ("satcat.tsv", "satcat100k.tsv")
URL_LANZAMIENTOS = (
    "https://ll.thespacedevs.com/2.3.0/launches/previous/"
    "?lsp__name=SpaceX&limit=100&offset={offset}&mode=detailed"
)
AGENTE = "Mozilla/5.0 (compatible; daily-fetch)"


class FuenteError(Exception):
    """Una fuente no respondió bien. No se reintenta: CelesTrak bloquea a quien insiste."""


def descargar(url: str, destino: Path) -> Path:
    if destino.exists():
        return destino
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_name(destino.name + ".parcial")
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE})
    try:
        with urllib.request.urlopen(pedido, timeout=120) as respuesta, parcial.open("wb") as archivo:
            if respuesta.status != 200:
                raise FuenteError(f"{url} respondió {respuesta.status}")
            shutil.copyfileobj(respuesta, archivo)
            if respuesta.length:
                raise FuenteError(f"{url} se cortó: faltaron {respuesta.length} bytes")
        parcial.replace(destino)
    except (OSError, http.client.HTTPException) as error:
        raise FuenteError(f"{url}: {error}") from error
    finally:
        parcial.unlink(missing_ok=True)
    return destino


def bajar_celestrak(crudo: Path) -> Path:
    return descargar(URL_CELESTRAK, crudo / "starlink.json")


def bajar_gcat(crudo: Path) -> list[Path]:
    return [descargar(URL_GCAT.format(nombre=nombre), crudo / nombre) for nombre in CATALOGOS_GCAT]


def bajar_lanzamientos(crudo: Path, hay_guardados: bool) -> list[Path]:
    """Con historial guardado alcanza la primera página: trae los 100 más recientes."""
    archivos, offset = [], 0
    while True:
        archivo = descargar(URL_LANZAMIENTOS.format(offset=offset), crudo / f"lanzamientos_{offset}.json")
        try:
            siguiente = json.loads(archivo.read_bytes())["next"]
        except (ValueError, KeyError, TypeError) as error:
            archivo.unlink()
            raise FuenteError(f"Launch Library no mandó datos: {error!r}") from error
        archivos.append(archivo)
        if hay_guardados or not siguiente:
            return archivos
        offset += 100
