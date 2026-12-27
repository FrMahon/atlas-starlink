"""Prepara las imágenes de la Tierra (NASA, dominio público). Se corre a mano; pide Pillow y NumPy.

uso: python herramientas/texturas.py <dia.jpg> <carpeta con las 8 partes de la noche>
  dia:   bmng/bmng-topography-bathymetry/january/world.topo.bathy.200401.3x21600x10800.jpg
  noche: imagerecords/144000/144898/BlackMarble_2016_A1.jpg, y también B1 a D1 y A2 a D2
  todas en https://assets.science.nasa.gov/content/dam/science/esd/eo/images/

Deja imágenes enteras para verla de lejos y 16 x 8 mosaicos para verla de cerca. De la noche quedan solo las luces, en gris.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
COLUMNAS, FILAS = 16, 8
LADO, BORDE = 1350, 4  # píxeles de más en cada mosaico, para que no se note la unión
ANCHO = COLUMNAS * LADO
IMG = Path("site/img")

dia = Image.open(sys.argv[1]).convert("RGB").filter(ImageFilter.UnsharpMask(radius=2, percent=70, threshold=2))
assert dia.width == ANCHO

parte = ANCHO // 4
noche = np.empty((parte * 2, ANCHO, 3), np.float32)
for i, letra in enumerate("ABCD"):
    for j in (0, 1):
        with Image.open(Path(sys.argv[2]) / f"BlackMarble_2016_{letra}{j + 1}.jpg") as foto:
            noche[j * parte:(j + 1) * parte, i * parte:(i + 1) * parte] = foto.convert("RGB").resize((parte, parte), Image.BOX)
# el terreno es azulado y tenue; lo que sobra en rojo y verde son luces
terreno = np.minimum(noche[..., 2] / 1.5, 52)
fuerza = np.clip((noche[..., :2].max(axis=2) - terreno) / (255 - 52), 0, 1)
luces = Image.fromarray((fuerza * 255).astype(np.uint8))

for medida, ancho in (("grande", 4096), ("chica", 2048)):
    dia.resize((ancho, ancho // 2), Image.LANCZOS).save(IMG / f"dia-{medida}.webp", quality=80, method=6)
    luces.resize((ancho, ancho // 2), Image.BOX).save(IMG / f"noche-{medida}.webp", quality=82, method=6)

# el halo de las ciudades: uno angosto y otro ancho. Va con raíz para no perder los tenues; la página lo eleva al cuadrado
brillo = Image.fromarray((fuerza ** 1.6 * 255).astype(np.uint8)).resize((ANCHO // 4, ANCHO // 8), Image.BOX)
halo = sum(peso * np.asarray(brillo.filter(ImageFilter.GaussianBlur(radio)), np.float32) / 255 for radio, peso in ((1.75, .6), (6.5, .9)))
halo = Image.fromarray((np.sqrt(np.clip(halo, 0, 1)) * 255).astype(np.uint8))
halo.resize((2048, 1024), Image.LANCZOS).save(IMG / "resplandor.webp", quality=85, method=6)

(IMG / "mosaicos").mkdir(exist_ok=True)
for nombre, imagen, calidad in (("dia", dia, 74), ("noche", luces, 70)):
    datos = np.asarray(imagen)
    # la izquierda del mapa sigue en la derecha; arriba y abajo se repite el borde
    alrededor, nada = (BORDE, BORDE), [(0, 0)] * (datos.ndim - 2)
    datos = np.pad(np.pad(datos, [(0, 0), alrededor, *nada], "wrap"), [alrededor, (0, 0), *nada], "edge")
    for fila in range(FILAS):
        for columna in range(COLUMNAS):
            y, x = fila * LADO, columna * LADO
            Image.fromarray(datos[y:y + LADO + 2 * BORDE, x:x + LADO + 2 * BORDE]).save(
                IMG / "mosaicos" / f"{nombre}-{columna}-{fila}.webp", quality=calidad, method=5)
