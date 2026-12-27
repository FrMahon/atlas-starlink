// Los modelos de Starlink, armados mirando un V1.5 real (California Science Center), las imágenes que publicó SpaceX
// y, para las medidas del V3, una foto en órbita con escala (HEO). El lugar de cada pieza chica es aproximado.
// Medidas en metros. Ejes: x al costado, y hacia arriba (lejos de la Tierra), z hacia atrás.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const METRO = .00115 // cuánto mide un metro del modelo en la escena
const NOMBRES = { v1: 'V1', v15: 'V1.5', v2: 'V2 Mini', celular: 'V2 Mini para celulares', v3: 'V3' }

/** GCAT junta en v1 a los V1 originales, de 260 kg, y a los V1.5, que pesan 290 o más. A los de celulares los marca CelesTrak, en el nombre. */
export function cualModelo(tipo, masa, nombre) {
  if (nombre.endsWith('[DTC]')) return 'celular'
  return tipo === 'v1' && !(masa && masa < 280) ? 'v15' : tipo
}
export const nombreModelo = modelo => NOMBRES[modelo] ?? ''

// ---- texturas dibujadas
function lienzo(ancho, alto, dibujar, repetir) {
  const tela = Object.assign(document.createElement('canvas'), { width: ancho, height: alto })
  dibujar(tela.getContext('2d'), ancho, alto)
  const textura = new THREE.CanvasTexture(tela)
  textura.colorSpace = THREE.SRGBColorSpace
  textura.anisotropy = 16
  if (repetir) textura.wrapS = textura.wrapT = THREE.RepeatWrapping
  return textura
}
const azar = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }

/** Un tramo de panel: dos mitades de celdas, con el marco que pide cada modelo. */
const celdas = ({ tono: [r, g, b], columnas, filas, linea, marco, grueso }) => lienzo(2048, 512, (c, ancho, alto) => {
  c.fillStyle = marco
  c.fillRect(0, 0, ancho, alto)
  const mitad = ancho / 2, w = (mitad - grueso * 2) / columnas, h = (alto - grueso * 2) / filas
  for (let lado = 0; lado < 2; lado++) {
    for (let x = 0; x < columnas; x++) for (let y = 0; y < filas; y++) {
      const t = .97 + azar(lado * 997 + x * 31 + y * 7) * .06, px = lado * mitad + grueso + x * w, py = grueso + y * h
      c.fillStyle = `rgb(${r * t} ${g * t} ${b * t})`
      c.fillRect(px + 1.5, py + 1.5, w - 3, h - 3)
      c.fillStyle = linea // los dos hilos que juntan la corriente
      c.fillRect(px + 1.5, py + h * .33, w - 3, 1.6)
      c.fillRect(px + 1.5, py + h * .67, w - 3, 1.6)
    }
  }
})
const dorsoAla = () => lienzo(1024, 256, (c, ancho, alto) => {
  c.fillStyle = '#3a3d42'
  c.fillRect(0, 0, ancho, alto)
  c.strokeStyle = '#6b6f76'
  c.lineWidth = 7
  for (let x = 0; x <= 4; x++) { c.beginPath(); c.moveTo(x * ancho / 4, 0); c.lineTo(x * ancho / 4, alto); c.stroke() }
  c.strokeRect(0, 0, ancho, alto)
})
/** Antena plana: cientos de elementos en panal. */
const panal = (fondo, punto) => lienzo(1024, 1024, (c, ancho, alto) => {
  c.fillStyle = fondo
  c.fillRect(0, 0, ancho, alto)
  c.fillStyle = punto
  for (let y = 0; y < 34; y++) for (let x = 0; x < 34; x++) {
    c.beginPath()
    c.arc((x + (y % 2) / 2 + .25) * ancho / 34, (y + .5) * alto / 34, 9, 0, 7)
    c.fill()
  }
}, true)
/** Película de la cara de arriba: placas color bronce con una junta fina. */
const pelicula = () => lienzo(512, 512, (c, ancho, alto) => {
  c.fillStyle = '#07090d'
  c.fillRect(0, 0, ancho, alto)
  const g = c.createLinearGradient(0, 0, ancho, alto)
  g.addColorStop(0, '#6d6259'); g.addColorStop(.5, '#7d7167'); g.addColorStop(1, '#5f5750')
  c.fillStyle = g
  c.fillRect(7, 7, ancho - 14, alto - 14)
}, true)
/** Chapa lisa del V1.5, con juntas apenas marcadas y tornillos. */
const chapa = () => lienzo(1024, 1024, (c, ancho, alto) => {
  c.fillStyle = '#8b939e'
  c.fillRect(0, 0, ancho, alto)
  c.fillStyle = '#727a85'
  for (let i = 0; i <= 4; i++) { c.fillRect(i * ancho / 4 - 2, 0, 4, alto); c.fillRect(0, i * alto / 4 - 2, ancho, 4) }
  c.fillStyle = '#3c424a'
  for (let i = 0; i < 90; i++) { c.beginPath(); c.arc(azar(i) * ancho, azar(i + 500) * alto, 2 + azar(i + 900) * 3, 0, 7); c.fill() }
}, true)

