"""El pipeline como assets de Dagster. Acá solo se conecta: la lógica está en los otros módulos."""

import os
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import dagster as dg
import duckdb

from pipeline import fuentes, nubes, transformar
from pipeline.controles import controlar
from pipeline.publicar import publicar

MINIMO_SATELITES = 8000
CONTROLES = {
    "cantidad": True, "sin_duplicados": True, "alturas": True,
    "con_lanzamiento": True, "frescura": True, "catalogo_al_dia": False,
}


def _hoy() -> date:
    dia = os.environ.get("ADOPTA_DIA")
    return date.fromisoformat(dia) if dia else datetime.now(UTC).date()


def _base() -> Path:
    return Path(os.environ.get("ADOPTA_DATOS", "datos"))


def _crudo() -> Path:
    return _base() / "crudo" / str(_hoy())


def _fotos() -> Path:
    return _base() / "fotos"


def _lanzamientos_guardados() -> Path:
    return _base() / "lanzamientos.parquet"


@contextmanager
def _conexion():
    _base().mkdir(parents=True, exist_ok=True)
    with duckdb.connect(str(_base() / "adopta.duckdb")) as con:
        yield con


def _controlar(con):
    anteriores = [foto for foto in sorted(_fotos().glob("*.parquet")) if foto.stem < str(_hoy())]
    return controlar(con, anteriores[-1] if anteriores else None, _hoy(), minimo=MINIMO_SATELITES)


@dg.asset(group_name="crudo")
def crudo_orbitas() -> None:
    """Órbita actual de cada Starlink, de CelesTrak."""
    fuentes.bajar_celestrak(_crudo())


@dg.asset(group_name="crudo")
def crudo_catalogo() -> None:
    """Nacimiento y caída de cada satélite, de GCAT."""
    fuentes.bajar_gcat(_crudo())


@dg.asset(group_name="crudo")
def crudo_lanzamientos(context: dg.AssetExecutionContext) -> None:
    """Lanzamientos de SpaceX, de Launch Library 2."""
    hay_guardados = _lanzamientos_guardados().exists()
    try:
        fuentes.bajar_lanzamientos(_crudo(), hay_guardados)
    except fuentes.FuenteError as error:
        if not hay_guardados:
            raise
        # CelesTrak solo da el presente: perder el día sería peor que no sumar un lanzamiento
        context.log.warning(f"Se sigue con los lanzamientos guardados: {error}")


@dg.asset(deps=[crudo_orbitas, crudo_catalogo, crudo_lanzamientos])
def tablas() -> None:
    """Las tres fuentes limpias, en DuckDB. Los controles corren sobre esto."""
    with _conexion() as con:
        transformar.cargar_orbitas(con, _crudo() / "starlink.json")
        transformar.cargar_catalogo(con, [_crudo() / nombre for nombre in fuentes.CATALOGOS_GCAT])
        transformar.cargar_lanzamientos(con, sorted(_crudo().glob("lanzamientos_*.json")), _lanzamientos_guardados())


@dg.multi_asset_check(
    specs=[dg.AssetCheckSpec(nombre, asset=tablas, blocking=grave) for nombre, grave in CONTROLES.items()]
)
def controles():
    with _conexion() as con:
        for control in _controlar(con):
            yield dg.AssetCheckResult(
                asset_key=tablas.key,
                check_name=control.nombre,
                passed=control.ok,
                severity=dg.AssetCheckSeverity.ERROR if control.grave else dg.AssetCheckSeverity.WARN,
                description=control.detalle,
            )


@dg.asset(deps=[tablas])
def foto_diaria() -> None:
    """Dónde está cada satélite hoy. Es lo que va formando el historial."""
    with _conexion() as con:
        transformar.guardar_foto(con, _hoy(), _fotos())


@dg.asset(deps=[foto_diaria])
def satelites() -> None:
    """Cómo está cada satélite: estable, subiendo, bajando, caído."""
    with _conexion() as con:
        transformar.calcular_estados(con, _fotos(), _hoy())


def _archivo_nubes() -> Path:
    # las de hoy todavía están incompletas: los satélites tardan un día en dar toda la vuelta
    return _base() / "nubes" / f"nubes-{_hoy() - timedelta(days=1)}.webp"


@dg.asset(group_name="crudo")
def nubes_de_ayer(context: dg.AssetExecutionContext) -> None:
    """Nubes reales, de la NASA. Son un adorno: si fallan, la página sale sin ellas."""
    try:
        nubes.preparar(nubes.bajar(_crudo(), _hoy() - timedelta(days=1)), _archivo_nubes())
    except (fuentes.FuenteError, nubes.SinNubes, OSError) as error:
        context.log.warning(f"Hoy no hay nubes: {error}")


@dg.asset(deps=[satelites, nubes_de_ayer])
def archivos_pagina() -> None:
    """Lo que lee la página."""
    cielo = _archivo_nubes()
    with _conexion() as con:
        publicar(con, Path(os.environ.get("ADOPTA_SALIDA", "site/datos")), _hoy(), _controlar(con),
                 cielo if cielo.exists() else None)


defs = dg.Definitions(
    assets=[crudo_orbitas, crudo_catalogo, crudo_lanzamientos, nubes_de_ayer, tablas, foto_diaria, satelites,
            archivos_pagina],
    asset_checks=[controles],
    jobs=[dg.define_asset_job("diario", selection=dg.AssetSelection.all())],
    executor=dg.in_process_executor,  # DuckDB admite un solo proceso escribiendo
)
