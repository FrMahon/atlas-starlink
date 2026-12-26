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
    vueltasPorDia, periodoMin, inclinacion: dato('INCLINATION'),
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

const AVION_KMH = 900, BALA_KMH = 3200, A_MADRID_KM = 10_050, LUNA_KM = 384_400, TNT_J = 4.184e9
const entero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const unDecimal = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Los números puestos en cosas conocidas. Sin masa o sin fecha de salida, cuenta el resto. */
export function curiosidades({ vueltasPorDia, periodoMin, inclinacion, a }, masa, dias = 0) {
  const vuelta = 2 * Math.PI * a, kmh = vuelta / periodoMin * 60
  const salida = [
    `Va ${entero.format(kmh / AVION_KMH)} veces más rápido que un avión y ${entero.format(kmh / BALA_KMH)} veces más que una bala.`,
    `De Buenos Aires a Madrid tardaría ${entero.format(A_MADRID_KM / (2 * Math.PI * RADIO_KM) * periodoMin)} minutos.`,
  ]
  if (inclinacion < 90) salida.push(`Ve unos ${entero.format(vueltasPorDia)} amaneceres por día.`)
  const vueltas = dias * vueltasPorDia
  if (vueltas * vuelta > 4 * LUNA_KM) {
    salida.push(`Desde que salió dio unas ${entero.format(Math.round(vueltas / 100) * 100)} vueltas: como ir ${entero.format(vueltas * vuelta / LUNA_KM / 2)} veces a la Luna y volver.`)
  }
  if (masa) salida.push(`Lleva la energía de ${unDecimal.format(masa * (kmh / 3.6) ** 2 / 2 / TNT_J)} toneladas de TNT, solo por lo rápido que va.`)
  return salida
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