let m = null
function crearMateriales() {
  const metal = (color, metalness, roughness, mas) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.DoubleSide, ...mas }) // los platos y los tubos se ven por dentro
  const panel = map => new THREE.MeshPhysicalMaterial({ map, metalness: 0, roughness: .5, specularIntensity: .45, clearcoat: .22, clearcoatRoughness: .3, envMapIntensity: .55 })
  return {
    // V1.5: celdas azules y marcos oscuros. V2: pizarra, con bisagras claras
    celdasV1: panel(celdas({ tono: [24, 66, 140], columnas: 14, filas: 7, linea: '#5f86bd55', marco: '#24282e', grueso: 13 })),
    celdasV2: panel(celdas({ tono: [20, 56, 122], columnas: 10, filas: 5, linea: '#8fb0dc40', marco: '#5d6f88', grueso: 5 })),
    dorso: metal('#ffffff', .3, .65, { map: dorsoAla() }),
    marcoOscuro: metal('#2b2f35', .6, .5),
    claro: metal('#e4e8ee', .85, .28),
    aluminio: metal('#aab0b8', .9, .34),
    tapa: metal('#a3abb6', .35, .5),
    espejo: metal('#f2f4f8', .75, .24),
    negro: metal('#14161a', .45, .48),
    grafito: metal('#30343a', .55, .5),
    blanco: metal('#dcdfe2', .1, .6),
    cobre: metal('#b8693c', .95, .34),
    oro: metal('#c9a154', .95, .3),
    chapa: metal('#ffffff', .6, .42, { map: chapa() }),
    pelicula: metal('#ffffff', .45, .4, { map: pelicula() }),
    antena: metal('#ffffff', .25, .42, { map: panal('#c3c8ce', '#9aa1aa') }),
    antenaCelular: metal('#ffffff', .1, .5, { map: panal('#eceef0', '#b9bec5') }),
    lente: new THREE.MeshPhysicalMaterial({ color: '#16283f', metalness: .3, roughness: .04, clearcoat: 1 }),
  }
}

// ---- piezas sueltas
const caja = (x, y, z) => new THREE.BoxGeometry(x, y, z)
const tubo = (arriba, abajo, largo, lados = 24, abierto = false) => new THREE.CylinderGeometry(arriba, abajo, largo, lados, 1, abierto)

