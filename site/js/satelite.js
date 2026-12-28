// Los modelos de Starlink, armados mirando un V1.5 real (California Science Center), las imágenes que publicó SpaceX
// y, para las medidas del V3, una foto en órbita con escala (HEO). SpaceX no publica planos:
// la forma y el lugar de cada pieza chica son aproximados. Qué piezas están confirmadas lo dice partes.js.
// Medidas en metros. Ejes: x al costado, y hacia arriba (lejos de la Tierra), z hacia atrás.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { azar, crearMateriales, topar } from './materiales.js'
import { estadoDe } from './partes.js'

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

const lugar = ([x, y, z] = [0, 0, 0], [gx, gy, gz] = [0, 0, 0]) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(gx, gy, gz)).setPosition(x, y, z)

/**
 * Un taller: junta piezas y al final deja una malla por parte, pieza y material, así cuesta poco dibujarlo y se sabe qué se tocó.
 * Cada malla guarda cuánto se corre cada punto en la vista separada (morphTargets): al estar juntas, no se las puede mover de a una.
 */
function taller(parte, pieza) {
  const grupos = new Map()
  let lejos = [0, 0, 0], aparte = [0, 0, 0], adentro = false
  const poner = (geometria, material, donde, giro, padre = null) => {
    const sitio = lugar(donde, giro)
    if (padre) sitio.premultiply(padre)
    const desvio = new THREE.Vector3(...aparte)
    if (padre) desvio.applyMatrix3(new THREE.Matrix3().setFromMatrix4(padre))
    desvio.add(new THREE.Vector3(...lejos))
    const clave = `${parte} ${pieza} ${adentro} ${material.uuid}`
    if (!grupos.has(clave)) grupos.set(clave, { parte, pieza, material, adentro, sueltas: [], desvios: [], punto: new THREE.Vector3().setFromMatrixPosition(sitio), desvio })
    const suelta = geometria.index ? geometria.toNonIndexed() : geometria.clone()
    if (material.userData.metros) enMetros(suelta, material.userData.metros)
    const grupo = grupos.get(clave)
    grupo.sueltas.push(suelta.applyMatrix4(sitio))
    for (let i = 0; i < suelta.attributes.position.count; i++) grupo.desvios.push(desvio.x, desvio.y, desvio.z)
    geometria.dispose()
    return sitio
  }
  return {
    poner,
    /** Lo que se arme adentro es de esa parte. corrida: cuánto se aleja del cuerpo en la vista separada. */
    de(otra, armar, corrida = [0, 0, 0]) { const antes = [parte, lejos]; parte = otra; lejos = corrida; armar(); [parte, lejos] = antes },
    /** Lo que se arme adentro es de esa pieza. corrida: cuánto se separa de su parte, en los ejes del padre. */
    piezaDe(otra, armar, corrida = [0, 0, 0]) { const antes = [pieza, aparte]; pieza = otra; aparte = corrida; armar(); [pieza, aparte] = antes },
    /** Lo que se arme adentro no se ve hasta separar las piezas. */
    guardado(armar) { adentro = true; armar(); adentro = false },
    /** Barra entre dos puntos. */
    barra(desde, hasta, grosor, material, padre = null) {
      const a = new THREE.Vector3(...desde), b = new THREE.Vector3(...hasta), eje = b.clone().sub(a)
      const barra = tubo(grosor, grosor, eje.length(), 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje.clone().normalize()))
      poner(barra, material, a.add(b).multiplyScalar(.5).toArray(), undefined, padre)
    },
    /** Cable flojo que pasa por varios puntos. */
    cable(puntos, grosor, material = m.cable, padre = null) {
      const curva = new THREE.CatmullRomCurve3(puntos.map(p => new THREE.Vector3(...p)))
      poner(new THREE.TubeGeometry(curva, puntos.length * 4, grosor, 5), material, undefined, undefined, padre)
    },
    * terminar() {
      const grupo = new THREE.Group()
      for (const { sueltas, desvios, material, ...datos } of grupos.values()) {
        const geometria = mergeGeometries(sueltas)
        geometria.morphAttributes.position = [new THREE.Float32BufferAttribute(desvios, 3)]
        geometria.morphTargetsRelative = true
        const malla = new THREE.Mesh(geometria, material)
        malla.userData = { ...datos, material } // punto y desvio: dónde está la primera y hacia dónde se corre, para saber de qué lado mirarla
        malla.castShadow = malla.receiveShadow = true
        grupo.add(malla)
        for (const suelta of sueltas) suelta.dispose()
        yield
      }
      return grupo
    },
  }
}

/** Ficha con dos bocas y un cable corto que va hasta la pieza. */
function conector({ poner, cable, piezaDe }, [x, y, z], padre, corrida) {
  piezaDe('conector', () => {
    poner(caja(.05, .035, .06), m.negro, [x, y, z], undefined, padre)
    for (const s of [-1, 1]) poner(tubo(.011, .011, .03, 10), m.oro, [x, y + .025, z + s * .016], undefined, padre)
    cable([[x, y + .035, z + .016], [x + .02, y + .06, z + .01], [x + .05, y + .03, z - .01], [x + .06, y - .01, z]], .006, m.cable, padre)
  }, corrida)
}
/** Tornillos en ronda, sobre un plano que mira hacia +y. */
function tornillos({ poner }, cuantos, radio, y, padre) {
  for (let i = 0; i < cuantos; i++) { const a = (i + .5) * 2 * Math.PI / cuantos; poner(tubo(.008, .008, .012, 6), m.claro, [Math.cos(a) * radio, y, Math.sin(a) * radio], undefined, padre) }
}

