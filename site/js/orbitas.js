// Cálculo puro, sin pantalla. La escena queda fija a la Tierra: radio 1, y hacia el polo norte.
import {
  degreesToRadians, ecfToLookAngles, eciToEcf, gstime, jday, json2satrec, propagate, shadowFraction, sunPos,
} from 'satellite.js'

export const RADIO_KM = 6378.137
const ELEVACION_MINIMA = 25

const aEscena = ({ x, y, z }) => [x, z, -y]

export function lugar(lat, lon) {
  const a = degreesToRadians(lat), o = degreesToRadians(lon)
  return aEscena({ x: Math.cos(a) * Math.cos(o), y: Math.cos(a) * Math.sin(o), z: Math.sin(a) })
}

/** null si no trae fecha: con una sola fila así, la librería frenaría a toda la flota. */
export function aSatrec(fila, campos) {
  const datos = Object.fromEntries(campos.map((campo, i) => [campo, fila[i]]))
  if (!datos.EPOCH) return null
  // el cálculo de la posición no usa estas dos, pero la librería las pide
  return json2satrec({ ...datos, NORAD_CAT_ID: datos.norad, MEAN_MOTION_DOT: 0, MEAN_MOTION_DDOT: 0 })
}

function posicion(satrec, fecha) {
  const p = satrec && propagate(satrec, fecha)?.position
  return p && Number.isFinite(p.x + p.y + p.z) ? p : null
}

export function direccionSol(fecha) {
  const p = aEscena(eciToEcf(sunPos(jday(fecha)).rsun, gstime(fecha)))
  const largo = Math.hypot(...p)
  return p.map(v => v / largo)
}

/** Llena posiciones (3 por satélite) y luz (1 = al sol, 0 = en la sombra). Lo incalculable va al centro de la Tierra. */
export function calcular(satrecs, fecha, posiciones, luz) {
  const giro = gstime(fecha)
  const sol = sunPos(jday(fecha)).rsun
  satrecs.forEach((satrec, i) => {
    const p = posicion(satrec, fecha)
    posiciones.set(p ? aEscena(eciToEcf(p, giro)).map(v => v / RADIO_KM) : [0, 0, 0], i * 3)
    luz[i] = p ? 1 - shadowFraction(sol, p) : 0
  })
}

/** El más cercano entre los que se ven altos en el cielo; si no hay ninguno alto, el más cercano de todos. */
export function masCercano(satrecs, fecha, lat, lon) {
  const giro = gstime(fecha)
  const desde = { latitude: degreesToRadians(lat), longitude: degreesToRadians(lon), height: 0 }
  let mejor = null
  satrecs.forEach((satrec, indice) => {
    const p = posicion(satrec, fecha)
    if (!p) return
    const { elevation, rangeSat: distanciaKm } = ecfToLookAngles(desde, eciToEcf(p, giro))
    const elevacion = elevation * 180 / Math.PI
    const alto = elevacion >= ELEVACION_MINIMA
    if (!mejor || (alto && !mejor.alto) || (alto === mejor.alto && distanciaKm < mejor.distanciaKm)) {
      mejor = { indice, distanciaKm, elevacion, alto }
    }
  })
  return mejor && { indice: mejor.indice, distanciaKm: mejor.distanciaKm, elevacion: mejor.elevacion }
}

const MINUTOS_ANTES = 12, MINUTOS_DESPUES = 96

/** Por dónde pasó y va a pasar, visto desde el suelo. `desde` son los minutos respecto de la fecha. */
export function camino(satrec, fecha) {
  const desde = []
  for (let minuto = -MINUTOS_ANTES; minuto <= MINUTOS_DESPUES; minuto += .5) desde.push(minuto)
  const puntos = new Float32Array(desde.length * 3), luz = new Float32Array(1)
  desde.forEach((minuto, i) =>
    calcular([satrec], new Date(fecha.getTime() + minuto * 60000), puntos.subarray(i * 3, i * 3 + 3), luz))
  return { puntos, desde }
}

/** En la escena van muy agrandados: achica los radios de los que se tocarían entre sí o con el que se sigue, sin correr a nadie de su lugar. */
export function evitarChoques(cuantos, centros, radios, seguido, radioSeguido) {
  for (let i = 0; i < cuantos; i++) {
    const x = centros[i * 3], y = centros[i * 3 + 1], z = centros[i * 3 + 2]
    if (seguido) radios[i] = Math.min(radios[i], Math.max(Math.hypot(x - seguido[0], y - seguido[1], z - seguido[2]) - radioSeguido, 0))
    for (let j = 0; j < i; j++) {
      const dx = x - centros[j * 3], juntos = radios[i] + radios[j]
      if (dx > juntos || dx < -juntos) continue // casi todos: son decenas de miles de pares por cuadro
      const dy = y - centros[j * 3 + 1], dz = z - centros[j * 3 + 2]
      const lejos = dx * dx + dy * dy + dz * dz
      if (lejos >= juntos * juntos) continue
      const k = Math.sqrt(lejos) / juntos
      radios[i] *= k
      radios[j] *= k
    }
  }
}

const NOCHE = Math.sin(-6 * Math.PI / 180) // recién con el sol 6° bajo el horizonte se ven puntos en el cielo
const PASO_MS = 20_000

/** La próxima vez que pasa alto y al sol mientras en ese lugar es de noche. Rumbos en grados desde el norte; null si no hay. */
export function proximaPasada(satrec, fecha, lat, lon, dias) {
  const lugarGeo = { latitude: degreesToRadians(lat), longitude: degreesToRadians(lon), height: 0 }, arriba = lugar(lat, lon)
  let pasada = null
  for (let t = fecha.getTime(); t < fecha.getTime() + dias * 864e5; t += PASO_MS) {
    const cuando = new Date(t), p = posicion(satrec, cuando)
    const mira = p && ecfToLookAngles(lugarGeo, eciToEcf(p, gstime(cuando)))
    const seVe = mira && mira.elevation * 180 / Math.PI >= ELEVACION_MINIMA
      && direccionSol(cuando).reduce((suma, v, i) => suma + v * arriba[i], 0) < NOCHE
      && shadowFraction(sunPos(jday(cuando)).rsun, p) < .5
    if (seVe) {
      const rumbo = mira.azimuth * 180 / Math.PI
      pasada ??= { inicio: t, desde: rumbo }
      Object.assign(pasada, { fin: t, hasta: rumbo })
    } else if (pasada?.fin > pasada?.inicio) return pasada
    else pasada = null // un solo instante no alcanza para verlo
  }
  return pasada?.fin > pasada?.inicio ? pasada : null
}
