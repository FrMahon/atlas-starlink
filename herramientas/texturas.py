"""Prepara las imágenes de la Tierra (NASA, dominio público). Se corre a mano; pide Pillow y NumPy.

uso: python herramientas/texturas.py <dia.jpg> <noche.jpg>
  dia:   bmng/bmng-topography-bathymetry/january/world.topo.bathy.200401.3x21600x10800.jpg
  noche: imagerecords/144000/144898/BlackMarble_2016_3km.jpg
  ambas en https://assets.science.nasa.gov/content/dam/science/esd/eo/images/

Deja una imagen entera para verla de lejos y 16 x 8 mosaicos para verla de cerca.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
COLUMNAS, FILAS = 16, 8
BORDE = 4  # píxeles de más en cada mosaico, para que no se note la unión
IMG = Path("site/img")

dia, noche = (Image.open(ruta).convert("RGB") for ruta in sys.argv[1:3])
dia = dia.filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=2))

for nombre, imagen in (("dia", dia), ("noche", noche)):
    for medida, ancho in (("grande", 4096), ("chica", 2048)):
        imagen.resize((ancho, ancho // 2), Image.LANCZOS).save(IMG / f"{nombre}-{medida}.webp", quality=80, method=6)

(IMG / "mosaicos").mkdir(exist_ok=True)
for nombre, imagen, calidad in (("dia", dia, 74), ("noche", noche, 70)):
    datos = np.asarray(imagen)
    # la izquierda del mapa sigue en la derecha; arriba y abajo se repite el borde
    datos = np.pad(np.pad(datos, ((0, 0), (BORDE, BORDE), (0, 0)), "wrap"), ((BORDE, BORDE), (0, 0), (0, 0)), "edge")
    lado = imagen.width // COLUMNAS
    assert lado * COLUMNAS == imagen.width or nombre == "noche"
    for fila in range(FILAS):
        for columna in range(COLUMNAS):
            y, x = (round(i * imagen.width / COLUMNAS) for i in (fila, columna))
            parte = datos[y:y + lado + 2 * BORDE, x:x + lado + 2 * BORDE]
            Image.fromarray(parte).save(IMG / "mosaicos" / f"{nombre}-{columna}-{fila}.webp", quality=calidad, method=5)
