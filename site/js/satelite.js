// Los modelos de Starlink, armados mirando un V1.5 real (California Science Center), las imágenes que publicó SpaceX
// y, para las medidas del V3, una foto en órbita con escala (HEO). El lugar de cada pieza chica es aproximado.
// Medidas en metros. Ejes: x al costado, y hacia arriba (lejos de la Tierra), z hacia atrás.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { azar, crearMateriales } from './materiales.js'

const METRO = .00115 // cuánto mide un metro del modelo en la escena
const NOMBRES = { v1: 'V1', v15: 'V1.5', v2: 'V2 Mini', celular: 'V2 Mini para celulares', v3: 'V3' }

/** GCAT junta en v1 a los V1 originales, de 260 kg, y a los V1.5, que pesan 290 o más. A los de celulares los marca CelesTrak, en el nombre. */
export function cualModelo(tipo, masa, nombre) {
  if (nombre.endsWith('[DTC]')) return 'celular'
  return tipo === 'v1' && !(masa && masa < 280) ? 'v15' : tipo
}
export const nombreModelo = modelo => NOMBRES[modelo] ?? ''

let m = null // los materiales, compartidos por todos los modelos

// ---- piezas sueltas
/** Con las aristas apenas redondeadas, que es lo que agarra la luz; las muy finitas van sin eso. */
const caja = (x, y, z) => {
  const fino = Math.min(x, y, z)
  return fino < .05 ? new THREE.BoxGeometry(x, y, z) : new RoundedBoxGeometry(x, y, z, 1, Math.min(fino * .14, .02))
}
const tubo = (arriba, abajo, largo, lados = 24, abierto = false) => new THREE.CylinderGeometry(arriba, abajo, largo, lados, 1, abierto)

/** Aislante térmico: una caja de paredes abolladas. Se mueve cada punto según dónde está, así las aristas no se abren. */
function manta(x, y, z) {
  const tramos = largo => Math.max(1, Math.round(largo / .07))
  const geometria = new THREE.BoxGeometry(x, y, z, tramos(x), tramos(y), tramos(z)), punto = geometria.attributes.position
  for (let i = 0; i < punto.count; i++) {
    const [a, b, c] = [punto.getX(i), punto.getY(i), punto.getZ(i)]
    const bulto = (n, f) => (Math.sin(a * 31 * f + n) + Math.sin(b * 43 * f + n * 2 + a * 9) + Math.sin(c * 37 * f + n * 3)) * .0035
    punto.setXYZ(i, a + bulto(1, 1), b + bulto(2, 1.2), c + bulto(4, .9))
  }
  geometria.computeVertexNormals()
  return geometria
}

/** Pone la textura por tamaño real: cada triángulo la toma del lado para el que mira. */
function enMetros({ attributes: { position, uv } }, repeticion) {
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3())
  for (let i = 0; i < position.count; i += 3) {
    const puntos = [a, b, c].map((v, k) => v.fromBufferAttribute(position, i + k))
    n.subVectors(c, b).cross(b.clone().sub(a)) // el signo no importa
    const [x, y, z] = n.toArray().map(Math.abs)
    puntos.forEach((v, k) => uv.setXY(i + k, (x > y && x > z ? v.z : v.x) * repeticion, (y >= x && y > z ? v.z : v.y) * repeticion))
  }
}

