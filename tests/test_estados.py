from datetime import date, datetime, timedelta

import pytest

from pipeline import transformar

HOY = date(2026, 12, 26)
VIEJO = date(2024, 1, 1)


@pytest.fixture
def estado(con, tmp_path):
    """Arma catálogo, lanzamientos y fotos de un solo satélite, y devuelve su fila final."""

    def armar(alturas, *, nacimiento=VIEJO, gcat="O", en_catalogo=True, epoca=None):
        con.execute(
            "create or replace table catalogo (norad integer, nombre varchar, lanzamiento varchar,"
            " nacimiento date, estado_gcat varchar, caida date, tipo varchar, masa_kg integer, envergadura_m double)"
        )
        if en_catalogo:
            caida = HOY if gcat == "R" else None
            con.execute("insert into catalogo values (1, 'STARLINK-1', '2024-001', ?, ?, ?, 'v2', 575, 29)", [nacimiento, gcat, caida])
        con.execute(
            "create or replace table lanzamientos as select '2024-001' as lanzamiento, ?::timestamp as fecha",
            [datetime(2026, 12, 20, 13, 20)],
        )
        # siempre hay foto de hoy, con otro satélite, aunque el 1 falte
        for dias in {0} | set(alturas):
            dia = HOY - timedelta(days=dias)
            filas = [(2, 480.0)] + ([(1, alturas[dias])] if dias in alturas else [])
            con.execute("create or replace table orbitas (norad integer, nombre varchar, lanzamiento varchar,"
                        " epoca timestamp, altura_km double, INCLINATION double, BSTAR double)")
            for norad, altura in filas:
                con.execute("insert into orbitas values (?, ?, '2024-001', ?, ?, 53, 0)",
                            [norad, f"STARLINK-{norad}", epoca or datetime(dia.year, dia.month, dia.day), altura])
            transformar.guardar_foto(con, dia, tmp_path)
        transformar.calcular_estados(con, tmp_path, HOY)
        cursor = con.execute("select * from satelites where norad = 1")
        return dict(zip([c[0] for c in cursor.description], cursor.fetchone()))

    return armar


def test_reentrado(estado):
    fila = estado({7: 200.0}, gcat="R")
    assert (fila["estado"], fila["caida"], fila["altura_km"]) == ("reentrado", HOY, None)


def test_reentrado_nunca_fotografiado(estado):
    assert estado({}, gcat="R")["estado"] == "reentrado"


def test_desaparecido_no_es_caido(estado):
    assert estado({1: 200.0, 7: 260.0})["estado"] == "sin_datos"


def test_dato_viejo(estado):
    assert estado({0: 480.0, 7: 480.0}, epoca=datetime(2026, 12, 18))["estado"] == "sin_datos"


@pytest.mark.parametrize("antes, ahora, esperado", [
    (480.0, 475.0, "bajando"), (480.0, 475.1, "estable"), (480.0, 480.0, "estable"),
    (480.0, 484.9, "estable"), (480.0, 485.0, "subiendo"),
])
def test_compara_con_hace_una_semana(estado, antes, ahora, esperado):
    assert estado({7: antes, 0: ahora})["estado"] == esperado


@pytest.mark.parametrize("dias, esperado", [(4, "sin_historia"), (5, "bajando"), (9, "bajando"), (10, "sin_historia")])
def test_ventana_de_comparacion(estado, dias, esperado):
    assert estado({dias: 480.0, 0: 400.0})["estado"] == esperado


def test_usa_la_foto_mas_cercana_a_siete_dias(estado):
    assert estado({9: 400.0, 6: 480.0, 0: 480.0})["estado"] == "estable"


def test_sin_historia_pero_viejo_y_bajo_esta_cayendo(estado):
    assert estado({0: 299.0})["estado"] == "cayendo"


@pytest.mark.parametrize("antes, ahora, esperado", [
    (550.0, 480.0, "bajando"), (305.0, 300.0, "bajando"), (305.0, 299.9, "cayendo"),
])
def test_solo_cae_el_que_baja_y_ya_vuela_muy_bajo(estado, antes, ahora, esperado):
    assert estado({7: antes, 0: ahora})["estado"] == esperado


def test_sin_historia_recien_lanzado_y_bajo(estado):
    assert estado({0: 280.0}, nacimiento=HOY - timedelta(days=20))["estado"] == "sin_historia"


def test_recien_lanzado_sin_gcat(estado):
    fila = estado({0: 280.0}, en_catalogo=False)
    assert fila["nacimiento"] == date(2026, 12, 20)
    assert fila["nombre"] == "STARLINK-1"
    assert fila["lanzamiento"] == "2024-001"
    assert fila["tipo"] is None
