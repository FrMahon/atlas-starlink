// De qué está hecho cada satélite. Las texturas se dibujan acá: color, rugosidad, metal y relieve salen del mismo dibujo.
import * as THREE from 'three'

export const azar = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
/** Hasta dónde brilla lo común, en luz lineal. Lo que lo pasa resplandece, y eso queda para el sol, lo elegido y las luces. */
export const TOPE = 1.2
export const topar = efecto => { efecto.fragmentShader = efecto.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight = min(outgoingLight, ${TOPE.toFixed(1)});\n#include <opaque_fragment>`) }
const LUCES = ['plasma', 'baliza']
const LADO = 256 // de la lámina arrugada, en puntos; se repite sin que se note la unión

const ajustar = (textura, repetir) => {
  textura.anisotropy = 16
  if (repetir) textura.wrapS = textura.wrapT = THREE.RepeatWrapping
  return textura
}

/** De alturas a normales: para dónde mira cada punto. */
function relieve(alturas, ancho, alto, fuerza) {
  const datos = new Uint8Array(ancho * alto * 4)
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const fila = y * ancho, i = (fila + x) * 4
    const dx = (alturas[fila + (x + ancho - 1) % ancho] - alturas[fila + (x + 1) % ancho]) * fuerza
    const dy = (alturas[(y + alto - 1) % alto * ancho + x] - alturas[(y + 1) % alto * ancho + x]) * fuerza
    const largo = Math.sqrt(dx * dx + dy * dy + 1)
    datos[i] = (dx / largo + 1) * 127.5
    datos[i + 1] = (dy / largo + 1) * 127.5
    datos[i + 2] = (1 / largo + 1) * 127.5
    datos[i + 3] = 255
  }
  const textura = new THREE.DataTexture(datos, ancho, alto)
  Object.assign(textura, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true })
  return ajustar(textura, true)
}

/** Alturas de una lámina arrugada: pliegues donde se juntan bultos de dos tamaños. */
function arrugas() {
  const alturas = new Float32Array(LADO * LADO)
  for (const [n, peso] of [[5, 1], [13, .4]]) {
    const corridoX = Float32Array.from({ length: n * n }, (_, i) => azar(i + n * 50)), corridoY = Float32Array.from({ length: n * n }, (_, i) => azar(i + n * 90))
    for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) {
      const px = x / LADO * n, py = y / LADO * n, cx = Math.floor(px), cy = Math.floor(py)
      let cerca = 9
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const punto = (cy + j + n) % n * n + (cx + i + n) % n, dx = cx + i + corridoX[punto] - px, dy = cy + j + corridoY[punto] - py
        cerca = Math.min(cerca, dx * dx + dy * dy)
      }
      alturas[y * LADO + x] += Math.sqrt(cerca) / n * peso
    }
  }
  return alturas
}

/**
 * Un dibujo, tres pasadas: `dibujar` pide cada pintura con p([color, rugosidad, metal, altura]) y recibe lo que toca en esa pasada.
 * arruga: cuánto de la lámina arrugada se le suma al relieve.
 */
function capas(ancho, alto, dibujar, { fuerza = 2, arruga = 0, lamina, repetir = true } = {}) {
  const pasada = (escala, pintura) => {
    const tela = Object.assign(document.createElement('canvas'), { width: ancho * escala, height: alto * escala })
    const c = tela.getContext('2d', { willReadFrequently: escala < 1 })
    c.scale(escala, escala)
    dibujar(c, ancho, alto, pintura)
    return [tela, c]
  }
  const map = ajustar(new THREE.CanvasTexture(pasada(1, ([color]) => color)[0]), repetir)
  map.colorSpace = THREE.SRGBColorSpace
  const superficie = ajustar(new THREE.CanvasTexture(pasada(.5, ([, rugosidad, metal]) => `rgb(0 ${rugosidad * 255} ${metal * 255})`)[0]), repetir)
  const w = ancho / 2, h = alto / 2, puntos = pasada(.5, ([, , , altura]) => `rgb(${altura * 255} 0 0)`)[1].getImageData(0, 0, w, h).data
  const alturas = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // el lienzo empieza arriba; la textura de normales, abajo
    alturas[y * w + x] = puntos[((h - 1 - y) * w + x) * 4] / 255 + (arruga && arruga * lamina[y % LADO * LADO + x % LADO])
  }
  return { map, roughnessMap: superficie, metalnessMap: superficie, normalMap: relieve(alturas, w, h, fuerza) }
}

