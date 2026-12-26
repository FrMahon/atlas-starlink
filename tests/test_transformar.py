import json
from datetime import date

import pytest

from pipeline import transformar


def orbita(**cambios):
    base = {
        "OBJECT_NAME": "STARLINK-1", "OBJECT_ID": "2024-150G", "EPOCH": "2026-12-26T01:00:00.5",
        "MEAN_MOTION": 15.2, "ECCENTRICITY": 0.0001, "INCLINATION": 53.0, "RA_OF_ASC_NODE": 1.0,
        "ARG_OF_PERICENTER": 2.0, "MEAN_ANOMALY": 3.0, "EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U",
        "NORAD_CAT_ID": 1, "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 1, "BSTAR": 0.0001,
        "MEAN_MOTION_DOT": 0.0, "MEAN_MOTION_DDOT": 0,
    }
    return base | cambios


def test_altura(con, tmp_path):
    (tmp_path / "s.json").write_text(json.dumps([orbita(MEAN_MOTION=15.2)]))
    transformar.cargar_orbitas(con, tmp_path / "s.json")
    n = 15.2 * 2 * 3.141592653589793 / 86400
    altura = con.execute("select altura_km from orbitas").fetchone()[0]
    assert 6378.137 + altura == pytest.approx((398600.4418 / n**2) ** (1 / 3))


def test_lanzamiento_sale_del_designador(con, tmp_path):
    (tmp_path / "s.json").write_text(json.dumps([orbita(OBJECT_ID="2024-150AB")]))
    transformar.cargar_orbitas(con, tmp_path / "s.json")
    assert con.execute("select norad, nombre, lanzamiento from orbitas").fetchone() == (1, "STARLINK-1", "2024-150")


def test_catalogo(con, muestras):
    transformar.cargar_catalogo(con, [muestras / "satcat.tsv", muestras / "satcat100k.tsv"])
    filas = con.sql("select * from catalogo order by norad").fetchall()
    # quedan afuera la etapa de cohete de 1957 y el Starlink sin número de catálogo
    assert filas == [
        (44713, "STARLINK-1007", "2019-074", date(2019, 11, 11), "R", date(2024, 10, 2), "v1", 260, 9.0),
        (44714, "STARLINK-1008", "2019-074", date(2019, 11, 11), "O", None, "v1", 260, 9.0),
        (60583, "STARLINK-31844", "2024-150", date(2024, 8, 20), "O", None, "v2", 730, 29.0),
        (60584, "STARLINK-32204", "2024-150", date(2024, 8, 20), "O", None, "v2", 730, 29.0),
        (100001, "STARLINK-38128", "2026-160", date(2026, 7, 14), "O", None, "v2", 575, 29.0),
    ]


def test_foto_idempotente(con, muestras, tmp_path):
    transformar.cargar_orbitas(con, muestras / "starlink.json")
    for _ in range(2):
        foto = transformar.guardar_foto(con, date(2026, 12, 26), tmp_path)
    assert [a.name for a in tmp_path.iterdir()] == ["2026-12-26.parquet"]
    relacion = con.sql(f"from '{foto.as_posix()}'")
    assert relacion.columns == ["norad", "nombre", "lanzamiento", "epoca", "altura_km", "inclinacion", "bstar"]
    assert len(relacion.fetchall()) == 5


def lanzamiento(designador, vuelo):
    return {
        "launch_designator": designador, "name": "Falcon 9 | X", "net": "2024-08-20T13:20:00Z",
        "mission": {"name": "X"}, "pad": {"location": {"name": "Cabo"}},
        "rocket": {"launcher_stage": [{"launcher_flight_number": vuelo, "launcher": {"serial_number": "B1"}}]},
    }


def test_lanzamientos_se_actualizan(con, tmp_path):
    guardados, crudo = tmp_path / "g.parquet", tmp_path / "l.json"
    for resultados in ([lanzamiento("2024-150", 1), lanzamiento("2024-151", 2), lanzamiento(None, 9)],
                       [lanzamiento("2024-150", 7)]):
        crudo.write_text(json.dumps({"results": resultados}))
        transformar.cargar_lanzamientos(con, [crudo], guardados)
    assert con.sql("select lanzamiento, vuelo from lanzamientos order by 1").fetchall() == [
        ("2024-150", 7), ("2024-151", 2)]
    assert con.execute(f"select count(*) from '{guardados.as_posix()}'").fetchone() == (2,)


def test_lanzamiento_completo(con, muestras, tmp_path):
    transformar.cargar_lanzamientos(con, [muestras / "lanzamientos_0.json"], tmp_path / "g.parquet")
    fila = con.execute("select * exclude fecha, fecha::date from lanzamientos where lanzamiento = '2019-074'").fetchone()
    assert fila == ("2019-074", "Starlink 1", "Cape Canaveral SFS, FL, USA", "B1048", 4, date(2019, 11, 11))
