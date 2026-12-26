// Los números de un satélite. r, a y h en km; v en km/s; ángulos en grados.
import { RADIO_KM } from './orbitas.js'

const MU = 398600.4418 // fuerza con que tira la Tierra, en km³/s²
const GRADOS = 180 / Math.PI

/** Lo que no cambia de un minuto a otro: la forma de la órbita. */
export function orbita(fila, campos) {
  const dato = campo => fila[campos.indexOf(campo)]
  const vueltasPorDia = dato('MEAN_MOTION')
  const periodoMin = 1440 / vueltasPorDia
  return {
    vueltasPorDia, periodoMin, inclinacion: dato('INCLINATION'), excentricidad: dato('ECCENTRICITY'),
    a: Math.cbrt(MU * (periodoMin * 60 / (2 * Math.PI)) ** 2), // tercera ley de Kepler
  }
}

function geografica(x, y, z) {
  return { lat: Math.asin(y / Math.hypot(x, y, z)) * GRADOS, lon: Math.atan2(-z, x) * GRADOS }
}

/** Lo que cambia todo el tiempo, a partir de dónde está en la escena. */
export function enVivo({ a }, [x, y, z]) {
  const r = Math.hypot(x, y, z) * RADIO_KM
  return { r, h: r - RADIO_KM, v: Math.sqrt(MU * (2 / r - 1 / a)), ...geografica(x, y, z) }
}

const dosDecimales = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const coordenadas = (lat, lon) =>
  `${dosDecimales.format(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'}, ${dosDecimales.format(Math.abs(lon))}° ${lon < 0 ? 'O' : 'E'}`

/** El recorrido sobre un mapa plano: listas de [longitud, latitud], cortadas al cruzar los 180°. */
export function tramos(puntos) {
  const partes = [[]]
  for (let i = 0; i < puntos.length; i += 3) {
    const { lat, lon } = geografica(puntos[i], puntos[i + 1], puntos[i + 2])
    const ultimo = partes.at(-1).at(-1)
    if (ultimo && Math.abs(lon - ultimo[0]) > 180) partes.push([])
    partes.at(-1).push([lon, lat])
  }
  return partes
}
