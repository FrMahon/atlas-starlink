# Adoptá un Starlink

Encontrá el satélite Starlink que te está pasando más cerca, ponele nombre y seguí su vida en un
mundo 3D: quién lo subió, a qué velocidad va, por dónde pasa y cuándo cae.

Detrás hay un pipeline diario que cruza cuatro fuentes públicas, guarda el historial de unos 11.000
satélites y publica una página estática. No usa servidor, claves ni servicios pagos.

**Página:** https://frmahon.github.io/adopta-un-starlink/

![Un satélite Starlink seguido de cerca, con sus números en vivo](docs/capturas/3-seguir.jpg)

Proyecto independiente, sin relación con SpaceX.

## Qué se puede hacer

- Adoptar el más cercano a tu ubicación o a una ciudad, ponerle nombre y compartirlo con un link.
- Tocar cualquier satélite y volar con él. El modelo cambia según sea V1, V2 Mini o V3.
- Tocar cada parte del satélite para saber qué es, separar sus piezas y ver qué está confirmado, con su fuente, y qué no
  publicó SpaceX.
- Ver su velocidad y su altura en vivo, su recorrido de la próxima vuelta y datos curiosos de cada uno: cuántos
  amaneceres ve por día o cuántas veces habría ido a la Luna.
- Saber cuándo pasa por tu cielo de noche, y para dónde mirar.
- Encender a los que subieron en el mismo cohete, o a los que están cayendo.

La posición se calcula en el navegador, con el modelo SGP4. La ubicación del visitante no sale de ahí.

![Los láseres resaltados, con su explicación](docs/capturas/2-partes.jpg)

## El pipeline

```mermaid
flowchart LR
  A[CelesTrak<br>órbitas de hoy] --> T
  B[GCAT<br>nacimientos y caídas] --> T
  C[Launch Library 2<br>cohetes y vuelos] --> T
  T[Tablas en DuckDB] --> Q{Controles}
  Q -->|pasan| F[Foto diaria<br>Parquet]
  Q -->|falla uno grave| X[Sigue publicada<br>la versión anterior]
  F --> S[Estado de<br>cada satélite]
  S --> P[JSON para la página]
  N[NASA GIBS<br>nubes de ayer] --> P
```

Dagster lo orquesta y GitHub Actions lo corre una vez por día.

- **Historial:** cada día se guarda una foto de la flota en Parquet, en la rama `datos`. Repetir un día
  reemplaza su foto, no la duplica.
- **Estado:** si un satélite sube, baja o se mantiene sale de comparar sus alturas en el tiempo. Que falte
  en CelesTrak no alcanza para darlo por caído: lo tiene que confirmar GCAT. Solo figura cayendo si ya está a
  menos de 300 km: más arriba puede estar cambiando de órbita.
- **Crudo:** la respuesta de cada fuente queda guardada 30 días, sin tocar.
- **Fuentes caídas:** si Launch Library no responde, se sigue con los lanzamientos ya guardados. Si falla
  CelesTrak o GCAT, ese día no se publica.
- **Nubes:** son un adorno. Si la NASA no responde, la página sale despejada.

| Control | Qué exige | Si falla |
|---|---|---|
| Cantidad | Hasta 10 % de diferencia con el día anterior | No publica |
| Duplicados | Ninguno | No publica |
| Alturas | 99,9 % entre 100 y 2.000 km | No publica |
| Lanzamiento | 99 % cruza con su cohete | Avisa |
| Frescura | La mitad de los datos, de 2 días o menos, y no de una fecha posterior | No publica |
| Catálogo | 90 % con ficha en GCAT | Avisa |

## Correrlo

Hace falta Python 3.12 y Node 20 o más nuevo.

```bash
python -m venv .venv && source .venv/bin/activate   # en Windows: .venv\Scripts\activate
pip install -e ".[dev]" -c versiones.txt
npm ci
dagster job execute -m pipeline.definitions -j diario
npm run build
python -m http.server 8000 --directory site
```

Las pruebas: `python -m pytest` y `npm test`. El recorrido en un navegador real: `npx playwright install chromium` y
`npm run test:navegador`. Para ver los assets en Dagster: `dagster dev -m pipeline.definitions`.

CelesTrak pide no bajar los mismos datos más de una vez cada dos horas. Con `ADOPTA_DIA=2026-12-26` se
vuelve a procesar un día ya bajado sin pedirlo de nuevo.

## Límites conocidos

- Los datos de órbita tienen hasta un día: la posición puede correrse algunos kilómetros.
- El historial empieza el día de la primera corrida. Hasta juntar algunos días, casi todos figuran sin historia.
- La hora en que pasa por tu cielo se calcula para los próximos 3 días. Es aproximada: los satélites corrigen su órbita.
- No predice cuándo ni dónde cae cada satélite.
- SpaceX no publica planos. Los modelos se armaron mirando el
  [V1.5 expuesto en el California Science Center](https://commons.wikimedia.org/wiki/File:Starlink_v1.5_satellite_California_Science_Center.jpg),
  las [imágenes de SpaceX que reproduce eoPortal](https://www.eoportal.org/satellite-missions/starlink) y, para el V3,
  la [imagen oficial](https://starlink.com/ls/updates/starlink-version-3-satellites) y una
  [foto en órbita con escala](https://digg.com/science/6rjo1u4h) de HEO. No se copió ninguna. El lugar de las piezas chicas es
  aproximado, y en la escena el satélite está muy agrandado.
- La altura de los últimos 90 días se publica día por día; la más vieja, una vez por semana. El historial completo queda
  en la rama `datos`.

## Fuentes y licencias

El código usa la licencia [MIT](LICENSE). Los datos y las imágenes son de sus autores:

- Órbitas: [CelesTrak](https://celestrak.org).
- Catálogo: [GCAT](https://planet4589.org/space/gcat), de Jonathan McDowell, con licencia
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es).
- Lanzamientos: [Launch Library 2](https://thespacedevs.com), de The Space Devs.
- Nubes: [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api),
  sensor VIIRS. Superficie y luces: Blue Marble y Black Marble, de NASA Earth Observatory.
- Tipografía: [Archivo](https://github.com/Omnibus-Type/Archivo), de Omnibus-Type, con licencia
  [OFL](site/fuentes/OFL.txt).
