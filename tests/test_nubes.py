import io

import numpy as np
import pytest
from PIL import Image

from pipeline import nubes

MAR, NUBE, ARENA, HIELO, SIN_DATO = (15, 25, 60), (250, 250, 250), (200, 165, 110), (245, 245, 250), (0, 0, 0)


def imagen(*colores):
    """Una franja de 40x40 por color."""
    return Image.fromarray(np.concatenate([np.full((40, 40, 3), c, np.uint8) for c in colores], axis=1))


def valores(mascara):
    datos = np.asarray(mascara)
    return [int(datos[20, 20 + 40 * i]) for i in range(datos.shape[1] // 40)]


def test_nube_si_todo_lo_demas_no():
    foto = imagen(NUBE, MAR, ARENA, HIELO, SIN_DATO)
    suelo = imagen(MAR, MAR, ARENA, HIELO, ARENA)
    nube, mar, arena, hielo, vacio = valores(nubes.mascara([foto], suelo))
    assert nube > 240
    assert max(mar, arena, hielo, vacio) < 15


def test_el_reflejo_del_sol_se_borra_con_el_otro_satelite():
    reflejo, limpio = imagen(NUBE, (150, 150, 155)), imagen(NUBE, MAR)
    nube, mar = valores(nubes.mascara([reflejo, limpio], imagen(MAR, MAR)))
    assert nube > 240 and mar < 15


def test_si_un_satelite_no_paso_vale_el_otro():
    assert valores(nubes.mascara([imagen(SIN_DATO), imagen(NUBE)], imagen(MAR)))[0] > 240


def test_una_imagen_vacia_se_rechaza(tmp_path):
    """Cuando un satélite no publicó, la NASA responde bien pero manda todo negro."""
    archivo = tmp_path / "a.jpg"
    imagen(SIN_DATO).save(archivo)
    with pytest.raises(nubes.SinNubes):
        nubes.preparar([archivo], tmp_path / "salida.webp", ancho=40)


def test_prepara_el_archivo(tmp_path):
    archivo = tmp_path / "a.jpg"
    imagen(NUBE, MAR).save(archivo, quality=95)
    nubes.preparar([archivo], tmp_path / "salida.webp", ancho=80)
    with Image.open(io.BytesIO((tmp_path / "salida.webp").read_bytes())) as salida:
        assert salida.size == (80, 40)