/** Un tramo de panel: dos mitades de celdas de esquinas recortadas, con sus hilos y el marco que pide cada modelo. */
const celdas = ({ tono: [r, g, b], columnas, filas, linea, marco, grueso }) => capas(2048, 512, (c, ancho, alto, p) => {
  c.fillStyle = p([marco, .5, .7, 1])
  c.fillRect(0, 0, ancho, alto)
  const mitad = ancho / 2, w = (mitad - grueso * 2) / columnas, h = (alto - grueso * 2) / filas, corte = Math.min(w, h) * .08
  for (let lado = 0; lado < 2; lado++) {
    const izquierda = lado * mitad + grueso
    c.fillStyle = p(['#66738a', .6, .1, .35]) // lo que asoma entre las celdas
    c.fillRect(izquierda, grueso, mitad - grueso * 2, alto - grueso * 2)
    for (let x = 0; x < columnas; x++) for (let y = 0; y < filas; y++) {
      const n = lado * 997 + x * 31 + y * 7, t = .86 + azar(n) * .28, x0 = izquierda + x * w + 1.2, y0 = grueso + y * h + 1.2, x1 = x0 + w - 2.4, y1 = y0 + h - 2.4
      c.fillStyle = p([`rgb(${r * t} ${g * t} ${b * (t * .6 + .4)})`, .26 + azar(n + 3) * .1, .35, .45])
      c.beginPath()
      for (const [px, py] of [[x0 + corte, y0], [x1 - corte, y0], [x1, y0 + corte], [x1, y1 - corte], [x1 - corte, y1], [x0 + corte, y1], [x0, y1 - corte], [x0, y0 + corte]]) c.lineTo(px, py)
      c.fill()
    }
    c.fillStyle = p([linea, .35, .9, .6]) // los hilos que juntan la corriente
    for (let y = 0; y < filas; y++) for (const d of [.2, .5, .8]) c.fillRect(izquierda, grueso + (y + d) * h - .8, mitad - grueso * 2, 1.6)
    c.fillStyle = p([linea, .35, .9, .8]) // y las cintas anchas de las puntas
    for (const px of [izquierda, izquierda + mitad - grueso * 2 - 5]) c.fillRect(px, grueso, 5, alto - grueso * 2)
  }
}, { fuerza: 1.2, repetir: false })

/** Atrás del panel: fibra de carbono con costillas y las cintas que llevan la corriente. */
const dorsoAla = lamina => capas(1024, 256, (c, ancho, alto, p) => {
  c.fillStyle = p(['#34373c', .55, .25, .2])
  c.fillRect(0, 0, ancho, alto)
  c.fillStyle = p(['#3d4046', .5, .25, .22])
  for (let x = 0; x < ancho; x += 16) for (let y = x / 16 % 2 * 8; y < alto; y += 16) c.fillRect(x, y, 16, 8)
  c.fillStyle = p(['#a86f2c', .4, .5, .4])
  for (const x of [.17, .83]) c.fillRect(x * ancho - 9, 0, 18, alto)
  c.fillStyle = p(['#74787f', .4, .8, 1])
  for (let x = 0; x <= 4; x++) c.fillRect(x * ancho / 4 - 4, 0, 8, alto)
  c.fillRect(0, 0, ancho, 5)
  c.fillRect(0, alto - 5, ancho, 5)
}, { arruga: 1.5, lamina, repetir: false })

