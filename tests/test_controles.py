from datetime import date

import pytest

from pipeline.controles import controlar

HOY = date(2026, 12, 26)


@pytest.fixture
def datos(con):
    """1.000 satélites sanos; cada test rompe una cosa."""
    con.execute(
        "create table orbitas as select i::integer as norad, '2024-150' as lanzamiento, 480::double as altura_km,"
        " timestamp '2026-12-25 12:00' as epoca from range(1000) r(i)"
    )
    con.execute("create table catalogo as select norad from orbitas")
    con.execute("create table lanzamientos as select '2024-150' as lanzamiento")
    return con


def resultado(con, nombre, anterior=None, minimo=1000):
    return {c.nombre: c for c in controlar(con, anterior, HOY, minimo=minimo)}[nombre]


def test_datos_sanos_pasan_todo(datos):
    controles = controlar(datos, None, HOY, minimo=1000)
    assert [c.nombre for c in controles if not c.ok] == []
    assert {c.nombre: c.grave for c in controles} == {
        "cantidad": True, "sin_duplicados": True, "alturas": True,
        "con_lanzamiento": True, "frescura": True, "catalogo_al_dia": False,
    }


def test_cantidad_minima(datos):
    assert not resultado(datos, "cantidad", minimo=1001).ok


@pytest.mark.parametrize("antes, ok", [(1000, True), (1111, True), (1112, False), (910, True), (909, False)])
def test_cantidad_contra_la_foto_anterior(datos, tmp_path, antes, ok):
    foto = tmp_path / "2026-12-25.parquet"
    datos.execute(f"copy (select i as norad from range({antes}) r(i)) to '{foto.as_posix()}'")
    assert resultado(datos, "cantidad", foto).ok is ok


def test_sin_duplicados(datos):
    datos.execute("insert into orbitas select * from orbitas where norad = 5")
    control = resultado(datos, "sin_duplicados")
    assert not control.ok and "1" in control.detalle


@pytest.mark.parametrize("altura", ["99", "2001", "null", "'nan'::double"])
def test_alturas(datos, altura):
    datos.execute(f"update orbitas set altura_km = {altura} where norad < 1")
    assert resultado(datos, "alturas").ok  # 0,1 % se tolera
    datos.execute(f"update orbitas set altura_km = {altura} where norad < 2")
    assert not resultado(datos, "alturas").ok


def test_con_lanzamiento(datos):
    datos.execute("update orbitas set lanzamiento = '1999-001' where norad < 10")
    assert resultado(datos, "con_lanzamiento").ok
    datos.execute("update orbitas set lanzamiento = null where norad < 11")
    assert not resultado(datos, "con_lanzamiento").ok


def test_frescura(datos):
    datos.execute("update orbitas set epoca = timestamp '2026-12-23 23:00'")
    assert not resultado(datos, "frescura").ok


def test_catalogo_al_dia(datos):
    datos.execute("delete from catalogo where norad < 101")
    assert not resultado(datos, "catalogo_al_dia").ok


def test_sin_datos_falla_todo_lo_grave(datos):
    datos.execute("delete from orbitas")
    assert not any(c.ok for c in controlar(datos, None, HOY) if c.grave and c.nombre != "sin_duplicados")