/** Plato espejado sobre un brazo con dos giros. Apunta hacia abajo y afuera. */
function plato(t, punto, hacia, radio = .27, material = m.espejo, conModem = false) {
  const { poner, barra, cable, piezaDe } = t, base = lugar(punto, [0, -hacia, 0])
  piezaDe('reflector', () => {
    const cabeza = lugar([.38, -.16, 0], [0, 0, .55]).premultiply(base)
    const curva = Array.from({ length: 12 }, (_, i) => new THREE.Vector2(.02 + i / 11 * radio, (i / 11) ** 2 * radio * .42))
    poner(new THREE.LatheGeometry(curva, 40).rotateX(Math.PI), material, undefined, undefined, cabeza)
    poner(new THREE.TorusGeometry(radio + .015, .012, 6, 40).rotateX(Math.PI / 2), m.aluminio, [0, -radio * .42, 0], undefined, cabeza)
    poner(tubo(.07, .085, .05, 24), m.grafito, [0, .012, 0], undefined, cabeza) // atrás, el cubo y las costillas que mantienen la forma
    for (let i = 0; i < 9; i++) cable([.25, .6, .98].map(d => [d * radio, .004 - d * d * radio * .42, 0]), .008, m.aluminio, lugar(undefined, [0, i * Math.PI * 2 / 9, 0]).premultiply(cabeza))
    piezaDe('foco', () => { // tres patas lo sostienen
      poner(tubo(.014, .024, radio * .3, 12), m.aluminio, [0, -radio * .15, 0], undefined, cabeza)
      poner(tubo(.05, .035, .04, 16), m.claro, [0, -radio * .8, 0], undefined, cabeza)
      for (let i = 0; i < 3; i++) barra([radio * .92, -radio * .36, 0], [.03, -radio * .8, 0], .007, m.aluminio, lugar(undefined, [0, i * Math.PI * 2 / 3, 0]).premultiply(cabeza))
    }, [0, -radio * 1.3, 0])
  }, [.24, -.16, 0])
  piezaDe('soporte', () => poner(tubo(.07, .09, .16), m.grafito, undefined, undefined, base), [-.2, 0, 0])
  piezaDe('giro', () => {
    poner(tubo(.075, .075, .2), m.aluminio, [.13, -.04, 0], [0, 0, Math.PI / 2], base)
    poner(caja(.11, .13, .17), m.negro, [.25, -.06, 0], [0, 0, 0], base)
    for (const s of [-1, 1]) poner(tubo(.045, .045, .02, 20), m.aluminio, [.25, -.06, s * .092], [Math.PI / 2, 0, 0], base) // el segundo eje
  })
  if (conModem) piezaDe('modem', () => {
    poner(caja(.2, .05, .16), m.grafito, [.02, .11, 0], undefined, base)
    poner(caja(.21, .015, .17), m.aluminio, [.02, .143, 0], undefined, base)
  }, [0, .25, 0])
  piezaDe('conector', () => cable([[.02, .09, .05], [.12, .06, .09], [.24, .03, .1], [.33, -.08, .05]], .01, m.cable, base), [0, .1, .16])
}

/** Enlace láser: una caja con un telescopio que mira hacia +x, sobre una base que gira. */
function laser(t, punto, hacia, escala = 1) {
  const { poner, piezaDe } = t, base = lugar(punto, [0, -hacia, 0]).scale(new THREE.Vector3(escala, escala, escala)), acostado = [0, 0, -Math.PI / 2]
  piezaDe('carcasa', () => {
    poner(caja(.3, .22, .24), m.negro, undefined, undefined, base)
    poner(tubo(.13, .13, .05, 24), m.grafito, [0, .13, 0], undefined, base)
    tornillos(t, 8, .115, .158, base)
  })
  piezaDe('telescopio', () => {
    poner(tubo(.09, .1, .2, 24), m.grafito, [.18, 0, 0], acostado, base)
    for (const x of [.17, .21]) poner(new THREE.TorusGeometry(.096, .006, 6, 24).rotateY(Math.PI / 2), m.aluminio, [x, 0, 0], undefined, base)
  }, [.24, 0, 0])
  piezaDe('lente', () => poner(new THREE.SphereGeometry(.082, 20, 8, 0, 7, 0, 1.1), m.lente, [.245, 0, 0], acostado, base), [.42, 0, 0])
  piezaDe('parasol', () => {
    poner(tubo(.108, .1, .1, 24, true), m.negro, [.29, 0, 0], acostado, base)
    poner(new THREE.TorusGeometry(.108, .007, 6, 24).rotateY(Math.PI / 2), m.aluminio, [.34, 0, 0], undefined, base)
  }, [.62, 0, 0])
  piezaDe('disipador', () => { // aletas para largar calor
    poner(caja(.012, .19, .22), m.aluminio, [-.154, 0, 0], undefined, base)
    for (let i = 0; i < 8; i++) poner(caja(.05, .008, .22), m.aluminio, [-.182, -.084 + i * .024, 0], undefined, base)
  }, [-.24, 0, 0])
  piezaDe('giro', () => {
    poner(tubo(.12, .12, .06, 24), m.negro, [0, -.14, 0], undefined, base)
    for (const s of [-1, 1]) {
      poner(caja(.08, .24, .02), m.grafito, [0, -.03, s * .134], undefined, base) // la horquilla
      poner(tubo(.03, .03, .02, 20), m.aluminio, [0, .04, s * .15], [Math.PI / 2, 0, 0], base)
    }
  }, [0, -.2, 0])
  piezaDe('soporte', () => { poner(caja(.3, .02, .3), m.aluminio, [0, -.18, 0], undefined, base); tornillos(t, 6, .135, -.166, base) }, [0, -.36, 0])
  conector(t, [-.09, -.05, .15], base, [0, 0, .22])
}

