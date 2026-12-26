"""Escribe los JSON que lee la página."""

import json
import shutil
from datetime import date
from pathlib import Path

CAMPOS = [
    "norad", "nombre", "lanzamiento", "estado", "EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION",
    "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY", "BSTAR", "tipo", "masa_kg", "envergadura_m",
]


def _escribir(archivo: Path, datos) -> None:
    # allow_nan=False: un NaN rompería la página entera, mejor que falle acá
    texto = json.dumps(datos, ensure_ascii=False, separators=(",", ":"), allow_nan=False, default=str)
    archivo.write_text(texto, encoding="utf-8", newline="\n")


def _filas(con, consulta: str) -> list[dict]:
    cursor = con.execute(consulta)
    columnas = [columna[0] for columna in cursor.description]
    return [dict(zip(columnas, fila)) for fila in cursor.fetchall()]


def publicar(con, destino: Path, hoy: date, nubes: Path | None = None) -> None:
    nuevo, viejo = (destino.with_name(destino.name + sufijo) for sufijo in (".nuevo", ".viejo"))
    for carpeta in (nuevo, viejo):
        shutil.rmtree(carpeta, ignore_errors=True)
    (nuevo / "vidas").mkdir(parents=True)
    try:
        _escribir_todo(con, nuevo, hoy)
        if nubes:
            shutil.copyfile(nubes, nuevo / "nubes.webp")
    except BaseException:
        shutil.rmtree(nuevo, ignore_errors=True)
        raise
    if destino.exists():
        destino.rename(viejo)
    nuevo.rename(destino)
    shutil.rmtree(viejo, ignore_errors=True)


def _escribir_todo(con, carpeta: Path, hoy: date) -> None:
    flota = con.execute(
        """
        select o.norad, o.nombre, o.lanzamiento, s.estado, strftime(o.epoca, '%Y-%m-%dT%H:%M:%S.%f'),
               o.MEAN_MOTION, o.ECCENTRICITY, o.INCLINATION, o.RA_OF_ASC_NODE, o.ARG_OF_PERICENTER,
               o.MEAN_ANOMALY, o.BSTAR, s.tipo, s.masa_kg, s.envergadura_m
        from orbitas o join satelites s using (norad)
        order by o.norad
        """
    ).fetchall()
    _escribir(carpeta / "flota.json", {"generado": hoy, "campos": CAMPOS, "filas": flota})

    lanzamientos = _filas(
        con,
        """
        with hermanos as (
            select lanzamiento, count(*) filter (estado <> 'reentrado') as en_orbita,
                   count(*) filter (estado = 'reentrado') as caidos
            from satelites group by lanzamiento
        )
        select lanzamiento, fecha::date as fecha, base, propulsor, vuelo, en_orbita, caidos
        from hermanos join lanzamientos using (lanzamiento)
        order by lanzamiento
        """,
    )
    _escribir(carpeta / "lanzamientos.json", {fila.pop("lanzamiento"): fila for fila in lanzamientos})

    alturas: dict[int, list] = {}
    # los últimos 90 días enteros y antes solo los lunes: con todo, la página crecería unos 80 MB por año
    for norad, dia, altura in con.execute(
        "select norad, dia, round(altura_km, 1) from fotos"
        " where dia >= $1::date - 90 or isodow(dia) = 1 order by norad, dia", [hoy]
    ).fetchall():
        alturas.setdefault(norad, []).append([dia, altura])
    vidas: dict[str, dict] = {}
    for fila in _filas(
        con,
        # el designador viene de afuera y va a ser un nombre de archivo
        """
        select lanzamiento, norad, nombre, nacimiento, caida, estado from satelites
        where regexp_full_match(lanzamiento, '\\d{4}-\\d{3}') order by norad
        """,
    ):
        lanzamiento, norad = fila.pop("lanzamiento"), fila.pop("norad")
        vidas.setdefault(lanzamiento, {})[norad] = fila | {"alturas": alturas.get(norad, [])}
    for lanzamiento, satelites in vidas.items():
        _escribir(carpeta / "vidas" / f"{lanzamiento}.json", satelites)
