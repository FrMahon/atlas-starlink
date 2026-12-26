"""Escribe los JSON que lee la página."""

import json
import shutil
from dataclasses import asdict
from datetime import date
from pathlib import Path

from pipeline.controles import Control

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


def publicar(con, destino: Path, hoy: date, controles: list[Control], nubes: Path | None = None) -> None:
    nuevo, viejo = (destino.with_name(destino.name + sufijo) for sufijo in (".nuevo", ".viejo"))
    for carpeta in (nuevo, viejo):
        shutil.rmtree(carpeta, ignore_errors=True)
    (nuevo / "vidas").mkdir(parents=True)
    try:
        _escribir_todo(con, nuevo, hoy, controles, nubes)
        if nubes:
            shutil.copyfile(nubes, nuevo / "nubes.webp")
    except BaseException:
        shutil.rmtree(nuevo, ignore_errors=True)
        raise
    if destino.exists():
        destino.rename(viejo)
    nuevo.rename(destino)
    shutil.rmtree(viejo, ignore_errors=True)


def _escribir_todo(con, carpeta: Path, hoy: date, controles: list[Control], nubes: Path | None) -> None:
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
        with cohetes as (select propulsor, max(vuelo) as vuelos_totales from lanzamientos group by propulsor),
        hermanos as (
            select lanzamiento, count(*) filter (estado <> 'reentrado') as en_orbita,
                   count(*) filter (estado = 'reentrado') as caidos
            from satelites group by lanzamiento
        )
        select lanzamiento, mision, fecha::date as fecha, base, propulsor, vuelo, vuelos_totales, en_orbita, caidos
        from hermanos join lanzamientos using (lanzamiento) left join cohetes using (propulsor)
        order by lanzamiento
        """,
    )
    _escribir(carpeta / "lanzamientos.json", {fila.pop("lanzamiento"): fila for fila in lanzamientos})

    alturas: dict[int, list] = {}
    for norad, dia, altura in con.execute(
        "select norad, dia, round(altura_km, 1) from fotos order by norad, dia"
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

    en_orbita, bajando, reentrados = con.execute(
        "select count(*) filter (estado not in ('reentrado', 'sin_datos')), count(*) filter (estado = 'bajando'),"
        " count(*) filter (estado = 'reentrado') from satelites"
    ).fetchone()
    dias = con.execute("select count(distinct dia) from fotos").fetchone()[0]
    _escribir(carpeta / "resumen.json", {
        "generado": hoy, "en_orbita": en_orbita, "bajando": bajando, "reentrados": reentrados,
        "dias_de_historia": dias,
        "nubes": nubes.stem.removeprefix("nubes-") if nubes else None, "controles": [asdict(control) for control in controles],
    })