/** Un taller: junta piezas y al final deja una malla por parte y material, así cuesta poco dibujarlo y se sabe qué se tocó. */
function taller(parte = 'cuerpo') {
  const grupos = new Map()
  const poner = (geometria, material, [x, y, z] = [0, 0, 0], [gx, gy, gz] = [0, 0, 0], padre = null) => {
    const lugar = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(gx, gy, gz)), new THREE.Vector3(1, 1, 1))
    if (padre) lugar.premultiply(padre)
    const clave = `${parte} ${material.uuid}`
    if (!grupos.has(clave)) grupos.set(clave, { parte, material, piezas: [], punto: new THREE.Vector3().setFromMatrixPosition(lugar) })
    grupos.get(clave).piezas.push((geometria.index ? geometria.toNonIndexed() : geometria.clone()).applyMatrix4(lugar))
    return lugar
  }
  return {
    poner,
    /** Lo que se arme adentro es de esa parte. */
    de(otra, armar) { const antes = parte; parte = otra; armar(); parte = antes },
    /** Barra entre dos puntos. */
    barra(desde, hasta, grosor, material) {
      const a = new THREE.Vector3(...desde), b = new THREE.Vector3(...hasta), eje = b.clone().sub(a)
      const giro = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje.clone().normalize())
      const lugar = new THREE.Matrix4().compose(a.add(b).multiplyScalar(.5), giro, new THREE.Vector3(1, 1, 1))
      poner(tubo(grosor, grosor, eje.length(), 10), material, undefined, undefined, lugar)
    },
    terminar() {
      const grupo = new THREE.Group()
      for (const { parte, material, piezas, punto } of grupos.values()) {
        const malla = new THREE.Mesh(mergeGeometries(piezas), material)
        malla.userData = { parte, material, punto } // punto: dónde está la primera pieza, para saber de qué lado mirarla
        malla.castShadow = malla.receiveShadow = true
        grupo.add(malla)
        for (const pieza of piezas) pieza.dispose()
      }
      return grupo
    },
  }
}

/** Plato espejado sobre un brazo con dos giros. Apunta hacia abajo y afuera. */
function plato({ poner }, [x, y, z], hacia, radio = .27, material = m.espejo) {
  const base = poner(tubo(.07, .09, .16), m.grafito, [x, y, z], [0, -hacia, 0])
  poner(tubo(.075, .075, .2), m.aluminio, [.13, -.04, 0], [0, 0, Math.PI / 2], base)
  poner(caja(.11, .13, .17), m.negro, [.25, -.06, 0], [0, 0, 0], base)
  const cabeza = new THREE.Matrix4().makeRotationZ(.55).setPosition(.38, -.16, 0).premultiply(base)
  const curva = Array.from({ length: 14 }, (_, i) => new THREE.Vector2(.02 + i / 13 * radio, (i / 13) ** 2 * radio * .42))
  const cuenco = new THREE.LatheGeometry(curva, 48).rotateX(Math.PI)
  poner(cuenco, material, undefined, undefined, cabeza)
  poner(new THREE.TorusGeometry(radio + .015, .012, 8, 48).rotateX(Math.PI / 2), m.aluminio, [0, -radio * .42, 0], undefined, cabeza)
  poner(tubo(.018, .03, radio * .7, 12), m.aluminio, [0, -radio * .35, 0], undefined, cabeza)
  poner(tubo(.05, .035, .04, 16), m.claro, [0, -radio * .72, 0], undefined, cabeza)
}

/** Enlace láser: caja negra con una lente y su tapa redonda. */
function laser({ poner }, [x, y, z], hacia, escala = 1) {
  const e = escala, base = poner(caja(.3 * e, .22 * e, .24 * e), m.negro, [x, y, z], [0, -hacia, 0])
  poner(tubo(.13 * e, .13 * e, .05 * e, 32), m.grafito, [0, .13 * e, 0], undefined, base)
  poner(tubo(.09 * e, .1 * e, .2 * e, 32), m.grafito, [.18 * e, 0, 0], [0, 0, -Math.PI / 2], base)
  poner(new THREE.SphereGeometry(.082 * e, 24, 12, 0, 7, 0, 1.1), m.lente, [.245 * e, 0, 0], [0, 0, -Math.PI / 2], base)
  poner(tubo(.12 * e, .12 * e, .06 * e, 32), m.negro, [0, -.14 * e, 0], undefined, base)
}

/** Cámara que reconoce estrellas: un tubo negro abocinado que mira al cielo. */
function rastreador({ poner }, [x, y, z], giroX, giroZ, material = m.negro) {
  const base = poner(tubo(.055, .055, .14), material, [x, y, z], [giroX, 0, giroZ])
  poner(tubo(.1, .055, .16, 24, true), material, [0, .14, 0], undefined, base)
  poner(tubo(.106, .106, .025, 24, true), m.aluminio, [0, .22, 0], undefined, base)
  poner(tubo(.05, .05, .01), m.lente, [0, .07, 0], undefined, base)
}

