"""Prepara las imágenes de la Tierra (NASA, dominio público). Se corre a mano; pide Pillow y NumPy.

uso: python herramientas/texturas.py <dia.jpg> <noche.jpg>
  dia:   world.topo.200401.3x5400x2700.jpg   noche: BlackMarble_2016_01deg.jpg
  ambas en https://assets.science.nasa.gov/content/dam/science/esd/eo/images/
"""

import sys

import numpy as np
from PIL import Image, ImageFilter

MAR = np.array([22, 66, 112])  # en la foto original el mar es casi negro

dia, noche = (Image.open(ruta).convert("RGB") for ruta in sys.argv[1:3])
foto = np.asarray(dia, dtype=np.float32)
rojo, verde, azul = foto[..., 0], foto[..., 1], foto[..., 2]
# mar abierto: azul y oscuro; mar poco profundo: casi sin rojo
es_mar = ((azul > verde + 4) & (rojo < 60)) | (rojo < 14)
mascara = Image.fromarray((es_mar * 255).astype("uint8")).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
peso = np.asarray(mascara, dtype=np.float32)[..., None] / 255
dia = Image.fromarray(np.clip(foto * (1 - peso) + (MAR + foto * 0.5) * peso, 0, 255).astype("uint8"))

for nombre, imagen in (("dia", dia), ("noche", noche)):
    for medida, ancho in (("grande", 4096), ("chica", 2048)):
        ancho = min(ancho, imagen.width)
        imagen.resize((ancho, ancho // 2), Image.LANCZOS).save(f"site/img/{nombre}-{medida}.webp", quality=80, method=6)
