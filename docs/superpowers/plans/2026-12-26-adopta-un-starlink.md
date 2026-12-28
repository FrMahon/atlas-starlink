# Adoptá un Starlink: plan de construcción

> **Nota del 2026-12-28:** el proyecto pasó a llamarse **Atlas Starlink** y es solo de visualización: ya no se adoptan
> satélites ni se les pone nombre. Este documento queda como se escribió.


**Goal:** Una página con un mundo 3D donde cada persona adopta el Starlink que tiene más cerca y sigue su vida, alimentada por un pipeline diario.

**Architecture:** Dagster corre una vez por día en GitHub Actions, guarda las respuestas crudas, arma con DuckDB una foto diaria y un historial, controla la calidad y escribe JSON estáticos. La página los lee y calcula las posiciones en vivo en un Web Worker; Three.js dibuja. El historial vive en la rama `datos`.

**Tech Stack:** Python 3.12, Dagster 1.13, DuckDB 2.0, pytest; JavaScript sin framework, three 0.188, satellite.js 7.2, esbuild, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-26-adopta-un-starlink-design.md`

## Global Constraints

- Gratis: sin servidor, claves ni APIs pagas.
- Dagster y DuckDB piden Python 3.11 o más; el del sistema es 3.10. Crear `.venv` con un Python 3.12 (por ejemplo, el que instala `uv python install 3.12`).
- CelesTrak: una descarga por corrida; ante cualquier respuesta distinta de 200, cortar sin reintentar.
- Launch Library 2: máximo 15 pedidos por hora sin clave.
- User-Agent genérico (`Mozilla/5.0 (compatible; daily-fetch)`), sin nombre, correo ni proyecto.
- GCAT es CC BY 4.0: citar a Jonathan McDowell. Citar también CelesTrak, The Space Devs y NASA.
- Sin logos de SpaceX; aviso visible: "Proyecto independiente, sin relación con SpaceX."
- Textos en español rioplatense, sin jerga orbital.
- La ubicación no sale del navegador. El nombre se escribe con `textContent`, nunca como HTML.
- Commits con la identidad noreply ya configurada, con Claude como coautor y mensajes `tipo(ámbito): qué hace`.
- Permiso del usuario antes de crear el remoto, de cada push y de activar Pages.

## Review Focus

1. Link compartido de un satélite que ya cayó: ficha de despedida, no un error (Tarea 8).
2. Ubicación denegada o no disponible: se ofrece elegir ciudad, sin quedar trabado (Tarea 8).
3. Pipeline parado varios días: aviso con la fecha del dato desde los 3 días (Tarea 8).
4. Nombre del link con HTML o larguísimo: se ve como texto, cortado a 30 caracteres (Tarea 8).
5. Satélite recién lanzado que GCAT todavía no tiene: nace con la fecha del lanzamiento (Tarea 3).

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `pipeline/fuentes.py` | Descargar y guardar crudo |
| `pipeline/transformar.py` | Limpiar, foto diaria, estados |
| `pipeline/controles.py` | Reglas de calidad |
| `pipeline/publicar.py` | JSON para la página |
| `pipeline/definitions.py` | Assets y checks de Dagster |
| `site/js/orbitas.js` | Cálculo puro: posición, luz, cercanía |
| `site/js/trabajador.js` | Web Worker |
| `site/js/mundo.js` | Escena de Three.js |
| `site/js/ficha.js`, `site/js/enlace.js` | Frases de la ficha; link y nombre guardado |
| `site/js/main.js` | Une todo |
| `.github/workflows/diario.yml` | Corrida diaria y publicación |

Datos locales, ignorados por git: `datos/crudo/AAAA-MM-DD/`, `datos/fotos/AAAA-MM-DD.parquet`, `datos/lanzamientos.parquet`, `site/datos/`.

---

### Task 1: Descargar las tres fuentes

**Files:** Create `pyproject.toml`, `.gitignore`, `pipeline/__init__.py`, `pipeline/fuentes.py`; Test `tests/test_fuentes.py`

**Produces:**
- `class FuenteError(Exception)`
- `descargar(url: str, destino: Path) -> Path`
- `bajar_celestrak(crudo: Path) -> Path` → `starlink.json`
- `bajar_gcat(crudo: Path) -> Path` → `satcat.tsv`
- `bajar_lanzamientos(crudo: Path, hay_guardados: bool) -> list[Path]` → `lanzamientos_<offset>.json`

- [ ] **Paso 1: Tests**, con un `http.server` local:
  - `test_no_vuelve_a_bajar`: dos llamadas con el mismo destino hacen un solo pedido.
  - `test_error_no_deja_archivo`: ante un 403 lanza `FuenteError`, hace un solo pedido y `destino.exists()` es falso.
  - `test_lanzamientos_incremental`: con `hay_guardados=True` pide una página; con `False`, sigue mientras `next` no sea nulo.
- [ ] **Paso 2:** `pytest tests/test_fuentes.py` falla por módulo inexistente.
- [ ] **Paso 3: Implementar** con `urllib`. Escribir a `.parcial` y renombrar al final. URLs:
  - `https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=json`
  - `https://planet4589.org/space/gcat/tsv/cat/satcat.tsv`
  - `https://ll.thespacedevs.com/2.3.0/launches/previous/?lsp__name=SpaceX&limit=100&offset=N&mode=detailed`