/** Motor de plasma: un anillo por donde sale el gas y el cátodo al medio. */
function motor({ poner }, [x, y, z], giroX) {
  const base = poner(tubo(.13, .15, .16, 32), m.grafito, [x, y, z], [giroX, 0, 0])
  poner(new THREE.TorusGeometry(.085, .026, 12, 36).rotateX(Math.PI / 2), m.blanco, [0, .085, 0], undefined, base)
  poner(tubo(.02, .03, .07, 12), m.oro, [0, .1, 0], undefined, base)
}

/** Placa de esquinas recortadas, como las antenas planas. */
function placa(ancho, fondo, alto, corte) {
  const x = ancho / 2, z = fondo / 2, forma = new THREE.Shape([[-x + corte, -z], [x - corte, -z], [x, -z + corte], [x, z - corte], [x - corte, z], [-x + corte, z], [-x, z - corte], [-x, -z + corte]].map(p => new THREE.Vector2(...p)))
  return new THREE.ExtrudeGeometry(forma, { depth: alto, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 1 }).rotateX(Math.PI / 2).translate(0, alto / 2, 0)
}

/** Ala: tramos unidos por bisagras. Crece hacia +y y las celdas miran a +z. */
function ala({ ancho, largo, tramos, celda, bisagra, raiz }) {
  const t = taller('panel'), alto = largo / tramos
  for (let i = 0; i < tramos; i++) {
    // apenas en zigzag, como quedan al desplegarse
    const lugar = new THREE.Matrix4().makeRotationX((i % 2 ? 1 : -1) * .012).setPosition(0, (i + .5) * alto, 0)
    t.poner(new THREE.PlaneGeometry(ancho * .996, alto * .985), celda, [0, 0, .013], undefined, lugar)
    t.poner(new THREE.PlaneGeometry(ancho * .996, alto * .985), m.dorso, [0, 0, -.013], [0, Math.PI, 0], lugar)
    t.poner(caja(ancho * .998, alto * .99, .022), m.marcoOscuro, undefined, undefined, lugar)
  }
  for (let i = 1; i < tramos; i++) t.poner(caja(ancho, .022, .036), bisagra, [0, i * alto, 0])
  for (const lado of [-1, 1]) {
    t.poner(caja(.028, largo, .036), bisagra, [lado * ancho / 2, largo / 2, 0])
    for (let i = 0; i < tramos; i++) for (const d of [.35, .65]) t.poner(caja(.05, .07, .045), m.marcoOscuro, [lado * (ancho / 2 + .03), (i + d) * alto, 0])
  }
  t.poner(caja(ancho, .09, .09), raiz, [0, -.02, 0])
  t.poner(caja(ancho, .04, .05), bisagra, [0, largo, 0])
  return t.terminar()
}

