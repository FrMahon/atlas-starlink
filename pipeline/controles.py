"""Reglas que los datos tienen que cumplir antes de publicarse."""

from dataclasses import dataclass
from datetime import date
from pathlib import Path


@dataclass(frozen=True)
class Control:
    nombre: str
    ok: bool
    grave: bool
    detalle: str


def controlar(con, foto_anterior: Path | None, hoy: date, minimo: int = 8000) -> list[Control]:
    total, repetidos, alturas, con_lanzamiento, dias, en_catalogo = con.execute(
        """
        select
            count(*),
            count(*) - count(distinct norad),
            count(*) filter (altura_km between 100 and 2000),
            count(*) filter (lanzamiento in (select lanzamiento from lanzamientos)),
            date_diff('second', median(epoca), $hoy::timestamp) / 86400,
            count(*) filter (norad in (select norad from catalogo))
        from orbitas
        """,
        {"hoy": hoy},
    ).fetchone()

    if foto_anterior:
        antes = con.execute(f"select count(*) from '{foto_anterior.as_posix()}'").fetchone()[0]
        cantidad = Control("cantidad", 0.9 * antes <= total <= 1.1 * antes, True, f"{total} satélites; antes, {antes}")
    else:
        cantidad = Control("cantidad", total >= minimo, True, f"{total} satélites; mínimo, {minimo}")

    def parte(cuantos: int) -> float:
        return cuantos / total if total else 0.0

    return [
        cantidad,
        Control("sin_duplicados", repetidos == 0, True, f"{repetidos} repetidos"),
        Control("alturas", parte(alturas) >= 0.999, True, f"{total - alturas} fuera de 100 a 2.000 km"),
        Control("con_lanzamiento", parte(con_lanzamiento) >= 0.99, True, f"{total - con_lanzamiento} sin lanzamiento"),
        Control("frescura", dias is not None and dias <= 2, True,
                "sin datos" if dias is None else f"la mitad de los datos es de hace {max(dias, 0):.1f} días o menos"),
        Control("catalogo_al_dia", parte(en_catalogo) >= 0.9, False, f"{total - en_catalogo} sin ficha en GCAT"),
    ]