/** Antena plana: cientos de elementos en panal, en módulos cuadrados. */
const panal = (fondo, punto) => capas(1024, 1024, (c, ancho, alto, p) => {
  c.fillStyle = p([fondo, .5, .1, .5])
  c.fillRect(0, 0, ancho, alto)
  for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) {
    const px = (x + (y % 2) / 2 + .25) * ancho / 34, py = (y + .5) * alto / 34
    for (const [radio, pintura] of [[10, [punto, .35, .5, .8]], [4, [fondo, .5, .1, .6]]]) { c.fillStyle = p(pintura); c.beginPath(); c.arc(px, py, radio, 0, 7); c.fill() }
  }
  c.fillStyle = p(['#7d848e', .6, .3, 0])
  for (let i = 0; i < 4; i++) { c.fillRect(i * ancho / 4 - 1.5, 0, 3, alto); c.fillRect(0, i * alto / 4 - 1.5, ancho, 3) }
})

/** Película de la cara de arriba: placas color bronce, tirantes pero no del todo lisas, con una junta fina. */
const pelicula = lamina => capas(1024, 1024, (c, ancho, alto, p) => {
  c.fillStyle = p(['#07090d', .7, .2, 0])
  c.fillRect(0, 0, ancho, alto)
  c.fillStyle = p(['#a08c79', .3, .68, .5])
  c.fillRect(12, 12, ancho - 24, alto - 24)
  c.fillStyle = p(['#4c453f', .5, .6, .7]) // la cinta que la sujeta
  for (const d of [26, ancho - 32]) { c.fillRect(d, 26, 6, alto - 52); c.fillRect(26, d, ancho - 52, 6) }
}, { arruga: 4, lamina, repetir: false })

/** Chapa: juntas hundidas, tornillos a los costados y algunas tapas. Un metro por lado. */
const chapa = () => capas(1024, 1024, (c, ancho, alto, p) => {
  c.fillStyle = p(['#fff', .4, .75, .6])
  c.fillRect(0, 0, ancho, alto)
  for (let i = 0; i < 16; i++) { // cada placa refleja un poco distinto
    c.fillStyle = p([`hsl(215 6% ${88 + azar(i) * 12}%)`, .34 + azar(i + 40) * .16, .75, .6])
    c.fillRect(i % 4 * 256, Math.floor(i / 4) * 256, 256, 256)
  }
  c.fillStyle = p(['#5d646e', .7, .4, 0])
  for (let i = 0; i <= 4; i++) { c.fillRect(i * 256 - 2, 0, 4, alto); c.fillRect(0, i * 256 - 2, ancho, 4) }
  const tornillo = (x, y) => {
    for (const [radio, pintura] of [[7, ['#8a919b', .5, .7, .45]], [5, ['#d5dae1', .3, .95, .95]], [2, ['#444a53', .6, .6, .5]]]) { c.fillStyle = p(pintura); c.beginPath(); c.arc(x, y, radio, 0, 7); c.fill() }
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const d of [18, 128, 238]) { tornillo(i * 256 + d, j * 256 + 18); tornillo(i * 256 + d, j * 256 + 238) }
})