// ---- cada modelo
/** V1 y V1.5: cuerpo con muescas y una sola ala parada sobre su lado largo, como una aleta. */
function crearV1(conLaser) {
  const t = taller(), { poner, barra, de } = t, ALTO = .16
  const borde = [[-.92, -.7], [1.08, -.7], [1.08, -.55], [1.32, -.55], [1.38, .48], [1.12, .55], [.92, .7], [.28, .7], [.2, .56], [-.2, .56], [-.28, .7], [-.95, .7], [-1.38, .53], [-1.24, -.36], [-1.12, -.44]]
  // la figura se dibuja en x, z y se acuesta: por eso z cambia de signo
  const forma = new THREE.Shape(borde.map(([x, z]) => new THREE.Vector2(x, -z)))
  poner(new THREE.ExtrudeGeometry(forma, { depth: ALTO, bevelEnabled: true, bevelSize: .014, bevelThickness: .014, bevelSegments: 2 }).rotateX(-Math.PI / 2), m.chapa, [0, -ALTO / 2, 0])
  const y = ALTO / 2 + .014
  // las tapas claras de arriba
  for (const [x, z, w, f] of [[-.82, .3, .56, .5], [-.62, -.27, .6, .46], [-.1, .1, .44, .62], [.92, -.05, .5, .72]]) {
    poner(placa(w, f, .02, .07), m.tapa, [x, y + .012, z])
  }
  poner(caja(.34, .05, .34), m.grafito, [.42, y + .03, -.25])
  barra([.36, y + .03, .1], [.36, y + .03, .5], .022, m.negro)
  barra([.52, y + .03, .1], [.52, y + .03, .5], .022, m.negro)
  // abajo, las antenas que hablan con las casas
  de('antena', () => { for (const [x, z] of [[-.88, .1], [-.28, .1], [.32, .1], [.92, .05]]) poner(placa(.55, .78, .03, .08), m.antena, [x, -y - .02, z]) })
  // lado de atrás: tanques de gas y las cuatro ruedas que lo orientan
  for (const [dy, dz] of [[.03, 0], [-.08, -.07]]) {
    poner(tubo(.055, .055, .6), m.aluminio, [-.36, dy, -.79 + dz], [0, 0, Math.PI / 2])
    for (const s of [-1, 1]) poner(new THREE.SphereGeometry(.055, 16, 12), m.aluminio, [-.36 + s * .3, dy, -.79 + dz])
  }
  de('rueda', () => {
    for (let i = 0; i < 4; i++) poner(tubo(.085, .085, .06, 28), i % 3 ? m.aluminio : m.blanco, [.3 + i * .13, .02, -.8], [Math.PI / 2 - .5, 0, (i - 1.5) * .45])
  })
  // lado de adelante: motor, láseres y los cilindros de cobre
  de('motor', () => motor(t, [0, 0, .66], Math.PI / 2))
  if (conLaser) de('laser', () => {
    laser(t, [.52, .02, .84], Math.PI / 2 - .2, .8)
    laser(t, [1.32, .04, -.72], -.5, .8)
    laser(t, [-1.46, .02, .28], Math.PI, .8)
  })
  de('cobre', () => {
    for (const x of [-.62, .98]) {
      barra([x, 0, .66], [x + .02, .02, .9], .03, m.negro)
      poner(tubo(.085, .085, .26, 32, true), m.cobre, [x + .02, -.02, .98])
      poner(tubo(.087, .087, .02, 32), m.cobre, [x + .02, -.14, .98])
    }
  })
  de('rastreador', () => {
    rastreador(t, [-1.36, .06, -.2], 0, 1.1, m.aluminio)
    rastreador(t, [1.44, .06, -.3], 0, -1.1, m.aluminio)
  })
  // en las puntas, los platos que hablan con las estaciones
  de('plato', () => {
    plato(t, [-1.18, .02, -.42], Math.PI + .5, .25)
    plato(t, [1.36, .02, .2], -.1, .25)
    plato(t, [-1.1, 0, .64], Math.PI - .7, .2, m.negro)
    plato(t, [1.1, 0, .6], .8, .2, m.negro)
  })

  const cuerpo = t.terminar(), aleta = ala({ ancho: 2.8, largo: 8.1, tramos: 12, celda: m.celdasV1, bisagra: m.marcoOscuro, raiz: m.grafito })
  aleta.position.set(.05, .16, -.66)
  cuerpo.add(aleta)
  const satelite = new THREE.Group()
  satelite.add(cuerpo)
  // gira entero hasta que el ala queda de frente al sol
  return { satelite, radio: 6.2, centro: 1.7, largo: 2.8, mirarAlSol: sol => { cuerpo.rotation.y = Math.atan2(sol.x, sol.z) } }
}