/** Un taller: junta piezas y al final deja una malla por parte y material, así cuesta poco dibujarlo y se sabe qué se tocó. */
function taller(parte = 'cuerpo') {
  const grupos = new Map()
  const poner = (geometria, material, [x, y, z] = [0, 0, 0], [gx, gy, gz] = [0, 0, 0], padre = null) => {
    const lugar = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(gx, gy, gz)), new THREE.Vector3(1, 1, 1))
    if (padre) lugar.premultiply(padre)
    const clave = `${parte} ${material.uuid}`
    if (!grupos.has(clave)) grupos.set(clave, { parte, material, piezas: [], punto: new THREE.Vector3().setFromMatrixPosition(lugar) })
    const pieza = geometria.index ? geometria.toNonIndexed() : geometria.clone()
    if (material.userData.metros) enMetros(pieza, material.userData.metros)
    grupos.get(clave).piezas.push(pieza.applyMatrix4(lugar))
    geometria.dispose()
    return lugar
  }
  return {
    poner,
    /** Lo que se arme adentro es de esa parte. */
    de(otra, armar) { const antes = parte; parte = otra; armar(); parte = antes },
    /** Barra entre dos puntos. */
    barra(desde, hasta, grosor, material, padre = null) {
      const a = new THREE.Vector3(...desde), b = new THREE.Vector3(...hasta), eje = b.clone().sub(a)
      const giro = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje.clone().normalize())
      const lugar = new THREE.Matrix4().compose(a.add(b).multiplyScalar(.5), giro, new THREE.Vector3(1, 1, 1))
      poner(tubo(grosor, grosor, eje.length(), 10), material, undefined, undefined, padre ? lugar.premultiply(padre) : lugar)
    },
    /** Cable flojo que pasa por varios puntos. */
    cable(puntos, grosor, material = m.cable, padre = null) {
      const curva = new THREE.CatmullRomCurve3(puntos.map(p => new THREE.Vector3(...p)))
      poner(new THREE.TubeGeometry(curva, puntos.length * 5, grosor, 6), material, undefined, undefined, padre)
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
function plato({ poner, barra, cable }, [x, y, z], hacia, radio = .27, material = m.espejo) {
  const base = poner(tubo(.07, .09, .16), m.grafito, [x, y, z], [0, -hacia, 0])
  poner(tubo(.075, .075, .2), m.aluminio, [.13, -.04, 0], [0, 0, Math.PI / 2], base)
  poner(caja(.11, .13, .17), m.negro, [.25, -.06, 0], [0, 0, 0], base)
  const cabeza = new THREE.Matrix4().makeRotationZ(.55).setPosition(.38, -.16, 0).premultiply(base)
  const curva = Array.from({ length: 14 }, (_, i) => new THREE.Vector2(.02 + i / 13 * radio, (i / 13) ** 2 * radio * .42))
  const cuenco = new THREE.LatheGeometry(curva, 48).rotateX(Math.PI)
  poner(cuenco, material, undefined, undefined, cabeza)
  poner(new THREE.TorusGeometry(radio + .015, .012, 8, 48).rotateX(Math.PI / 2), m.aluminio, [0, -radio * .42, 0], undefined, cabeza)
  poner(tubo(.014, .024, radio * .3, 12), m.aluminio, [0, -radio * .15, 0], undefined, cabeza)
  poner(tubo(.05, .035, .04, 16), m.claro, [0, -radio * .8, 0], undefined, cabeza)
  // tres patas sostienen el foco; atrás, el cubo y las costillas que mantienen la forma
  poner(tubo(.07, .085, .05, 24), m.grafito, [0, .012, 0], undefined, cabeza)
  for (let i = 0; i < 9; i++) {
    const giro = new THREE.Matrix4().makeRotationY(i * Math.PI * 2 / 9).premultiply(cabeza)
    if (i % 3 === 0) barra([radio * .92, -radio * .36, 0], [.03, -radio * .8, 0], .007, m.aluminio, giro)
    cable([.25, .5, .75, .98].map(d => [d * radio, .004 - d * d * radio * .42, 0]), .008, m.aluminio, giro)
  }
  cable([[.02, .09, .05], [.12, .06, .09], [.24, .03, .1], [.33, -.08, .05]], .01, m.cable, base)
}

/** Enlace láser: caja negra con una lente y su tapa redonda. */
function laser({ poner }, [x, y, z], hacia, escala = 1) {
  const e = escala, base = poner(caja(.3 * e, .22 * e, .24 * e), m.negro, [x, y, z], [0, -hacia, 0])
  poner(tubo(.13 * e, .13 * e, .05 * e, 32), m.grafito, [0, .13 * e, 0], undefined, base)
  poner(tubo(.09 * e, .1 * e, .2 * e, 32), m.grafito, [.18 * e, 0, 0], [0, 0, -Math.PI / 2], base)
  poner(new THREE.SphereGeometry(.082 * e, 24, 12, 0, 7, 0, 1.1), m.lente, [.245 * e, 0, 0], [0, 0, -Math.PI / 2], base)
  poner(tubo(.12 * e, .12 * e, .06 * e, 32), m.negro, [0, -.14 * e, 0], undefined, base)
  poner(tubo(.108 * e, .1 * e, .1 * e, 32, true), m.negro, [.29 * e, 0, 0], [0, 0, -Math.PI / 2], base) // el parasol
  poner(new THREE.TorusGeometry(.108 * e, .007 * e, 8, 32).rotateY(Math.PI / 2), m.aluminio, [.34 * e, 0, 0], undefined, base)
  for (let i = 0; i < 6; i++) poner(caja(.014 * e, .16 * e, .28 * e), m.aluminio, [(-.13 + i * .035) * e, 0, 0], undefined, base) // aletas para largar calor
}

/** Cámara que reconoce estrellas: un tubo negro abocinado que mira al cielo. */
function rastreador({ poner }, [x, y, z], giroX, giroZ, material = m.negro) {
  const base = poner(tubo(.055, .055, .14), material, [x, y, z], [giroX, 0, giroZ])
  poner(tubo(.1, .055, .16, 24, true), material, [0, .14, 0], undefined, base)
  poner(tubo(.106, .106, .025, 24, true), m.aluminio, [0, .22, 0], undefined, base)
  poner(tubo(.096, .052, .15, 24, true), m.negro, [0, .143, 0], undefined, base)
  poner(tubo(.05, .05, .01), m.lente, [0, .075, 0], undefined, base)
  poner(caja(.15, .03, .15), m.grafito, [0, -.07, 0], undefined, base)
}

/** Motor de plasma: un anillo por donde sale el gas y el cátodo al medio. */
function motor({ poner }, [x, y, z], giroX) {
  const base = poner(tubo(.13, .15, .16, 32), m.grafito, [x, y, z], [giroX, 0, 0])
  const canal = [[.128, .08], [.128, .1], [.108, .104], [.106, .085], [.062, .085], [.06, .104], [0, .104]].map(p => new THREE.Vector2(...p))
  poner(new THREE.LatheGeometry(canal, 40), m.blanco, undefined, undefined, base)
  poner(new THREE.RingGeometry(.072, .097, 40).rotateX(-Math.PI / 2), m.plasma, [0, .087, 0], undefined, base)
  poner(tubo(.02, .03, .05, 12), m.oro, [0, .12, 0], undefined, base)
  for (let i = 0; i < 8; i++) poner(tubo(.008, .008, .012, 6), m.aluminio, [Math.cos(i * Math.PI / 4) * .118, .106, Math.sin(i * Math.PI / 4) * .118], undefined, base)
  poner(tubo(.162, .172, .09, 24), m.mantaOro, [0, -.05, 0], undefined, base)
}

/** Sensor de sol: un cubito con ventana. Al lado, una luz testigo. */
function sensor({ poner }, [x, y, z]) {
  const base = poner(caja(.09, .05, .09), m.oro, [x, y, z])
  poner(caja(.05, .012, .05), m.lente, [0, .028, 0], undefined, base)
  poner(new THREE.SphereGeometry(.014, 12, 8), m.baliza, [.075, -.012, 0], undefined, base)
}

/** Placa de esquinas recortadas, como las antenas planas. */
function placa(ancho, fondo, alto, corte) {
  const x = ancho / 2, z = fondo / 2, forma = new THREE.Shape([[-x + corte, -z], [x - corte, -z], [x, -z + corte], [x, z - corte], [x - corte, z], [-x + corte, z], [-x, z - corte], [-x, -z + corte]].map(p => new THREE.Vector2(...p)))
  return new THREE.ExtrudeGeometry(forma, { depth: alto, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, alto / 2, 0)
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
  for (let i = 1; i < tramos; i++) {
    t.poner(caja(ancho, .022, .036), bisagra, [0, i * alto, 0])
    for (const d of [-.36, 0, .36]) t.poner(tubo(.024, .024, .16, 10), m.aluminio, [d * ancho, i * alto, -.012], [0, 0, Math.PI / 2])
  }
  for (const d of [-.25, .25]) t.poner(caja(.05, largo - .1, .04), m.marcoOscuro, [d * ancho, largo / 2, -.03]) // largueros de atrás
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
  poner(manta(.24, .06, .16), m.mantaOro, [.76, y + .03, -.53])
  for (const [x, z, w] of [[-.61, .725, .6], [.6, .725, .56], [.08, -.725, 1.9]]) poner(manta(w, ALTO * .9, .035), m.mantaPlata, [x, 0, z])
  t.cable([[.42, y + .04, -.08], [.3, y + .03, .02], [.28, y + .03, .3], [.12, y + .025, .5], [0, y, .57]], .009)
  t.cable([[.46, y + .04, -.08], [.44, y + .03, .1], [.45, y + .03, .4], [.56, y + .025, .55], [.6, y, .69]], .009, m.negro)
  sensor(t, [-1.1, y + .02, .5])
  sensor(t, [1.2, y + .02, .4])
  barra([.36, y + .03, .1], [.36, y + .03, .5], .022, m.negro)
  barra([.52, y + .03, .1], [.52, y + .03, .5], .022, m.negro)
  // abajo, las antenas que hablan con las casas
  de('antena', () => { for (const [x, z] of [[-.88, .1], [-.28, .1], [.32, .1], [.92, .05]]) poner(placa(.55, .78, .03, .08), m.antena, [x, -y - .02, z]) })
  // lado de atrás: tanques de gas y las cuatro ruedas que lo orientan
  for (const [dy, dz] of [[.03, 0], [-.08, -.07]]) {
    poner(tubo(.055, .055, .6), m.aluminio, [-.36, dy, -.79 + dz], [0, 0, Math.PI / 2])
    for (const s of [-.2, .2]) poner(tubo(.06, .06, .03), m.grafito, [-.36 + s, dy, -.79 + dz], [0, 0, Math.PI / 2])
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
    poner(caja(.045, ALTO + .05, Z), m.riel, [lado * (X / 2 - .01), 0, 0]) // los rieles brillantes de los lados largos
    poner(caja(.028, .045, Z - .1), m.oro, [lado * lomo * .32, y + .03, 0])
    poner(caja(X, ALTO * .9, .05), m.grafito, [0, 0, lado * (Z / 2 - .01)])
    for (const s of [-1, 1]) poner(manta(X * .44, ALTO * .72, .05), m.mantaPlata, [s * X * .24, 0, lado * (Z / 2 + .015)])
    sensor(t, [lado * (X / 2 - .1), y + .05, lado * (Z / 2 - .12)])
    for (const z of [-1, 1]) poner(tubo(.075, .085, .1, 24), m.aluminio, [lado * X * .36, y + .05, z * Z * .33]) // de acá se traban unos con otros en el cohete
  }
  if (vigas) {
    poner(caja(lomo, .16, Z), m.grafito, [0, y + .05, 0])
    for (const s of [-1, 1]) poner(caja(X, .12, lomo * .8), m.grafito, [0, y + .05, s * Z / 6])
    poner(caja(X, ALTO + .14, .3), m.aluminio, [0, .04, -Z / 2 + .05])
  } else for (let i = 0; i < Z * 2; i++) { // el lomo: cajas, cruces y cables
    const z = -Z / 2 + .3 + i * .5
    if (z > Z / 2 - .2) break
    poner(caja(lomo * (.35 + azar(i) * .3), .07 + azar(i + 9) * .09, .2 + azar(i + 4) * .16), [m.grafito, m.aluminio, m.mantaOro][i % 3], [(azar(i + 2) - .5) * lomo * .3, y + .07, z])
    barra([-lomo * .32, y + .06, z + .24], [lomo * .32, y + .06, z + .24], .012, m.aluminio)
  }
  if (!vigas) for (const [dx, material] of [[-.42, m.cable], [-.36, m.negro], [.4, m.cable]]) { // mazos de cables a lo largo del lomo
    t.cable(Array.from({ length: 12 }, (_, i) => [lomo * (dx + (azar(i + dx * 50) - .5) * .06), y + .035, -Z / 2 + .15 + i * (Z - .3) / 11]), .009, material)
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
    b.poner(tubo(.13, .13, .03, 32), m.aluminio, [lado * .03, 0, 0], [0, 0, Math.PI / 2])
    b.poner(tubo(.105, .105, .07, 32), m.mantaOro, [lado * .1, 0, 0], [0, 0, Math.PI / 2])
    for (const s of [-1, 1]) {
      b.barra([lado * .08, 0, s * .05], [lado * brazo * .5, 0, s * medidas.ancho * .2], .032, m.negro)
      b.barra([lado * brazo * .5, 0, s * medidas.ancho * .2], [lado * brazo, 0, s * medidas.ancho * .24], .032, m.negro)
      b.poner(tubo(.05, .05, .1, 20), m.aluminio, [lado * brazo * .5, 0, s * medidas.ancho * .2]) // el codo
      b.poner(caja(.12, .1, .12), m.aluminio, [lado * (brazo - .06), 0, s * medidas.ancho * .24])
      b.cable([[.1, .05, .07], [brazo * .25, .045, medidas.ancho * .11], [brazo * .5, .07, medidas.ancho * .2], [brazo * .75, .045, medidas.ancho * .222], [brazo, .05, medidas.ancho * .24]].map(([x, y, z]) => [lado * x, y, s * z]), .009)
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