/** Cámara que reconoce estrellas: un tubo negro abocinado que mira al cielo. */
function rastreador(t, punto, giroX, giroZ, material = m.negro) {
  const { poner, piezaDe } = t, base = lugar(punto, [giroX, 0, giroZ])
  piezaDe('optica', () => {
    poner(tubo(.05, .05, .01), m.lente, [0, .075, 0], undefined, base)
    poner(new THREE.TorusGeometry(.05, .005, 6, 24).rotateX(Math.PI / 2), m.aluminio, [0, .08, 0], undefined, base)
  }, [0, .16, 0])
  piezaDe('parasol', () => {
    poner(tubo(.1, .055, .16, 24, true), material, [0, .14, 0], undefined, base)
    poner(tubo(.106, .106, .025, 24, true), m.aluminio, [0, .22, 0], undefined, base)
    poner(tubo(.096, .052, .15, 24, true), m.negro, [0, .143, 0], undefined, base)
    for (const [y, r] of [[.12, .068], [.17, .084]]) poner(new THREE.RingGeometry(r - .012, r, 24).rotateX(-Math.PI / 2), m.negro, [0, y, 0], undefined, base) // cortan la luz de costado
  }, [0, .3, 0])
  piezaDe('carcasa', () => poner(tubo(.055, .055, .14), material, undefined, undefined, base))
  piezaDe('disipador', () => { for (let i = 0; i < 4; i++) poner(tubo(.07, .07, .006, 20), m.aluminio, [0, -.045 + i * .02, 0], undefined, base) }, [0, -.14, 0])
  piezaDe('soporte', () => { poner(caja(.15, .03, .15), m.grafito, [0, -.07, 0], undefined, base); tornillos(t, 4, .09, -.052, base) }, [0, -.28, 0])
  conector(t, [.075, -.02, 0], base, [.16, 0, 0])
}

/** Motor de plasma, mira hacia +y: un anillo por donde sale el gas y el cátodo al medio. */
function motor(t, punto, giroX) {
  const { poner, cable, piezaDe } = t, base = lugar(punto, [giroX, 0, 0])
  piezaDe('canal', () => {
    const canal = [[.128, .08], [.128, .1], [.108, .104], [.106, .085], [.062, .085], [.06, .104], [0, .104]].map(p => new THREE.Vector2(...p))
    poner(new THREE.LatheGeometry(canal, 40), m.blanco, undefined, undefined, base)
    poner(new THREE.RingGeometry(.072, .097, 40).rotateX(-Math.PI / 2), m.plasma, [0, .087, 0], undefined, base)
  }, [0, .2, 0])
  piezaDe('carcasa', () => { poner(tubo(.13, .15, .16, 32, true), m.grafito, undefined, undefined, base); tornillos(t, 8, .118, .106, base) })
  piezaDe('catodo', () => {
    poner(tubo(.02, .03, .05, 16), m.oro, [0, .12, 0], undefined, base)
    poner(tubo(.012, .012, .12, 12), m.aluminio, [0, .04, 0], undefined, base)
  }, [0, .42, 0])
  piezaDe('anodo', () => poner(new THREE.TorusGeometry(.084, .009, 8, 32).rotateX(Math.PI / 2), m.oro, [0, .07, 0], undefined, base), [0, .1, 0])
  piezaDe('iman', () => {
    poner(tubo(.125, .125, .015, 32), m.grafito, [0, -.06, 0], undefined, base)
    for (let i = 0; i < 4; i++) poner(tubo(.02, .02, .09, 14), m.cobre, [Math.cos(i * Math.PI / 2) * .1, 0, Math.sin(i * Math.PI / 2) * .1], undefined, base)
    poner(tubo(.032, .032, .1, 18), m.cobre, [0, 0, 0], undefined, base)
  }, [0, -.2, 0])
  piezaDe('aislante', () => poner(tubo(.162, .172, .09, 24, true), m.mantaOro, [0, -.05, 0], undefined, base), [0, -.34, 0])
  piezaDe('soporte', () => { poner(caja(.36, .02, .3), m.aluminio, [0, -.1, 0], undefined, base); tornillos(t, 4, .16, -.086, base) }, [0, -.44, 0])
  piezaDe('gas', () => {
    poner(caja(.05, .06, .05), m.aluminio, [.2, -.03, 0], undefined, base)
    poner(tubo(.014, .014, .06, 10), m.oro, [.2, .02, 0], undefined, base)
    cable([[.2, .04, 0], [.2, .075, .02], [.16, .07, .04], [.13, .02, .03]], .006, m.aluminio, base)
  }, [.2, 0, 0])
}

/** Rueda de giro, con el eje en +y. Adentro de la carcasa, un volante con casi todo el peso en el borde. */
function rueda(t, punto, giro, material = m.aluminio) {
  const { poner, piezaDe } = t, base = lugar(punto, giro)
  piezaDe('volante', () => {
    poner(new THREE.LatheGeometry([[.056, -.016], [.076, -.016], [.076, .016], [.056, .016], [.056, -.016]].map(p => new THREE.Vector2(...p)), 32), m.claro, undefined, undefined, base)
    poner(tubo(.018, .018, .03, 16), m.claro, undefined, undefined, base)
    for (let i = 0; i < 5; i++) poner(caja(.046, .008, .012), m.claro, [.036, 0, 0], undefined, lugar(undefined, [0, i * Math.PI * 2 / 5, 0]).premultiply(base))
  }, [0, .12, 0])
  piezaDe('carcasa', () => {
    poner(tubo(.085, .085, .036, 28, true), material, [0, -.012, 0], undefined, base)
    poner(tubo(.085, .085, .004, 28), material, [0, -.028, 0], undefined, base)
  })
  piezaDe('carcasa', () => { poner(tubo(.085, .085, .024, 28), material, [0, .018, 0], undefined, base); tornillos(t, 6, .072, .033, base) }, [0, .32, 0])
  piezaDe('eje', () => {
    poner(tubo(.007, .007, .05, 12), m.aluminio, undefined, undefined, base)
    for (const y of [-.019, .019]) poner(new THREE.TorusGeometry(.012, .004, 6, 16).rotateX(Math.PI / 2), m.oro, [0, y, 0], undefined, base)
  }, [0, .21, 0])
  piezaDe('bobina', () => poner(tubo(.034, .034, .01, 20), m.cobre, [0, -.021, 0], undefined, base), [0, .06, 0])
  piezaDe('soporte', () => { for (const s of [-1, 1]) poner(caja(.03, .014, .2), m.grafito, [s * .05, -.037, 0], undefined, base) }, [0, -.12, 0])
  conector(t, [.1, -.012, 0], base, [.12, 0, 0])
}