/** V2 Mini y V3: cuerpo chato y dos alas que giran, separadas del cuerpo por brazos. En el V3, dos vigas cruzan el lomo. */
function crearV2({ x: X, z: Z, alto: ALTO, brazo, ala: medidas, platos, laseres, celular, vigas }) {
  const t = taller(), { poner, barra, de } = t, y = ALTO / 2
  poner(caja(X - .06, ALTO, Z - .06), m.negro)
  // arriba: dos columnas de película espejada, con el lomo de equipos al medio
  const lomo = X * (vigas ? .09 : .15), w = (X - lomo) / 2 - .1, filas = vigas ? 3 : 4, columnas = vigas ? 1 : 2
  for (const lado of [-1, 1]) {
    const cx = lado * (lomo / 2 + w / 2 + .03)
    for (let i = 0; i < columnas; i++) for (let j = 0; j < filas; j++) {
      poner(caja(w / columnas - .02, .025, (Z - .16) / filas - .02), m.pelicula, [cx - w / 2 + (i + .5) * w / columnas, y + .012, -(Z - .16) / 2 + (j + .5) * (Z - .16) / filas])
    }
    poner(caja(.045, ALTO + .05, Z), m.claro, [lado * (X / 2 - .01), 0, 0]) // los rieles brillantes de los lados largos
    poner(caja(.028, .045, Z - .1), m.oro, [lado * lomo * .32, y + .03, 0])
    poner(caja(X, ALTO * .9, .05), m.grafito, [0, 0, lado * (Z / 2 - .01)])
    for (const z of [-1, 1]) poner(tubo(.075, .085, .1, 24), m.aluminio, [lado * X * .36, y + .05, z * Z * .33]) // de acá se traban unos con otros en el cohete
  }
  if (vigas) {
    poner(caja(lomo, .16, Z), m.grafito, [0, y + .05, 0])
    for (const s of [-1, 1]) poner(caja(X, .12, lomo * .8), m.grafito, [0, y + .05, s * Z / 6])
    poner(caja(X, ALTO + .14, .3), m.aluminio, [0, .04, -Z / 2 + .05])
  } else for (let i = 0; i < Z * 2; i++) { // el lomo: cajas, cruces y cables
    const z = -Z / 2 + .3 + i * .5
    if (z > Z / 2 - .2) break
    poner(caja(lomo * (.35 + azar(i) * .3), .07 + azar(i + 9) * .09, .2 + azar(i + 4) * .16), i % 3 === 1 ? m.aluminio : m.grafito, [(azar(i + 2) - .5) * lomo * .3, y + .07, z])
    barra([-lomo * .32, y + .06, z + .24], [lomo * .32, y + .06, z + .24], .012, m.aluminio)
  }
  // abajo: las antenas para las casas
  const ancho = X / 2 - .1, cuantas = Math.max(2, Math.round(Z * .78 / ancho))
  for (let j = 0; j < cuantas; j++) {
    const z = -Z * .41 + (j + .5) * Z * .82 / cuantas + .1, sola = j === cuantas - 1 // cinco en total en el V2: la última va al medio
    de('antena', () => { for (const lado of sola ? [0] : [-1, 1]) poner(placa(ancho - .04, Z * .82 / cuantas - .06, .05, .09), m.antena, [lado * (ancho / 2 + .02), -y - .03, z]) })
  }
  poner(caja(X * .7, .06, Z * .08), m.grafito, [0, -y - .03, -Z * .44])

  // los platos: en las esquinas el V2, a los costados el V3; en los lados cortos, láseres, rastreadores y motores
  const esquinas = [[-1, -1], [1, 1], [1, -1], [-1, 1]].slice(0, platos)
  for (const [sx, sz] of esquinas) de('plato', () => {
    if (vigas) {
      barra([sx * X / 2, 0, sz * Z * .36], [sx * (X / 2 + .7), 0, sz * Z * .36], .04, m.grafito)
      plato(t, [sx * (X / 2 + .7), 0, sz * Z * .36], sx < 0 ? Math.PI : 0, .5)
    } else plato(t, [sx * (X / 2 - .16), -.02, sz * (Z / 2 + .06)], Math.atan2(sz * 1.1, sx), .33)
  })
  for (let i = 0; i < laseres; i++) {
    const sz = i % 2 ? 1 : -1, dx = (Math.floor(i / 2) - (Math.ceil(laseres / 2) - 1) / 2) * .62
    de('laser', () => laser(t, [dx, .02, sz * (Z / 2 + .16)], sz * Math.PI / 2, 1.05))
  }
  if (!vigas) de('rastreador', () => { for (const s of [-1, 1]) rastreador(t, [s * X * .2, y + .04, -Z / 2 - .05], -.7, -s * .5) }) // del V3 no se sabe
  de('motor', () => { for (const s of [-1, 1]) motor(t, [s * .18 + X * (vigas ? .37 : .27), 0, Z / 2 + .1], Math.PI / 2) })
  for (const s of [-1, 1]) poner(tubo(.06, .06, X * .24), m.aluminio, [s * X * .2, -y * .3, Z / 2 + .07], [0, 0, Math.PI / 2])

  if (celular) de('celular', () => { // la antena enorme que habla directo con los teléfonos
    const z = Z / 2 + .75
    for (const s of [-1, 1]) barra([s * .13, y + .05, Z / 2 - .5], [s * .13, y + .05, z + 2.6], .028, m.aluminio)
    for (let i = 0; i < 8; i++) barra([-.13, y + .05, Z / 2 + .1 + i * .42], [.13, y + .05, Z / 2 + .1 + i * .42], .016, m.aluminio)
    poner(caja(2.7, .05, 2.6), m.grafito, [0, y - .04, z + 1.3])
    poner(caja(2.66, .03, 2.56), m.antenaCelular, [0, y - .01, z + 1.3])
    poner(caja(2.66, .03, 2.56), m.antenaCelular, [0, y - .07, z + 1.3])
  })

  const satelite = new THREE.Group(), ejes = []
  satelite.add(t.terminar())
  for (const lado of [-1, 1]) {
    // brazos: salen juntos del medio del cuerpo y se abren hasta la raíz del ala
    const b = taller('brazo')
    b.poner(tubo(.09, .09, .26), m.grafito, [lado * .04, 0, 0], [0, 0, Math.PI / 2])
    for (const s of [-1, 1]) {
      b.barra([lado * .08, 0, s * .05], [lado * brazo * .5, 0, s * medidas.ancho * .2], .032, m.negro)
      b.barra([lado * brazo * .5, 0, s * medidas.ancho * .2], [lado * brazo, 0, s * medidas.ancho * .24], .032, m.negro)
    }
    const eje = b.terminar(), hoja = ala({ ...medidas, celda: m.celdasV2, bisagra: m.claro, raiz: m.claro })
    // el ala crece hacia el costado; sus celdas quedan mirando a +y
    hoja.setRotationFromMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, lado), new THREE.Vector3(lado, 0, 0), new THREE.Vector3(0, 1, 0)))
    hoja.position.x = lado * brazo
    eje.add(hoja)
    eje.position.set(lado * X / 2, .02, 0)
    satelite.add(eje)
    ejes.push(eje)
  }
  return {
    satelite, radio: X / 2 + brazo + medidas.largo, centro: 0, largo: Z,
    mirarAlSol: sol => { for (const eje of ejes) eje.rotation.x = Math.atan2(sol.z, sol.y) },
  }
}