- [ ] **Paso 4:** Los tests pasan. Una corrida real deja las tres fuentes en `datos/crudo/<hoy>/`.
- [ ] **Paso 5:** Commit `Descarga de las tres fuentes`.

### Task 2: Limpiar y guardar la foto diaria

**Files:** Create `pipeline/transformar.py`; Test `tests/test_transformar.py`, `tests/muestras/` (5 satélites, 3 lanzamientos y 6 filas de GCAT)

**Produces** (`con` es una conexión DuckDB):
- `cargar_orbitas(con, archivo)` → tabla `orbitas`: `norad, nombre, lanzamiento, epoca, altura_km` más los campos orbitales originales
- `cargar_catalogo(con, archivo)` → `catalogo`: `norad, nombre, lanzamiento, nacimiento DATE, estado_gcat, caida DATE`
- `cargar_lanzamientos(con, archivos, guardados: Path)` → `lanzamientos`: `lanzamiento, mision, fecha, base, propulsor, vuelo`
- `guardar_foto(con, dia: date, carpeta: Path) -> Path` con `norad, nombre, lanzamiento, epoca, altura_km, inclinacion, bstar`

- [ ] **Paso 1: Tests**
  - `test_altura`: `MEAN_MOTION` 15.2 da `6378.137 + altura == (398600.4418 / n**2) ** (1/3)`, con n en rad/s.
  - `test_lanzamiento`: `OBJECT_ID` `2024-150G` da `2024-150`.
  - `test_catalogo`: solo filas con `Type` que empieza en `P` y `Name` que empieza en `Starlink`; `2026 Jul 11` da `2026-07-11`; `-` da nulo; una fecha con `?` al final se acepta.
  - `test_foto_idempotente`: guardar dos veces el mismo día deja un archivo con las mismas filas.
  - `test_lanzamientos_se_actualizan`: si llega de nuevo un designador guardado, gana el nuevo; sin designador, se descarta.
- [ ] **Paso 2:** Fallan. **Paso 3:** Implementar en SQL. **Paso 4:** Pasan.
- [ ] **Paso 5:** Con los datos reales, todos los satélites encuentran lanzamiento (el 2026-12-26 fueron 11.156 de 11.156). Commit `Foto diaria y cruce de fuentes`.

### Task 3: Estado de cada satélite

**Files:** Modify `pipeline/transformar.py`; Test `tests/test_estados.py`

**Produces:** `calcular_estados(con, carpeta_fotos: Path, hoy: date)` → tabla `satelites`: `norad, nombre, lanzamiento, nacimiento, caida, altura_km, estado`, una fila por satélite visto alguna vez en fotos o catálogo.

