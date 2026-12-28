<div align="center">

<img src="site/img/compartir.jpg" alt="Un satélite Starlink con sus paneles abiertos, sobre el mar" width="100%">

# Adoptá un Starlink

Encontrá el satélite que te está pasando más cerca, ponele nombre y seguí su vida en un mundo 3D.

[![Pruebas](https://img.shields.io/github/actions/workflow/status/FrMahon/adopta-un-starlink/pruebas.yml?branch=main&label=pruebas&labelColor=050818&color=0066ff)](https://github.com/FrMahon/adopta-un-starlink/actions/workflows/pruebas.yml)
![Python](https://img.shields.io/badge/Python-2b4f8f?logo=python&logoColor=white)
![DuckDB](https://img.shields.io/badge/DuckDB-2b4f8f?logo=duckdb&logoColor=white)
![Dagster](https://img.shields.io/badge/Dagster-2b4f8f)
![Three.js](https://img.shields.io/badge/Three.js-2b4f8f?logo=threedotjs&logoColor=white)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-0066ff?labelColor=050818)](LICENSE)

**[Abrir la página](https://frmahon.github.io/adopta-un-starlink/)** ·
[Cómo funciona](#cómo-funciona) ·
[Correrlo](#correrlo) ·
[Fuentes](#fuentes-y-licencias)

</div>

Un pipeline diario cruza cuatro fuentes públicas, guarda el historial de unos 11.000 satélites y publica una
página estática. No usa servidor, claves ni servicios pagos.

Proyecto independiente, sin relación con SpaceX.

## Capturas

| Seguirlo de cerca | Mirar sus partes |
|---|---|
| [![Un satélite Starlink sobre la Tierra, con sus números en vivo](docs/capturas/3-seguir.jpg)](docs/capturas/3-seguir.jpg) | [![Los láseres del satélite resaltados, con su explicación](docs/capturas/2-partes.jpg)](docs/capturas/2-partes.jpg) |
| Quién lo subió, a qué velocidad va y por dónde pasa en la próxima vuelta. | Para qué sirve cada pieza, qué está confirmado y qué no publicó SpaceX. |

## Qué se puede hacer

- **Adoptar** el más cercano a tu ubicación o a una ciudad, ponerle nombre y compartirlo con un link.
- **Volar con cualquiera.** El modelo cambia según sea V1, V2 Mini o V3.
- **Desarmarlo:** tocar cada parte, separar sus piezas y ver la fuente de cada dato.
- **Seguirlo en vivo:** velocidad, altura, recorrido y curiosidades, como cuántos amaneceres ve por día.
- **Verlo de verdad:** cuándo pasa por tu cielo de noche, y para dónde mirar.
- **Encontrar a los suyos:** los que subieron en el mismo cohete, o los que están cayendo.

La posición se calcula en el navegador, con el modelo SGP4. Tu ubicación no sale de ahí.

## Cómo funciona

Dagster orquesta el pipeline y GitHub Actions lo corre una vez por día.

```mermaid
flowchart TB
  A[CelesTrak<br>órbitas de hoy] --> T
  B[GCAT<br>nacimientos y caídas] --> T
  C[Launch Library 2<br>cohetes y vuelos] --> T
  T[Tablas en DuckDB] --> Q{Controles}
  Q -->|pasan| F[Foto diaria<br>en Parquet]
  Q -->|falla uno grave| X[Sigue publicada<br>la versión anterior]
  F --> S[Estado de<br>cada satélite]
  S --> P[JSON para la página]
  N[NASA GIBS<br>nubes de ayer] --> P

  classDef fuente fill:#2b4f8f,stroke:#0066ff,color:#ffffff
  classDef paso fill:#050818,stroke:#0066ff,color:#ffffff
  classDef salida fill:#0066ff,stroke:#050818,color:#ffffff
  class A,B,C,N fuente
  class T,Q,F,S,X paso
  class P salida
```

Antes de publicar, los datos pasan por seis controles:

| Control | Qué exige | Si falla |
|---|---|---|
| Cantidad | Hasta 10 % de diferencia con el día anterior | No publica |
| Duplicados | Ninguno | No publica |
| Alturas | 99,9 % entre 100 y 2.000 km | No publica |
| Frescura | La mitad de los datos, de 2 días o menos, y no de una fecha posterior | No publica |
| Lanzamiento | 99 % cruza con su cohete | Avisa |
| Catálogo | 90 % con ficha en GCAT | Avisa |

<details>
<summary><b>Decisiones del pipeline</b></summary>

- **Historial:** cada día se guarda una foto de la flota en Parquet, en la rama `datos`. Repetir un día
  reemplaza su foto, no la duplica.
- **Estado:** si un satélite sube, baja o se mantiene sale de comparar sus alturas en el tiempo. Que falte
  en CelesTrak no alcanza para darlo por caído: lo tiene que confirmar GCAT. Solo figura cayendo si ya está a
  menos de 300 km: más arriba puede estar cambiando de órbita.
- **Crudo:** la respuesta de cada fuente queda guardada 30 días, sin tocar.
- **Fuentes caídas:** si Launch Library no responde, se sigue con los lanzamientos ya guardados. Si falla
  CelesTrak o GCAT, ese día no se publica.
- **Nubes:** son un adorno. Si la NASA no responde, la página sale despejada.

</details>

<details>
<summary><b>Límites conocidos</b></summary>

- Los datos de órbita tienen hasta un día: la posición puede correrse algunos kilómetros.
- El historial empieza el día de la primera corrida. Hasta juntar algunos días, casi todos figuran sin historia.
- La hora en que pasa por tu cielo se calcula para los próximos 3 días. Es aproximada: los satélites corrigen su órbita.
- No predice cuándo ni dónde cae cada satélite.
- La altura de los últimos 90 días se publica día por día; la más vieja, una vez por semana. El historial completo
  queda en la rama `datos`.
- El lugar de las piezas chicas es aproximado, porque SpaceX no publica planos. En la escena el satélite está muy
  agrandado.

</details>

## Correrlo

Hace falta Python 3.12 y Node 20 o más nuevo.

```bash
python -m venv .venv && source .venv/bin/activate   # en Windows: .venv\Scripts\activate
pip install -e ".[dev]" -c versiones.txt
npm ci
dagster job execute -m pipeline.definitions -j diario   # baja los datos de hoy
npm run build
python -m http.server 8000 --directory site
```

Queda en http://localhost:8000.

| Para | Comando |
|---|---|
| Probar el pipeline | `python -m pytest` |
| Probar la página | `npm test` |
| Recorrerla en un navegador real | `npx playwright install chromium` y `npm run test:navegador` |
| Ver los assets en Dagster | `dagster dev -m pipeline.definitions` |

> [!NOTE]
> CelesTrak pide no bajar los mismos datos más de una vez cada dos horas. Con `ADOPTA_DIA=2026-12-26` se vuelve a
> procesar un día ya bajado sin pedirlo de nuevo.

## Estructura

```text
pipeline/           descarga, controles, transformación y publicación
site/               la página: HTML, estilos, imágenes y tipografía
└── js/             mundo 3D, órbitas y fichas
tests/              pruebas del pipeline
tests-web/          pruebas de la página
tests-navegador/    recorrido en Chromium
herramientas/       prepara las imágenes de la Tierra
.github/workflows/  corrida diaria y pruebas
```

## Fuentes y licencias

El código usa la licencia [MIT](LICENSE). Los datos y las imágenes son de sus autores:

| Qué | De quién |
|---|---|
| Órbitas | [CelesTrak](https://celestrak.org) |
| Catálogo | [GCAT](https://planet4589.org/space/gcat), de Jonathan McDowell, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es) |
| Lanzamientos | [Launch Library 2](https://thespacedevs.com), de The Space Devs |
| Nubes | [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api), sensor VIIRS |
| Superficie y luces | Blue Marble y Black Marble, de NASA Earth Observatory |
| Tipografía | [Archivo](https://github.com/Omnibus-Type/Archivo), de Omnibus-Type, [OFL](site/fuentes/OFL.txt) |

Los modelos 3D son propios. Se armaron mirando el
[V1.5 expuesto en el California Science Center](https://commons.wikimedia.org/wiki/File:Starlink_v1.5_satellite_California_Science_Center.jpg),
las [imágenes de SpaceX que reproduce eoPortal](https://www.eoportal.org/satellite-missions/starlink) y, para el V3, la
[imagen oficial](https://starlink.com/ls/updates/starlink-version-3-satellites) y una
[foto en órbita con escala](https://digg.com/science/6rjo1u4h) de HEO. No se copió ninguna.