const V2 = { x: 2.7, z: 4.1, alto: .24, brazo: .95, ala: { ancho: 4.1, largo: 12.8, tramos: 15 }, platos: 3, laseres: 3 }
const RECETAS = {
  v1: () => crearV1(false), // los primeros no tenían láser
  v15: () => crearV1(true),
  v2: () => crearV2(V2),
  celular: () => crearV2({ ...V2, celular: true }),
  v3: () => crearV2({ x: 3.4, z: 7, alto: .3, brazo: 3.7, ala: { ancho: 3.5, largo: 24.6, tramos: 24 }, platos: 4, laseres: 6, vigas: true }),
}
export const MODELOS = Object.keys(RECETAS)
const hechos = {} // cada modelo se arma una sola vez

/** modelo: lo que da cualModelo; si no se sabe, un V2. userData: radio y largo del cuerpo en la escena, y mirarAlSol(hacia dónde está el sol, en los ejes del satélite). */
export function crearSatelite(modelo) {
  const cual = modelo in RECETAS ? modelo : 'v2'
  if (!hechos[cual]) {
    m ??= crearMateriales()
    const { satelite, radio, centro, largo, mirarAlSol } = RECETAS[cual]()
    satelite.scale.setScalar(METRO)
    satelite.userData = { radio: radio * METRO, centro: centro * METRO, largo: largo * METRO, mirarAlSol }
    hechos[cual] = satelite
  }
  return hechos[cual]
}