Reglas, en orden. Se compara con la foto más cercana a 7 días atrás, entre 5 y 9:

| Estado | Condición |
|---|---|
| `reentrado` | GCAT dice `R` |
| `sin_datos` | No está en la foto de hoy, o su época tiene más de 7 días |
| `bajando` | Perdió 5 km o más; o, sin foto anterior, está a menos de 300 km y nació hace más de 180 días |
| `subiendo` | Ganó 5 km o más |
| `sin_historia` | No hay foto para comparar |
| `estable` | El resto |

- [ ] **Paso 1: Tests:** uno por fila de la tabla, más `test_desaparecido_no_es_caido` (falta hoy y GCAT dice `O` → `sin_datos`) y `test_recien_lanzado_sin_gcat` (nacimiento igual a la fecha del lanzamiento).
- [ ] **Paso 2:** Fallan. **Paso 3:** Implementar. **Paso 4:** Pasan.
- [ ] **Paso 5:** Commit `Estado de cada satélite`.

### Task 4: Controles de calidad

**Files:** Create `pipeline/controles.py`; Test `tests/test_controles.py`

**Produces:** `controlar(con, foto_anterior: Path | None) -> list[Control]`, con `Control(nombre: str, ok: bool, grave: bool, detalle: str)`

| Control | Pasa si | Grave |
|---|---|---|
| `cantidad` | Entre 90 % y 110 % de la foto anterior; sin anterior, al menos 8.000 | sí |
| `sin_duplicados` | Ningún `norad` repetido | sí |
| `alturas` | 99,9 % entre 100 y 2.000 km | sí |
| `con_lanzamiento` | 99 % o más con lanzamiento | sí |
| `frescura` | Mediana de la época de hasta 2 días | sí |
| `catalogo_al_dia` | Hasta 10 % sin fila en GCAT | no |

- [ ] **Paso 1: Tests:** un caso que pasa y uno que falla por control. **Paso 2:** Fallan. **Paso 3:** Implementar. **Paso 4:** Pasan, y los datos reales también.
- [ ] **Paso 5:** Commit `Controles de calidad`.

### Task 5: Archivos para la página

**Files:** Create `pipeline/publicar.py`; Test `tests/test_publicar.py`

**Produces:** `publicar(con, carpeta_fotos: Path, destino: Path, controles: list[Control]) -> None`. Escribe en una carpeta temporal y reemplaza `destino` solo al terminar:

- `flota.json`: `{generado, campos: [...], filas: [[...]]}`, solo satélites de la foto de hoy. Campos: `norad, nombre, lanzamiento, estado` y los que necesita `json2satrec` con sus nombres originales.
- `lanzamientos.json`: `{"2024-150": {mision, fecha, base, propulsor, vuelo, vuelos_totales, en_orbita, caidos}}`, solo los que llevaron Starlink. `vuelos_totales` es el máximo `vuelo` del propulsor.
- `vidas/2024-150.json`: `{"<norad>": {nombre, nacimiento, caida, estado, alturas: [["AAAA-MM-DD", km]]}}`, incluidos los caídos.
- `resumen.json`: `{generado, en_orbita, bajando, reentrados, dias_de_historia, controles}`

- [ ] **Paso 1: Tests:** `test_caido_en_vidas_pero_no_en_flota`, `test_hermanos` (`en_orbita + caidos` coincide con los del lanzamiento), `test_falla_no_pisa_lo_anterior` (una excepción a mitad deja intacto `destino`), `test_json_sin_nan`.
- [ ] **Paso 2:** Fallan. **Paso 3:** Implementar. **Paso 4:** Pasan. Medir `flota.json` con gzip; si supera 1 MB, recortar decimales sin que la posición cambie más de 1 km.
- [ ] **Paso 5:** Commit `Archivos para la página`.

### Task 6: Orquestar con Dagster

