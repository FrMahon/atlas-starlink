import json
import shutil

import dagster as dg
import pytest

from PIL import Image

from pipeline import definitions, nubes
from pipeline.fuentes import FuenteError


@pytest.fixture
def corrida(muestras, tmp_path, monkeypatch):
    """Corre el pipeline con las muestras ya descargadas: no sale a internet."""
    monkeypatch.setenv("ADOPTA_DATOS", str(tmp_path / "datos"))
    monkeypatch.setenv("ADOPTA_SALIDA", str(tmp_path / "salida"))
    monkeypatch.setattr(definitions, "MINIMO_SATELITES", 5)

    def sin_internet(crudo, dia):
        raise FuenteError("la NASA no responde")

    monkeypatch.setattr(nubes, "bajar", sin_internet)

    def correr(dia, orbitas=None, sin=""):
        monkeypatch.setenv("ADOPTA_DIA", dia)
        crudo = tmp_path / "datos" / "crudo" / dia
        shutil.copytree(muestras, crudo, ignore=shutil.ignore_patterns(sin))
        if orbitas:
            (crudo / "starlink.json").write_text(json.dumps(orbitas))
        trabajo = definitions.defs.resolve_job_def("diario")
        resultado = trabajo.execute_in_process(raise_on_error=False)
        hechos = {e.asset_key.to_user_string() for e in resultado.get_asset_materialization_events()}
        return resultado, hechos

    return correr, tmp_path


def test_corrida_completa(corrida):
    correr, carpeta = corrida
    resultado, hechos = correr("2026-12-26")
    assert resultado.success
    assert hechos == {"crudo_orbitas", "crudo_catalogo", "crudo_lanzamientos", "tablas", "foto_diaria",
                      "satelites", "nubes_de_ayer", "archivos_pagina"}
    assert (carpeta / "datos" / "fotos" / "2026-12-26.parquet").exists()
    assert json.loads((carpeta / "salida" / "flota.json").read_text(encoding="utf-8"))["generado"] == "2026-12-26"
    assert len(resultado.get_asset_check_evaluations()) == 6
    assert not (carpeta / "salida" / "nubes.webp").exists()  # sin nubes se publica igual


def test_publica_las_nubes_de_ayer(corrida, monkeypatch):
    correr, carpeta = corrida
    pedidos = []

    def bajar(crudo, dia):
        pedidos.append(str(dia))
        Image.new("RGB", (80, 40), "white").save(crudo / "nubes.jpg")
        return [crudo / "nubes.jpg"]

    monkeypatch.setattr(nubes, "bajar", bajar)
    resultado, _ = correr("2026-12-26")
    assert resultado.success and pedidos == ["2026-12-25"]
    assert (carpeta / "salida" / "nubes.webp").exists()


def test_control_grave_frena(corrida, muestras):
    correr, carpeta = corrida
    correr("2026-12-25")
    antes = (carpeta / "salida" / "flota.json").read_bytes()
    orbitas = json.loads((muestras / "starlink.json").read_text())
    resultado, hechos = correr("2026-12-26", orbitas[:4] + orbitas[:1])
    assert not resultado.success
    assert "tablas" in hechos and not hechos & {"foto_diaria", "satelites", "archivos_pagina"}
    assert not (carpeta / "datos" / "fotos" / "2026-12-26.parquet").exists()
    assert (carpeta / "salida" / "flota.json").read_bytes() == antes


def test_control_leve_avisa_pero_no_frena(corrida, muestras):
    correr, carpeta = corrida
    orbitas = json.loads((muestras / "starlink.json").read_text())
    for i in range(3):
        orbitas.append(orbitas[0] | {"NORAD_CAT_ID": 200000 + i})
    resultado, hechos = correr("2026-12-26", orbitas)
    avisos = {e.check_name: e.severity for e in resultado.get_asset_check_evaluations() if not e.passed}
    assert resultado.success and "archivos_pagina" in hechos
    assert avisos == {"catalogo_al_dia": dg.AssetCheckSeverity.WARN}


def test_satelites_sin_su_cohete_avisan_pero_no_frenan(corrida, muestras):
    correr, _ = corrida
    orbitas = json.loads((muestras / "starlink.json").read_text())
    orbitas[0]["OBJECT_ID"] = "2026-999A"  # despegó mientras Launch Library no respondía
    resultado, hechos = correr("2026-12-26", orbitas)
    avisos = {e.check_name: e.severity for e in resultado.get_asset_check_evaluations() if not e.passed}
    assert resultado.success and "archivos_pagina" in hechos
    assert avisos["con_lanzamiento"] == dg.AssetCheckSeverity.WARN


@pytest.fixture
def sin_launch_library(monkeypatch):
    def rechazar(crudo, hay_guardados):
        raise FuenteError("respondió 429")

    monkeypatch.setattr(definitions.fuentes, "bajar_lanzamientos", rechazar)


def test_sin_launch_library_ni_guardado_frena(corrida, sin_launch_library):
    correr, _ = corrida
    resultado, _ = correr("2026-12-26", sin="lanzamientos_*")
    assert not resultado.success


def test_sin_launch_library_sigue_con_lo_guardado(corrida, request):
    correr, carpeta = corrida
    assert correr("2026-12-25")[0].success
    request.getfixturevalue("sin_launch_library")
    resultado, hechos = correr("2026-12-26", sin="lanzamientos_*")
    assert resultado.success and "archivos_pagina" in hechos
    assert (carpeta / "datos" / "fotos" / "2026-12-26.parquet").exists()
    vida = json.loads(next((carpeta / "salida").glob("lanzamientos.json")).read_text(encoding="utf-8"))
    assert vida and all(l["propulsor"] for l in vida.values())
