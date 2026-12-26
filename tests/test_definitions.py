import json
import shutil

import dagster as dg
import pytest

from pipeline import definitions


@pytest.fixture
def corrida(muestras, tmp_path, monkeypatch):
    """Corre el pipeline con las muestras ya descargadas: no sale a internet."""
    monkeypatch.setenv("ADOPTA_DATOS", str(tmp_path / "datos"))
    monkeypatch.setenv("ADOPTA_SALIDA", str(tmp_path / "salida"))
    monkeypatch.setattr(definitions, "MINIMO_SATELITES", 5)

    def correr(dia, orbitas=None):
        monkeypatch.setenv("ADOPTA_DIA", dia)
        crudo = tmp_path / "datos" / "crudo" / dia
        shutil.copytree(muestras, crudo)
        if orbitas:
            (crudo / "starlink.json").write_text(json.dumps(orbitas))
        trabajo = definitions.defs.resolve_implicit_global_asset_job_def()
        resultado = trabajo.execute_in_process(raise_on_error=False)
        hechos = {e.asset_key.to_user_string() for e in resultado.get_asset_materialization_events()}
        return resultado, hechos

    return correr, tmp_path


def test_corrida_completa(corrida):
    correr, carpeta = corrida
    resultado, hechos = correr("2026-12-26")
    assert resultado.success
    assert hechos == {"crudo_orbitas", "crudo_catalogo", "crudo_lanzamientos", "tablas", "foto_diaria",
                      "satelites", "archivos_pagina"}
    assert (carpeta / "datos" / "fotos" / "2026-12-26.parquet").exists()
    resumen = json.loads((carpeta / "salida" / "resumen.json").read_text(encoding="utf-8"))
    assert resumen["generado"] == "2026-12-26" and len(resumen["controles"]) == 6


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