/** Antena plana: por fuera, la cara con los elementos; adentro, la placa de circuitos y el disipador que da al cuerpo. */
function antena(t, ancho, fondo, alto, corte, punto, material = m.antena) {
  const { poner, piezaDe, guardado } = t, base = lugar(punto)
  piezaDe('cara', () => poner(placa(ancho, fondo, alto, corte), material, undefined, undefined, base), [0, -.5, 0])
  guardado(() => {
    piezaDe('circuito', () => {
      poner(caja(ancho * .92, .006, fondo * .92), m.circuito, undefined, undefined, base)
      for (let i = 0; i < 12; i++) poner(caja(.07, .004, .07), m.negro, [((i % 4) - 1.5) * ancho * .22, .005, (Math.floor(i / 4) - 1) * fondo * .28], undefined, base)
    }, [0, -.28, 0])
    piezaDe('disipador', () => {
      poner(caja(ancho * .9, .004, fondo * .9), m.aluminio, [0, .009, 0], undefined, base)
      for (let i = 0; i < 9; i++) poner(caja(.008, .008, fondo * .86), m.aluminio, [(i - 4) * ancho * .1, .014, 0], undefined, base)
    }, [0, -.1, 0])
    piezaDe('conector', () => { for (const s of [-1, 1]) poner(caja(.09, .008, .03), m.oro, [s * ancho * .3, .008, fondo * .43], undefined, base) }, [0, -.22, .1])
  })
}

/** Sensor de sol: un cubito con ventana. Al lado, una luz testigo. */
function sensor({ poner, piezaDe }, punto, corrida) {
  const base = lugar(punto)
  piezaDe('sensor', () => {
    poner(caja(.09, .05, .09), m.oro, undefined, undefined, base)
    poner(caja(.05, .012, .05), m.lente, [0, .028, 0], undefined, base)
    poner(new THREE.SphereGeometry(.014, 12, 8), m.baliza, [.075, -.012, 0], undefined, base)
  }, corrida)
}

