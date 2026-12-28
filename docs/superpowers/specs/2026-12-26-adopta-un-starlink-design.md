# Adoptá un Starlink: diseño

> **Nota del 2026-12-28:** el proyecto pasó a llamarse **Atlas Starlink** y es solo de visualización: ya no se adoptan
> satélites ni se les pone nombre. Este documento queda como se escribió.

Aprobado el 2026-12-26.

## Intención

Pieza de portafolio de data engineering, original e interactiva para cualquier persona. El visitante dice dónde está, adopta el Starlink que más cerca pasa en ese momento, le pone nombre y sigue su vida: quién lo subió, cómo está hoy y cuándo cae.

## Objetivos

- Un mundo 3D en el navegador, con Three.js, que se vea propio y se pueda tocar.
- Un pipeline diario real: historial por satélite, detección de cambios, cruce de tres fuentes y controles de calidad.
- Gratis: GitHub Actions y GitHub Pages, sin servidor, claves ni APIs pagas.
- Que ande bien en celular.

## Fuera de alcance

- Cuentas de usuario, base de datos de adopciones o avisos por correo.
- Predecir fecha y lugar exactos de reentrada.
- Satélites que no sean Starlink.

## Qué lo haría fracasar

- Parecer otro mapa de satélites, un tablero genérico o algo hecho con IA.
- Que haga falta saber de órbitas para entenderlo.
- Parecer un sitio oficial: sin logos de SpaceX y con aviso visible de que no es oficial.

## Fuentes, probadas el 2026-12-26

| Fuente | Aporta | Observado |
|---|---|---|
| CelesTrak, `gp.php?GROUP=starlink&FORMAT=json` | Órbita actual | 11.156 satélites, 4,7 MB, solo el presente |
| GCAT, `satcat.tsv` y `satcat100k.tsv` (planet4589.org) | Nacimiento, estado, reentradas | 1.906 Starlink reentrados en `satcat.tsv`, que termina en el número 69.999; los 628 satélites desde el 100.000 están en `satcat100k.tsv` |
| Launch Library 2, versión 2.3.0 | Lanzamiento, base, propulsor y número de vuelo | 759 lanzamientos de SpaceX, 8 páginas de 100 |

- El cruce es por designador: los primeros 8 caracteres de `OBJECT_ID` contra `launch_designator`. Los 11.156 encontraron lanzamiento y propulsor.
- GCAT puede venir atrasado con los recién lanzados: no se descarta el satélite, el dato queda pendiente.
- Pedir cada fuente una vez por corrida, respetar sus límites y citarlas en la página. Confirmar licencias y límites vigentes al implementar.

## Enfoques

1. **Pipeline diario y página estática (elegido).** Costo cero, nada que mantener prendido. El dato orbital tiene hasta un día; la posición se calcula en vivo en el navegador.
2. **Servidor con API y base.** Permitiría adopciones únicas y datos más frescos, pero suma costo y mantenimiento sin mejorar la experiencia.
3. **Todo en el navegador contra las fuentes.** Sin historial ni controles, y cada visita cargaría a las fuentes. No muestra data engineering.

## Pipeline

- Dagster orquesta una corrida diaria en GitHub Actions; DuckDB transforma con SQL.
- Capas: respuesta cruda sin tocar, foto diaria limpia e idempotente, historial por satélite, archivos para la página.
- Estado por satélite: subiendo, estable, bajando, cayendo, reentrado o sin datos. Desaparecer de CelesTrak no alcanza para darlo por caído: hace falta que GCAT lo confirme.
- Controles antes de publicar: cantidad de satélites razonable, sin duplicados, alturas posibles y datos recientes; el cruce con lanzamientos solo avisa. Si uno grave falla, sigue publicada la versión anterior.
- El historial empieza con la primera corrida. Una prueba con seis columnas pesó 335 KB por día en Parquet, unos 120 MB por año.

## Página

- Tierra con la luz real del momento: lado de día, lado de noche con ciudades encendidas.
- Cada satélite brilla al sol y se apaga en la sombra de la Tierra.
- Adopción: ubicación del navegador o ciudad a mano; un hilo de luz une la ciudad con el satélite y la cámara sube y viaja con él.
- Interacción: girar, acercar, elegir cualquier satélite, encender a sus hermanos de lanzamiento, ver los que caen, acelerar el tiempo y volver a ahora.
- Ficha en frases simples: edad, lanzamiento, cohete y sus vuelos, altura y estado, hermanos en órbita y caídos, historial desde que hay datos.
- Nombre guardado en el navegador y en el link. Sin cuentas: dos personas pueden adoptar el mismo. El nombre del link se trata como texto, nunca como HTML.
- La ubicación no sale del navegador.
- Español rioplatense, sin jerga. Funciona con teclado, respeta la preferencia de menos movimiento y, sin WebGL, la ficha y la búsqueda siguen andando.

## Rendimiento

- Calcular los 11.156 tardó unos 120 ms en la PC de desarrollo con Node: va en un Web Worker, con interpolación entre cálculos.
- Falta medir en un celular real.

## Etapas

1. Datos: pipeline, historial y controles.
2. Mundo 3D y adopción.
3. Historia de cada satélite y publicación.

## A criterio de quien construye

Umbrales de estado, formato de los archivos publicados, dónde se guarda el historial en GitHub, texturas de licencia libre, tipografía y paleta.

## Condiciones

- Commits con identidad noreply, con Claude como coautor y mensajes `tipo(ámbito): qué hace`.
- Pedir permiso antes de crear el repo remoto, de cada push y de activar Pages.

## Agregados del 2026-12-26 (pedidos después de ver el mundo andando)

- **Números:** al seguir un satélite se muestran velocidad, altura y vuelta, datos curiosos calculados para cada uno (sin fórmulas: el usuario las probó y prefirió esto) y el recorrido de la próxima vuelta sobre un mapa plano. Salen de los elementos orbitales y de la posición en vivo (`site/js/numeros.js`).
- **Modelos:** V1.5, V2 Mini, V2 Mini para celulares y V3 se dibujan distintos, según el tipo que da GCAT, con las medidas publicadas y mirando fotos e imágenes oficiales. Los detalles chicos son aproximados y el tamaño está exagerado.
- **Tierra:** imagen de la NASA en mosaicos que se cargan al acercarse, y las nubes reales del día anterior (NASA GIBS, VIIRS). Si las nubes fallan, el pipeline sigue y la Tierra se ve despejada.
