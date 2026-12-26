import json
from datetime import date

import pytest

from pipeline import publicar as modulo
from pipeline import transformar

HOY = date(2026, 12, 26)


@pytest.fixture
def listo(con, muestras, tmp_path):
    fotos = tmp_path / "fotos"
    transformar.cargar_orbitas(con, muestras / "starlink.json")
    transformar.cargar_catalogo(con, [muestras / "satcat.tsv", muestras / "satcat100k.tsv"])
    transformar.cargar_lanzamientos(con, [muestras / "lanzamientos_0.json"], tmp_path / "l.parquet")
    transformar.guardar_foto(con, date(2026, 12, 19), fotos)
    con.execute("update orbitas set altura_km = altura_km - 20 where norad = 44714")
    transformar.guardar_foto(con, HOY, fotos)
    transformar.calcular_estados(con, fotos, HOY)
    return con, tmp_path / "salida"


def leer(archivo):
    def prohibido(constante):
        raise AssertionError(f"JSON inválido: {constante}")

    return json.loads(archivo.read_text(encoding="utf-8"), parse_constant=prohibido)


def test_flota(listo):
    con, salida = listo
    modulo.publicar(con, salida, HOY)
    flota = leer(salida / "flota.json")
    filas = [dict(zip(flota["campos"], fila)) for fila in flota["filas"]]
    assert flota["generado"] == "2026-12-26"
    assert [f["norad"] for f in filas] == [44714, 44718, 60583, 60584, 100001]
    assert filas[0] == {
        "norad": 44714, "nombre": "STARLINK-1008", "lanzamiento": "2019-074", "estado": "bajando",
        "EPOCH": "2026-12-25T05:26:41.610336", "MEAN_MOTION": 15.7420909, "ECCENTRICITY": 0.0003997,
        "INCLINATION": 53.1421, "RA_OF_ASC_NODE": 215.1578, "ARG_OF_PERICENTER": 114.2537,
        "MEAN_ANOMALY": 245.89, "BSTAR": 0.00098133, "tipo": "v1", "masa_kg": 260, "envergadura_m": 9.0,
    }


def test_caido_en_vidas_pero_no_en_flota(listo):
    con, salida = listo
    modulo.publicar(con, salida, HOY)
    assert 44713 not in [fila[0] for fila in leer(salida / "flota.json")["filas"]]
    vidas = leer(salida / "vidas" / "2019-074.json")
    assert vidas["44713"] == {
        "nombre": "STARLINK-1007", "nacimiento": "2019-11-11", "caida": "2024-10-02",
        "estado": "reentrado", "alturas": [],
    }
    alturas = vidas["44714"]["alturas"]
    assert [dia for dia, _ in alturas] == ["2026-12-19", "2026-12-26"]
    assert alturas[0][1] - alturas[1][1] == pytest.approx(20, abs=0.11)


def test_hermanos(listo):
    con, salida = listo
    modulo.publicar(con, salida, HOY)
    lanzamientos = leer(salida / "lanzamientos.json")
    assert lanzamientos["2019-074"] == {
        "fecha": "2019-11-11", "base": "Cape Canaveral SFS, FL, USA",
        "propulsor": "B1048", "vuelo": 4, "en_orbita": 2, "caidos": 1,
    }
    for designador, datos in lanzamientos.items():
        assert datos["en_orbita"] + datos["caidos"] == len(leer(salida / "vidas" / f"{designador}.json"))


def test_la_historia_vieja_se_publica_por_semana(listo):
    """Sin esto, la página crecería unos 80 MB por año y chocaría con el límite de GitHub Pages."""
    con, salida = listo
    con.execute("insert into fotos select fotos.* replace ($1::date - n::integer as dia) from fotos, range(1, 400) t(n)"
                " where dia = $1 and norad = 44718", [HOY])
    modulo.publicar(con, salida, HOY)
    dias = sorted({date.fromisoformat(d) for d, _ in leer(salida / "vidas" / "2019-074.json")["44718"]["alturas"]})
    viejos = [d for d in dias if (HOY - d).days > 90]
    assert len(dias) - len(viejos) == 91
    assert len(viejos) == 44 and {d.isoweekday() for d in viejos} == {1}


def test_falla_no_pisa_lo_anterior(listo, monkeypatch):
    con, salida = listo
    modulo.publicar(con, salida, HOY)
    antes = {a.name: a.read_bytes() for a in salida.glob("*.json")}
    con.execute("drop table lanzamientos")
    with pytest.raises(Exception):
        modulo.publicar(con, salida, date(2026, 12, 27))
    assert {a.name: a.read_bytes() for a in salida.glob("*.json")} == antes


def test_republicar_reemplaza(listo):
    con, salida = listo
    modulo.publicar(con, salida, HOY)
    (salida / "vidas" / "viejo.json").write_text("{}")
    modulo.publicar(con, salida, HOY)
    assert not (salida / "vidas" / "viejo.json").exists()
    assert [a.name for a in salida.parent.iterdir() if a.name.startswith("salida")] == ["salida"]


def test_un_designador_raro_no_se_vuelve_ruta(listo):
    """El designador viene de afuera y termina en un nombre de archivo."""
    con, salida = listo
    con.execute("update satelites set lanzamiento = '../../x' where norad = 100001")
    modulo.publicar(con, salida, HOY)
    assert not (salida.parent / "x.json").exists()
    assert sorted(a.stem for a in (salida / "vidas").iterdir()) == ["2019-074", "2024-150"]


def test_suma_las_nubes_si_estan(listo, tmp_path):
    con, salida = listo
    nubes = tmp_path / "nubes"
    nubes.mkdir()
    (nubes / "nubes-2026-12-25.webp").write_bytes(b"x")
    modulo.publicar(con, salida, HOY, nubes / "nubes-2026-12-25.webp")
    assert (salida / "nubes.webp").read_bytes() == b"x"