/** Placa de esquinas recortadas, como las antenas planas. */
function placa(ancho, fondo, alto, corte) {
  const x = ancho / 2, z = fondo / 2, forma = new THREE.Shape([[-x + corte, -z], [x - corte, -z], [x, -z + corte], [x, z - corte], [x - corte, z], [-x + corte, z], [-x, z - corte], [-x, -z + corte]].map(p => new THREE.Vector2(...p)))
  return new THREE.ExtrudeGeometry(forma, { depth: alto, bevelEnabled: true, bevelSize: .01, bevelThickness: .01, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, alto / 2, 0)
}

/** Ala: tramos unidos por bisagras. Crece hacia +y y las celdas miran a +z. */
function* ala({ ancho, largo, tramos, celda, bisagra, raiz }) {
  const t = taller('panel', 'marco'), { poner, cable, piezaDe } = t, alto = largo / tramos
  const corrida = (i, z) => [0, .8 + i * alto * .16, z] // separado, los tramos se abren y las capas se despegan
  for (let i = 0; i < tramos; i++) {
    // apenas en zigzag, como quedan al desplegarse
    const tramo = lugar([0, (i + .5) * alto, 0], [(i % 2 ? 1 : -1) * .012, 0, 0])
    piezaDe('celda', () => poner(new THREE.PlaneGeometry(ancho * .996, alto * .985), celda, [0, 0, .013], undefined, tramo), corrida(i, .45))
    piezaDe('dorso', () => poner(new THREE.PlaneGeometry(ancho * .996, alto * .985), m.dorso, [0, 0, -.013], [0, Math.PI, 0], tramo), corrida(i, -.4))
    piezaDe('marco', () => {
      poner(caja(ancho * .998, alto * .99, .022), m.marcoOscuro, undefined, undefined, tramo)
      for (const lado of [-1, 1]) {
        poner(caja(.028, alto, .036), bisagra, [lado * ancho / 2, (i + .5) * alto, 0])
        for (const d of [-.15, .15]) poner(caja(.05, .07, .045), m.marcoOscuro, [lado * (ancho / 2 + .03), (i + .5 + d) * alto, 0])
      }
      for (const d of [-.25, .25]) poner(caja(.05, alto, .04), m.marcoOscuro, [d * ancho, (i + .5) * alto, -.03]) // largueros de atrás
    }, corrida(i, 0))
    yield
  }
  for (let i = 1; i < tramos; i++) piezaDe('bisagra', () => {
    poner(caja(ancho, .022, .036), bisagra, [0, i * alto, 0])
    for (const d of [-.36, 0, .36]) {
      poner(tubo(.024, .024, .16, 10), m.aluminio, [d * ancho, i * alto, -.012], [0, 0, Math.PI / 2])
      for (const s of [-1, 1]) poner(caja(.05, .07, .008), m.aluminio, [d * ancho, i * alto + s * .045, -.02])
    }
  }, corrida(i - .5, -.8))
  piezaDe('marco', () => poner(caja(ancho, .09, .09), raiz, [0, -.02, 0]), corrida(0, 0))
  piezaDe('marco', () => poner(caja(ancho, .04, .05), bisagra, [0, largo, 0]), corrida(tramos - 1, 0))
  piezaDe('conector', () => {
    for (const s of [-1, 1]) {
      poner(caja(.12, .05, .05), m.negro, [s * ancho * .12, .05, -.045])
      cable([[s * ancho * .12, .05, -.07], [s * ancho * .1, -.02, -.08], [s * ancho * .06, -.06, -.04]], .01)
    }
  }, [0, .7, -.6])
  yield
  return yield* t.terminar()
}

// ---- cada modelo
// Son generadores: en cada yield se puede dejar para el cuadro que viene, así armarlos no traba la imagen.
/** V1 y V1.5: cuerpo con muescas y una sola ala parada sobre su lado largo, como una aleta. */
function* crearV1(conLaser) {
  const t = taller('cuerpo', 'estructura'), { poner, barra, cable, de, piezaDe } = t, ALTO = .16
  const borde = [[-.92, -.7], [1.08, -.7], [1.08, -.55], [1.32, -.55], [1.38, .48], [1.12, .55], [.92, .7], [.28, .7], [.2, .56], [-.2, .56], [-.28, .7], [-.95, .7], [-1.38, .53], [-1.24, -.36], [-1.12, -.44]]
  // la figura se dibuja en x, z y se acuesta: por eso z cambia de signo
  const forma = new THREE.Shape(borde.map(([x, z]) => new THREE.Vector2(x, -z)))
  poner(new THREE.ExtrudeGeometry(forma, { depth: ALTO, bevelEnabled: true, bevelSize: .014, bevelThickness: .014, bevelSegments: 2 }).rotateX(-Math.PI / 2), m.chapa, [0, -ALTO / 2, 0])
  yield
  const y = ALTO / 2 + .014
  piezaDe('cubierta', () => { // las tapas claras de arriba
    for (const [x, z, w, f] of [[-.82, .3, .56, .5], [-.62, -.27, .6, .46], [-.1, .1, .44, .62], [.92, -.05, .5, .72]]) poner(placa(w, f, .02, .07), m.tapa, [x, y + .012, z])
  }, [0, .5, 0])
  piezaDe('equipo', () => poner(caja(.34, .05, .34), m.grafito, [.42, y + .03, -.25]), [0, .8, 0])
  piezaDe('aislante', () => poner(manta(.24, .06, .16), m.mantaOro, [.76, y + .03, -.53]), [0, .8, 0])
  for (const [x, z, w] of [[-.61, .725, .6], [.6, .725, .56], [.08, -.725, 1.9]]) piezaDe('aislante', () => poner(manta(w, ALTO * .9, .035), m.mantaPlata, [x, 0, z]), [0, 0, Math.sign(z) * .3])
  yield
  piezaDe('conector', () => {
    cable([[.42, y + .04, -.08], [.3, y + .03, .02], [.28, y + .03, .3], [.12, y + .025, .5], [0, y, .57]], .009)
    cable([[.46, y + .04, -.08], [.44, y + .03, .1], [.45, y + .03, .4], [.56, y + .025, .55], [.6, y, .69]], .009, m.negro)
    barra([.36, y + .03, .1], [.36, y + .03, .5], .022, m.negro)
    barra([.52, y + .03, .1], [.52, y + .03, .5], .022, m.negro)
  }, [0, .65, 0])
  sensor(t, [-1.1, y + .02, .5], [0, .5, 0])
  sensor(t, [1.2, y + .02, .4], [0, .5, 0])
  yield
  // abajo, las antenas que hablan con las casas
  de('antena', () => { for (const [x, z] of [[-.88, .1], [-.28, .1], [.32, .1], [.92, .05]]) antena(t, .55, .78, .03, .08, [x, -y - .02, z]) }, [0, -.3, 0])
  yield
  // lado de atrás: las cuatro ruedas que lo orientan
  de('rueda', () => { for (let i = 0; i < 4; i++) rueda(t, [.24 + i * .2, .02, -.82], [Math.PI / 2 - .5, 0, (i - 1.5) * .3], i % 3 ? m.aluminio : m.blanco) }, [0, 0, -.6])
  yield
  // lado de adelante: motor, láseres y los cilindros de cobre; atrás, los tanques del gas
  de('motor', () => motor(t, [0, 0, .66], Math.PI / 2), [0, 0, .7])
  de('motor', () => piezaDe('tanque', () => {
    for (const [dy, dz] of [[.03, 0], [-.08, -.07]]) {
      poner(tubo(.055, .055, .6), m.aluminio, [-.36, dy, -.79 + dz], [0, 0, Math.PI / 2])
      for (const s of [-.2, .2]) poner(tubo(.06, .06, .03), m.grafito, [-.36 + s, dy, -.79 + dz], [0, 0, Math.PI / 2])
      for (const s of [-1, 1]) poner(new THREE.SphereGeometry(.055, 16, 12), m.aluminio, [-.36 + s * .3, dy, -.79 + dz])
    }
  }), [0, 0, -.5])
  yield
  if (conLaser) {
    de('laser', () => laser(t, [.52, .02, .84], Math.PI / 2 - .2, .8), [.1, 0, .8])
    de('laser', () => laser(t, [1.32, .04, -.72], -.5, .8), [.5, 0, -.5])
    de('laser', () => laser(t, [-1.46, .02, .28], Math.PI, .8), [-1.5, 0, 0])
    yield
  }
  de('cobre', () => {
    for (const x of [-.62, .98]) {
      piezaDe('cilindro', () => {
        poner(tubo(.085, .085, .26, 32, true), m.cobre, [x + .02, -.02, .98])
        poner(tubo(.087, .087, .02, 32), m.cobre, [x + .02, -.14, .98])
      }, [0, 0, .3])
      piezaDe('soporte', () => barra([x, 0, .66], [x + .02, .02, .9], .03, m.negro))
    }
  }, [0, 0, .3])
  for (const s of [-1, 1]) de('rastreador', () => rastreador(t, [s < 0 ? -1.36 : 1.44, .06, s < 0 ? -.2 : -.3], 0, -s * 1.1, m.aluminio), [s * .5, .3, 0])
  yield
  // en las puntas, los platos que hablan con las estaciones
  de('plato', () => plato(t, [-1.18, .02, -.42], Math.PI + .5, .25), [-.7, 0, -.4])
  de('plato', () => plato(t, [1.36, .02, .2], -.1, .25), [.9, 0, 0])
  yield
  de('plato', () => plato(t, [-1.1, 0, .64], Math.PI - .7, .2, m.negro), [-.6, 0, .5])
  de('plato', () => plato(t, [1.1, 0, .6], .8, .2, m.negro), [.6, 0, .6])
  yield

  const cuerpo = yield* t.terminar(), aleta = yield* ala({ ancho: 2.8, largo: 8.1, tramos: 12, celda: m.celdasV1, bisagra: m.marcoOscuro, raiz: m.grafito })
  aleta.position.set(.05, .16, -.66)
  cuerpo.add(aleta)
  const satelite = new THREE.Group()
  satelite.add(cuerpo)
  // gira entero hasta que el ala queda de frente al sol
  return { satelite, radio: 6.2, centro: 1.7, largo: 2.8, mirarAlSol: sol => { cuerpo.rotation.y = Math.atan2(sol.x, sol.z) } }
}

/** Lo que va adentro del cuerpo. SpaceX nombra estas piezas, pero no dice dónde van. */
function interior(t, X, Z) {
  const { poner, cable, de, piezaDe, guardado } = t
  guardado(() => {
    piezaDe('bateria', () => {
      for (const s of [-1, 1]) {
        poner(caja(X * .3, .12, Z * .24), m.grafito, [s * X * .28, 0, Z * .2])
        for (let i = 0; i < 6; i++) poner(caja(X * .28, .012, Z * .03), m.aluminio, [s * X * .28, .062, Z * (.2 + (i - 2.5) * .038)]) // los módulos
      }
    }, [0, .6, 0])
    piezaDe('computadora', () => {
      poner(caja(X * .22, .1, Z * .13), m.negro, [-X * .28, 0, -Z * .24])
      for (let i = 0; i < 9; i++) poner(caja(X * .2, .03, .008), m.aluminio, [-X * .28, .065, -Z * .24 + (i - 4) * Z * .013])
    }, [0, .6, 0])
    piezaDe('modem', () => {
      poner(caja(X * .22, .08, Z * .13), m.grafito, [X * .28, -.01, -Z * .24])
      poner(caja(X * .23, .015, Z * .135), m.aluminio, [X * .28, .04, -Z * .24])
    }, [0, .6, 0])
    piezaDe('conector', () => {
      for (const s of [-1, 1]) {
        poner(caja(.16, .05, .05), m.oro, [s * X * .28, 0, -Z * .155])
        cable([[s * X * .28, 0, -Z * .15], [s * X * .2, .02, -Z * .08], [s * X * .22, .02, 0], [s * X * .28, 0, Z * .075]], .012)
      }
    }, [0, .6, 0])
    // en ronda e inclinadas: así, con tres alcanza y la cuarta es de repuesto
    de('rueda', () => { for (let i = 0; i < 4; i++) { const a = (i + .5) * Math.PI / 2; rueda(t, [Math.cos(a) * .19, 0, Math.sin(a) * .19 - Z * .02], [Math.sin(a) * .5, 0, -Math.cos(a) * .5]) } }, [0, .75, 0])
  })
}

/** V2 Mini y V3: cuerpo chato y dos alas que giran, separadas del cuerpo por brazos. En el V3, dos vigas cruzan el lomo. */
function* crearV2({ x: X, z: Z, alto: ALTO, brazo, ala: medidas, platos, laseres, celular, vigas }) {
  const t = taller('cuerpo', 'estructura'), { poner, barra, cable, de, piezaDe, guardado } = t, y = ALTO / 2
  // una bandeja con costillas; la tapa se levanta en la vista separada
  poner(caja(X - .06, .02, Z - .06), m.negro, [0, -y + .01, 0])
  for (const s of [-1, 1]) {
    poner(caja(.02, ALTO, Z - .06), m.negro, [s * (X / 2 - .04), 0, 0])
    poner(caja(X - .06, ALTO, .02), m.negro, [0, 0, s * (Z / 2 - .04)])
  }
  guardado(() => { for (const z of [-.34, -.14, .06, .34]) poner(caja(X - .1, ALTO * .4, .02), m.aluminio, [0, -y * .55, z * Z]) })
  piezaDe('cubierta', () => poner(caja(X - .06, .02, Z - .06), m.negro, [0, y - .01, 0]), [0, 2.4, 0]) // alto, para que la cámara entre por debajo a mirar lo de adentro
  yield
  // arriba: dos columnas de película espejada, con el lomo de equipos al medio
  const lomo = X * (vigas ? .09 : .15), w = (X - lomo) / 2 - .1, filas = vigas ? 3 : 4, columnas = vigas ? 1 : 2
  for (const lado of [-1, 1]) {
    const cx = lado * (lomo / 2 + w / 2 + .03)
    piezaDe('pelicula', () => {
      for (let i = 0; i < columnas; i++) for (let j = 0; j < filas; j++) {
        poner(caja(w / columnas - .02, .025, (Z - .16) / filas - .02), m.pelicula, [cx - w / 2 + (i + .5) * w / columnas, y + .012, -(Z - .16) / 2 + (j + .5) * (Z - .16) / filas])
      }
    }, [0, 2.7, 0])
    poner(caja(.045, ALTO + .05, Z), m.riel, [lado * (X / 2 - .01), 0, 0]) // los rieles brillantes de los lados largos
    piezaDe('equipo', () => poner(caja(.028, .045, Z - .1), m.oro, [lado * lomo * .32, y + .03, 0]), [0, 2.85, 0])
    poner(caja(X, ALTO * .9, .05), m.grafito, [0, 0, lado * (Z / 2 - .01)])
    piezaDe('aislante', () => { for (const s of [-1, 1]) poner(manta(X * .44, ALTO * .72, .05), m.mantaPlata, [s * X * .24, 0, lado * (Z / 2 + .015)]) }, [0, 0, lado * .35])
    sensor(t, [lado * (X / 2 - .1), y + .05, lado * (Z / 2 - .12)], [0, 3, 0])
    piezaDe('traba', () => { for (const z of [-1, 1]) poner(tubo(.075, .085, .1, 24), m.aluminio, [lado * X * .36, y + .05, z * Z * .33]) }, [0, 3, 0]) // de acá se traban unos con otros en el cohete
    yield
  }
  if (vigas) piezaDe('estructura', () => {
    poner(caja(lomo, .16, Z), m.grafito, [0, y + .05, 0])
    for (const s of [-1, 1]) poner(caja(X, .12, lomo * .8), m.grafito, [0, y + .05, s * Z / 6])
    poner(caja(X, ALTO + .14, .3), m.aluminio, [0, .04, -Z / 2 + .05])
  }, [0, 3, 0])
  else {
    piezaDe('equipo', () => {
      for (let i = 0; i < Z * 2; i++) { // el lomo: cajas, cruces y cables
        const z = -Z / 2 + .3 + i * .5
        if (z > Z / 2 - .2) break
        poner(caja(lomo * (.35 + azar(i) * .3), .07 + azar(i + 9) * .09, .2 + azar(i + 4) * .16), [m.grafito, m.aluminio, m.mantaOro][i % 3], [(azar(i + 2) - .5) * lomo * .3, y + .07, z])
        barra([-lomo * .32, y + .06, z + .24], [lomo * .32, y + .06, z + .24], .012, m.aluminio)
      }
    }, [0, 2.85, 0])
    piezaDe('conector', () => {
      for (const [dx, material] of [[-.42, m.cable], [-.36, m.negro], [.4, m.cable]]) { // mazos de cables a lo largo del lomo
        cable(Array.from({ length: 12 }, (_, i) => [lomo * (dx + (azar(i + dx * 50) - .5) * .06), y + .035, -Z / 2 + .15 + i * (Z - .3) / 11]), .009, material)
      }
    }, [0, 2.85, 0])
  }
  yield
  interior(t, X, Z)
  yield
  // abajo: las antenas para las casas
  const ancho = X / 2 - .1, cuantas = Math.max(2, Math.round(Z * .78 / ancho))
  for (let j = 0; j < cuantas; j++) {
    const z = -Z * .41 + (j + .5) * Z * .82 / cuantas + .1, sola = j === cuantas - 1 // cinco en total en el V2: la última va al medio
    de('antena', () => { for (const lado of sola ? [0] : [-1, 1]) antena(t, ancho - .04, Z * .82 / cuantas - .06, .05, .09, [lado * (ancho / 2 + .02), -y - .03, z]) }, [0, -.4, 0])
    yield
  }
  poner(caja(X * .7, .06, Z * .08), m.grafito, [0, -y - .03, -Z * .44])

  // los platos: en las esquinas el V2, a los costados el V3; en los lados cortos, láseres, rastreadores y motores
  const esquinas = [[-1, -1], [1, 1], [1, -1], [-1, 1]].slice(0, platos)
  for (const [sx, sz] of esquinas) { yield; de('plato', () => {
    if (vigas) {
      piezaDe('soporte', () => barra([sx * X / 2, 0, sz * Z * .36], [sx * (X / 2 + .7), 0, sz * Z * .36], .04, m.grafito))
      plato(t, [sx * (X / 2 + .7), 0, sz * Z * .36], sx < 0 ? Math.PI : 0, .5)
    } else plato(t, [sx * (X / 2 - .16), -.02, sz * (Z / 2 + .06)], Math.atan2(sz * 1.1, sx), .33, undefined, celular)
  }, [sx * .6, 0, sz * .8]) }
  for (let i = 0; i < laseres; i++) {
    const sz = i % 2 ? 1 : -1, dx = (Math.floor(i / 2) - (Math.ceil(laseres / 2) - 1) / 2) * .62
    de('laser', () => laser(t, [dx, .02, sz * (Z / 2 + .16)], sz * Math.PI / 2, 1.05), [0, 0, sz * .9])
    yield
  }
  if (!vigas) for (const s of [-1, 1]) de('rastreador', () => rastreador(t, [s * X * .2, y + .04, -Z / 2 - .05], -.7, -s * .5), [0, .5, -.6]) // del V3 no se sabe
  for (const s of [-1, 1]) de('motor', () => motor(t, [s * .21 + X * (vigas ? .37 : .27), 0, Z / 2 + .1], Math.PI / 2), [s * .15, 0, .8])
  de('motor', () => piezaDe('tanque', () => { for (const s of [-1, 1]) poner(tubo(.06, .06, X * .24), m.aluminio, [s * X * .2, -y * .3, Z / 2 + .07], [0, 0, Math.PI / 2]) }), [0, 0, .5])
  yield

  if (celular) de('celular', () => { // la antena enorme que habla directo con los teléfonos: 2,7 por 2,3 metros
    const desde = Z / 2 + .75, z = desde + 1.15
    piezaDe('cara', () => { for (const [dy, corrida] of [[-.01, .5], [-.07, -.5]]) piezaDe('cara', () => poner(caja(2.7, .03, 2.3), m.antenaCelular, [0, y + dy, z]), [0, corrida, 0]) })
    piezaDe('marco', () => {
      for (const s of [-1, 1]) {
        poner(caja(2.7, .05, .04), m.grafito, [0, y - .04, z + s * 1.13])
        poner(caja(.04, .05, 2.3), m.grafito, [s * 1.33, y - .04, z])
      }
      poner(caja(2.66, .05, .03), m.grafito, [0, y - .04, z])
    })
    guardado(() => piezaDe('circuito', () => {
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const [x, zeta] = [(i - 1.5) * .65, z + s * .56]
        poner(caja(.62, .01, 1.05), m.circuito, [x, y - .04, zeta])
        for (let k = 0; k < 6; k++) poner(caja(.08, .008, .08), m.negro, [x + (k % 2 - .5) * .26, y - .032, zeta + (Math.floor(k / 2) - 1) * .32])
      }
    }, [0, .22, 0]))
    piezaDe('celosia', () => {
      for (const s of [-1, 1]) barra([s * .13, y + .05, Z / 2 - .5], [s * .13, y + .05, desde + 2.3], .028, m.aluminio)
      for (let i = 0; i < 7; i++) {
        const a = Z / 2 + .1 + i * .42
        barra([-.13, y + .05, a], [.13, y + .05, a], .016, m.aluminio)
        if (i < 6) barra([i % 2 ? -.13 : .13, y + .05, a], [i % 2 ? .13 : -.13, y + .05, a + .42], .01, m.aluminio)
      }
    }, [0, 1, 0])
    piezaDe('bisagra', () => { for (const s of [-1, 1]) {
      poner(tubo(.04, .04, .12, 18), m.aluminio, [s * .13, y + .05, Z / 2 + .02], [0, 0, Math.PI / 2])
      poner(caja(.1, .05, .1), m.grafito, [s * .13, y + .03, desde + .05])
    } }, [0, .75, 0])
    piezaDe('conector', () => { for (const s of [-1, 1]) cable([[s * .05, y + .06, Z / 2 - .3], [s * .07, y + .08, Z / 2 + .4], [s * .06, y + .07, desde], [s * .3, y + .03, desde + .4]], .012, s < 0 ? m.negro : m.cable) }, [0, .85, 0])
  }, [0, 0, 1.6])
  yield

  const satelite = new THREE.Group(), ejes = []
  satelite.add(yield* t.terminar())
  for (const lado of [-1, 1]) {
    // brazos: salen juntos del medio del cuerpo y se abren hasta la raíz del ala
    const b = taller('brazo', 'actuador'), ancla = medidas.ancho
    b.de('brazo', () => {
      b.poner(tubo(.09, .09, .26), m.grafito, [lado * .04, 0, 0], [0, 0, Math.PI / 2])
      b.poner(tubo(.13, .13, .03, 32), m.aluminio, [lado * .03, 0, 0], [0, 0, Math.PI / 2])
      b.piezaDe('actuador', () => {
        b.poner(tubo(.105, .105, .07, 32), m.mantaOro, [lado * .1, 0, 0], [0, 0, Math.PI / 2])
        b.poner(new THREE.TorusGeometry(.1, .012, 8, 32).rotateY(Math.PI / 2), m.claro, [lado * .15, 0, 0]) // el anillo que gira
      }, [lado * .12, 0, 0])
      for (const s of [-1, 1]) {
        b.piezaDe('barra', () => {
          b.barra([lado * .08, 0, s * .05], [lado * brazo * .5, 0, s * ancla * .2], .032, m.negro)
          b.barra([lado * brazo * .5, 0, s * ancla * .2], [lado * brazo, 0, s * ancla * .24], .032, m.negro)
        }, [lado * .3, 0, 0])
        b.piezaDe('bisagra', () => {
          b.poner(tubo(.05, .05, .1, 20), m.aluminio, [lado * brazo * .5, 0, s * ancla * .2]) // el codo
          b.poner(tubo(.02, .02, .14, 12), m.claro, [lado * brazo * .5, 0, s * ancla * .2])
          b.poner(caja(.12, .1, .12), m.aluminio, [lado * (brazo - .06), 0, s * ancla * .24])
        }, [lado * .3, .25, 0])
        b.piezaDe('conector', () => b.cable([[.1, .05, .07], [brazo * .25, .045, ancla * .11], [brazo * .5, .07, ancla * .2], [brazo * .75, .045, ancla * .222], [brazo, .05, ancla * .24]].map(([x, y, z]) => [lado * x, y, s * z]), .009), [lado * .3, .45, 0])
      }
    }, [lado * .4, 0, 0])
    yield
    const eje = yield* b.terminar(), hoja = yield* ala({ ...medidas, celda: m.celdasV2, bisagra: m.claro, raiz: m.claro })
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
let hechos = {} // cada modelo se arma una sola vez

/** modelo: lo que da cualModelo; si no se sabe, un V2. userData: radio y largo del cuerpo en la escena, y mirarAlSol(hacia dónde está el sol, en los ejes del satélite).
 * Cada malla: parte, pieza y sourceStatus (official, filing o undisclosed), que es lo que muestra la ficha. */
export function crearSatelite(modelo) {
  const pasos = satelitePorPasos(modelo)
  let paso
  do paso = pasos.next(); while (!paso.done)
  return paso.value
}
/** Lo mismo, de a pasos cortos. Si en el medio alguien lo pidió entero, vale ese. */
export function* satelitePorPasos(modelo) {
  const cual = modelo in RECETAS ? modelo : 'v2'
  if (!hechos[cual]) {
    m ??= crearMateriales()
    yield
    const { satelite, radio, centro, largo, mirarAlSol } = yield* RECETAS[cual]()
    if (hechos[cual]) return hechos[cual]
    satelite.scale.setScalar(METRO)
    satelite.userData = { radio: radio * METRO, centro: centro * METRO, largo: largo * METRO, mirarAlSol }
    satelite.traverse(({ isMesh, userData }) => { if (isMesh) userData.sourceStatus = estadoDe(userData.parte, userData.pieza, cual) })
    hechos[cual] = satelite
  }
  return hechos[cual]
}
/** Los modelos quedan enganchados a la placa que los dibujó: al desarmar el mundo hay que soltarlos. */
export function olvidarModelos() { hechos = {}; m = null }

// ---- los que pasan cerca: la figura de cada modelo en pocas cajas. [medidas, lugar, color], en los mismos ejes y metros
const CUERPO = '#8b939e', LOMO = '#c9ced6', CELDAS = '#4666b4'
const alas = (desde, ancho, largo) => [-1, 1].flatMap(s => [[[largo, .06, ancho], [s * (desde + largo / 2), 0, 0], CELDAS], [[desde, .1, .3], [s * desde / 2, 0, 0], CUERPO]])
const SILUETAS = {
  v1: [[[2.7, .2, 1.4], [0, 0, 0], CUERPO], [[2.8, 8.1, .06], [.05, 4.2, -.66], CELDAS]],
  v2: [[[2.7, .24, 4.1], [0, 0, 0], CUERPO], [[2, .1, 3.8], [0, .16, 0], LOMO], ...alas(2.3, 4.1, 12.8)],
  v3: [[[3.4, .3, 7], [0, 0, 0], CUERPO], [[2.6, .1, 6.6], [0, .2, 0], LOMO], ...alas(5.4, 3.5, 24.6)],
}
export const cualSilueta = modelo => ({ v1: 'v1', v15: 'v1', v3: 'v3' })[modelo] ?? 'v2'

/** Una malla instanciada por figura: cientos de satélites en tres dibujos. */
export function crearSiluetas(cantidad) {
  const material = Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true }), { onBeforeCompile: topar })
  return Object.fromEntries(Object.entries(SILUETAS).map(([cual, cajas]) => {
    const geometria = mergeGeometries(cajas.map(([medidas, lugar, color]) => {
      const caja = new THREE.BoxGeometry(...medidas).translate(...lugar), { count } = caja.attributes.position
      return caja.setAttribute('color', new THREE.Float32BufferAttribute(Array(count).fill(new THREE.Color(color).toArray()).flat(), 3))
    })).scale(METRO, METRO, METRO)
    const malla = new THREE.InstancedMesh(geometria, material, cantidad)
    malla.setColorAt(0, new THREE.Color()) // con color desde el principio: si no, el efecto se compilaría de nuevo
    geometria.computeBoundingSphere()
    malla.userData.radio = geometria.boundingSphere.center.length() + geometria.boundingSphere.radius // gira sobre el origen, que en el V1 no es el centro
    malla.count = 0
    malla.frustumCulled = false
    return [cual, malla]
  }))
}