**Files:** Create `pipeline/definitions.py`; Test `tests/test_definitions.py`

**Produces:** `defs: Definitions` con los assets `crudo_orbitas, crudo_catalogo, crudo_lanzamientos, foto_diaria, satelites, archivos_pagina` y los controles como asset checks. Los graves usan `blocking=True` y frenan `archivos_pagina`. La carpeta base sale de la variable `ADOPTA_DATOS`, por defecto `datos`.

- [ ] **Paso 1: Tests:** `test_corrida_completa` con las muestras y el mínimo de cantidad ajustado; `test_control_grave_frena` (con duplicados, `archivos_pagina` no se materializa y lo publicado antes sigue igual).
- [ ] **Paso 2:** Fallan. **Paso 3:** Implementar llamando a las funciones anteriores, sin lógica propia. **Paso 4:** Pasan.
- [ ] **Paso 5:** `dagster job execute -m pipeline.definitions -j diario` termina bien con datos reales. Commit `Pipeline orquestado con Dagster`.

### Task 7: Mundo 3D

**Files:** Create `package.json`, `site/index.html`, `site/estilo.css`, `site/js/orbitas.js`, `site/js/trabajador.js`, `site/js/mundo.js`, `site/js/main.js`, `site/img/`; Test `site/tests/orbitas.test.js`

**Produces:**
- `orbitas.js`: `aSatrec(fila, campos)`, `calcular(satrecs, fecha, posiciones: Float32Array, luz: Float32Array)`, `direccionSol(fecha) -> [x,y,z]`, `masCercano(satrecs, fecha, lat, lon) -> {indice, distanciaKm, elevacion}`
- `mundo.js`: `crearMundo(canvas) -> {actualizar(posA, posB, luz, mezcla, sol), elegir(indice), resaltar(indices), hilo(lat, lon, indice), seguir(indice), alTocar(fn)}`
- Escena fija a la Tierra: radio 1 = 6378,137 km; `x = ecef.x, y = ecef.z, z = -ecef.y`.

- [ ] **Paso 1: Tests** de `orbitas.js`:
  - Latitud 0 y longitud 0 quedan en `[1,0,0]`; el polo norte en `[0,1,0]`.
  - En el equinoccio el sol tiene `|y| < 0.02`.
  - Un satélite detrás de la Tierra respecto del sol tiene luz 0; delante, 1.
  - `masCercano` elige el de menor distancia entre los que están a más de 25° de altura; si no hay, el de menor distancia de todos.
  - Una órbita que no se puede calcular se saltea y nunca se elige.
- [ ] **Paso 2:** `node --test site/tests` falla. **Paso 3:** Implementar con `json2satrec`, `sunPos` y `shadowFraction` de satellite.js. **Paso 4:** Pasan.
- [ ] **Paso 5: Worker.** Calcula un cuadro por segundo real y uno por adelantado; la escena interpola. Velocidades ×1, ×10 y ×60, pausa y "Ahora".
- [ ] **Paso 6: Escena.**
  - Tierra con shader propio que mezcla día y noche según el sol. Texturas de NASA reducidas a 4096×2048 (2048×1024 en celular): `BlackMarble_2016_01deg.jpg` y `world.topo.200401.3x5400x2700.jpg`, de `assets.science.nasa.gov`.
  - Satélites en un solo `Points`; el brillo sale de `luz`.
  - Color reservado: el tuyo `#ff6b2c`, los hermanos `#ffe2a8`, el resto blanco frío.
  - Girar y acercar con `OrbitControls`; tocar elige el punto más cercano a menos de 16 px, sin elegir los tapados por la Tierra.
- [ ] **Paso 7:** `npm run build` empaqueta con esbuild `main.js` y `trabajador.js` en `site/build/`. Revisar con Playwright a 1316×802 y 390×844: consola sin errores, y capturas de la Tierra de día y de noche.
- [ ] **Paso 8:** Commit `Mundo 3D con luz real`. **Mostrarle las capturas al usuario antes de seguir.**