/** Lo que tiene cualquier pieza usada: manchas y rayitas que apenas cambian el brillo. */
const uso = () => {
  const { roughnessMap, normalMap } = capas(512, 512, (c, ancho, alto, p) => {
    c.fillStyle = p(['#fff', .8, 1, .5])
    c.fillRect(0, 0, ancho, alto)
    c.globalAlpha = .16
    for (let i = 0; i < 260; i++) {
      c.fillStyle = p(['#fff', azar(i) < .5 ? .45 : 1, 1, azar(i + 70)])
      c.beginPath()
      c.ellipse(azar(i + 300) * ancho, azar(i + 600) * alto, 6 + azar(i + 900) * 46, 2 + azar(i + 1200) * 14, azar(i + 1500) * 3, 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
  })
  return { roughnessMap, normalMap }
}

/** Cada material se hace la primera vez que se usa, para no cargar todo de golpe. `metros` avisa que la textura va por tamaño real, no estirada a la pieza. */
export function crearMateriales() {
  const lamina = arrugas(), usado = uso(), dePlaca = chapa()
  const metros = (repeticion = 1) => ({ userData: { metros: repeticion } })
  const metal = (color, metalness, roughness, mas) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide, ...usado, normalScale: new THREE.Vector2(.5, .5), ...metros(1.5), ...mas }) // los platos y los tubos se ven por dentro
  const dibujado = (mapas, mas) => new THREE.MeshStandardMaterial({ metalness: 1, roughness: 1, side: THREE.DoubleSide, ...mapas, ...mas })
  // bajo el vidrio, la celda; el vidrio refleja aparte
  const panel = mapas => new THREE.MeshPhysicalMaterial({ ...mapas, metalness: 1, roughness: 1, clearcoat: .7, clearcoatRoughness: .12, envMapIntensity: .8 })
  // aislante de muchas capas: láminas finísimas, por eso se arrugan
  const manta = (color, roughness) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, normalMap: relieve(lamina, LADO, LADO, 18), envMapIntensity: 1.3, side: THREE.DoubleSide, ...metros(2.2) })
  const recetas = {
    // V1.5: celdas azules y marcos oscuros. V2: pizarra, con bisagras claras
    celdasV1: () => panel(celdas({ tono: [16, 48, 112], columnas: 14, filas: 7, linea: '#5b7aa8', marco: '#24282e', grueso: 13 })),
    celdasV2: () => panel(celdas({ tono: [14, 42, 98], columnas: 10, filas: 5, linea: '#5f7ba4', marco: '#5d6f88', grueso: 5 })),
    dorso: () => dibujado(dorsoAla(lamina)),
    marcoOscuro: () => metal('#2b2f35', .6, .55),
    claro: () => metal('#e4e8ee', .9, .36),
    riel: () => dibujado(dePlaca, { color: '#e4e8ee', ...metros() }),
    aluminio: () => metal('#aab0b8', .95, .4),
    tapa: () => metal('#a3abb6', .5, .55),
    espejo: () => metal('#f2f4f8', .9, .26),
    negro: () => metal('#14161a', .45, .52),
    grafito: () => metal('#30343a', .55, .55),
    blanco: () => metal('#dcdfe2', .05, .75),
    cobre: () => metal('#b8693c', .95, .4),
    oro: () => metal('#c9a154', .95, .36),
    cable: () => metal('#7d4c1c', .2, .5),
    circuito: () => metal('#1f4a38', .15, .5),
    mantaOro: () => manta('#d9973a', .34),
    mantaPlata: () => manta('#c9ced6', .42),
    chapa: () => dibujado(dePlaca, { color: '#8b939e', ...metros() }),
    pelicula: () => dibujado(pelicula(lamina)),
    antena: () => dibujado(panal('#c3c8ce', '#9aa1aa'), metros()),
    antenaCelular: () => dibujado(panal('#eceef0', '#b9bec5'), metros()),
    lente: () => new THREE.MeshPhysicalMaterial({ color: '#16283f', metalness: .3, roughness: .04, clearcoat: 1, iridescence: .7, iridescenceIOR: 1.8 }),
    plasma: () => new THREE.MeshStandardMaterial({ color: '#0a0a12', emissive: '#7483ff', emissiveIntensity: 9 }),
    baliza: () => new THREE.MeshStandardMaterial({ color: '#3a0808', emissive: '#ff3a2a', emissiveIntensity: 9 }),
  }
  const hechos = {}
  const hacer = nombre => LUCES.includes(nombre) ? recetas[nombre]() : Object.assign(recetas[nombre](), { onBeforeCompile: topar })
  return new Proxy(recetas, { get: (_, nombre) => hechos[nombre] ??= hacer(nombre) })
}