### Task 8: Adoptar y ver la vida del satélite

**Files:** Create `site/js/ficha.js`, `site/js/enlace.js`, `site/js/ciudades.js`; Modify `site/js/main.js`, `site/index.html`, `site/estilo.css`; Test `site/tests/ficha.test.js`, `site/tests/enlace.test.js`

**Produces:**
- `enlace.js`: `armar({norad, lanzamiento, nombre}) -> string`, `leer(search) -> {norad, lanzamiento, nombre} | null`, `limpiarNombre(texto) -> string`
- `ficha.js`: `frases(vida, lanzamiento, hoy) -> string[]`, `avisoAtraso(generado, hoy) -> string | null`
- `ciudades.js`: `CIUDADES: [nombre, lat, lon][]`, con las 24 capitales argentinas, Bahía Blanca y unas 40 ciudades del mundo

- [ ] **Paso 1: Tests**
  - `armar` y `leer` son inversas, también con tildes y emojis.
  - `leer` da `null` si `norad` no es un entero positivo o `lanzamiento` no cumple `^\d{4}-\d{3}$`.
  - `limpiarNombre('<img src=x>')` conserva el texto; uno de 200 caracteres queda en 30; los saltos de línea se quitan.
  - `frases` de un `reentrado` cuenta cuántos días vivió y cuándo se quemó, sin altura actual.
  - `frases` de un `sin_historia` dice "Todavía estoy aprendiendo cómo se mueve."
  - `frases` incluye cohete, número de vuelo, y hermanos en órbita y caídos; con uno solo usa singular.
  - `avisoAtraso` da `null` hasta los 3 días y después una frase con la fecha.
- [ ] **Paso 2:** Fallan. **Paso 3:** Implementar. **Paso 4:** Pasan.
- [ ] **Paso 5: Recorrido.** Entrada con "Usar mi ubicación" y selector de ciudad; hilo de luz; la cámara sube y sigue al satélite; nombre; link para compartir. Se guarda en `localStorage` y, si falla, todo sigue andando.
- [ ] **Paso 6: Ficha.** Frases, línea de altura desde 2 días de historia, botón "Ver a sus hermanos" y filtro "Los que están cayendo".
- [ ] **Paso 7: Playwright:** ubicación denegada; link de un satélite caído; sin WebGL (ficha y búsqueda andan); solo teclado; movimiento reducido (sin vuelo de cámara).
- [ ] **Paso 8:** Commit `Adopción y ficha`.

### Task 9: Publicación

**Files:** Create `.github/workflows/diario.yml`, `README.md`, `LICENSE`; Modify `site/index.html`

- [ ] **Paso 1: Workflow** diario y manual:
  1. Tests de Python y de JavaScript.
  2. Trae `fotos/` y `lanzamientos.parquet` de la rama `datos`; si no existe, la crea.
  3. Corre Dagster; sube el crudo como artefacto con 30 días de retención.
  4. Guarda la foto nueva en `datos` y publica `site/` en Pages. Si algo falla antes, no se publica.
  5. Permisos mínimos por job, `concurrency` para no pisarse, acciones fijadas por hash.
- [ ] **Paso 2: Página:** créditos y licencias, aviso de independencia, título, descripción e imagen para compartir.
- [ ] **Paso 3: README:** qué es, captura, diagrama del pipeline, controles, cómo correrlo y límites conocidos.
- [ ] **Paso 4:** Buscar datos personales y claves en archivos e historial. Commit `Workflow diario y documentación`.
- [ ] **Paso 5: Con permiso del usuario:** crear `FrMahon/adopta-un-starlink`, push y activar Pages.
- [ ] **Paso 6:** Seguir la primera corrida. **Riesgo:** CelesTrak podría rechazar a los servidores de GitHub. Si responde 403, no insistir y llevarle las opciones al usuario.
- [ ] **Paso 7:** Probar la página publicada en un celular real.
