// La vida de cada satélite contada en frases simples, y el buscador.
import { CIUDADES } from './ciudades.js'

const fechaLarga = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const numero = new Intl.NumberFormat('es-AR')
const dias = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 864e5)
const fecha = dia => fechaLarga.format(new Date(dia))

const BASES = {
  'Cape Canaveral SFS, FL, USA': 'Cabo Cañaveral, Florida',
  'Vandenberg SFB, CA, USA': 'Vandenberg, California',
  'Kennedy Space Center, FL, USA': 'el Centro Espacial Kennedy, Florida',
  'SpaceX Starbase, TX, USA': 'Starbase, Texas',
}
const VUELOS = ['primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno', 'décimo']
const ESTADOS = {
  subiendo: 'Está subiendo hacia su órbita de trabajo.',
  estable: 'Mantiene su altura: está trabajando.',
  bajando: 'Está bajando. Puede estar cambiando de órbita o empezando la vuelta a la Tierra.',
  cayendo: 'Está cayendo. Va a terminar quemándose en la atmósfera.',
  sin_historia: 'Todavía no juntamos suficientes días para saber si sube o baja.',
  sin_datos: 'Hoy no hay datos de su órbita.',
}

/** CelesTrak marca con [DTC] a los que hablan directo con celulares. */
export const sinSigla = nombre => nombre.replace(/\s*\[.*\]$/, '')

function hace(cuantos) {
  if (cuantos < 1) return 'hoy'
  const [n, uno, varios] = cuantos >= 730 ? [cuantos / 365.25, 'año', 'años'] : cuantos >= 60 ? [cuantos / 30.44, 'mes', 'meses'] : [cuantos, 'día', 'días']
  return `hace ${Math.floor(n)} ${Math.floor(n) === 1 ? uno : varios}`
}

function hermanos({ en_orbita, caidos }, cayo) {
  const vivos = en_orbita - (cayo ? 0 : 1), muertos = caidos - (cayo ? 1 : 0), todos = vivos + muertos
  if (todos < 1) return null
  if (todos === 1) return `Subió con 1 hermano, que ${vivos ? 'sigue dando vueltas' : 'ya cayó'}.`
  if (vivos < 1 || muertos < 1) return `Subió con ${todos} hermanos: ${vivos < 1 ? 'todos cayeron' : 'todos siguen dando vueltas'}.`
  return `Subió con ${todos} hermanos: ${vivos} ${vivos === 1 ? 'sigue' : 'siguen'} dando vueltas y ${muertos} ya ${muertos === 1 ? 'cayó' : 'cayeron'}.`
}

/** Las frases de la ficha. `lanzamiento` puede faltar. */
export function frases(vida, lanzamiento, hoy) {
  const cayo = vida.estado === 'reentrado', salida = []
  const nacimiento = vida.nacimiento ?? lanzamiento?.fecha
  if (nacimiento) {
    const base = lanzamiento && ` desde ${BASES[lanzamiento.base] ?? lanzamiento.base}`
    salida.push(`Salió el ${fecha(nacimiento)}${base ?? ''}${cayo ? '' : `, ${hace(dias(nacimiento, hoy))}`}.`)
  }
  if (lanzamiento?.propulsor && lanzamiento.vuelo) {
    const vuelo = VUELOS[lanzamiento.vuelo - 1]
    salida.push(`Lo subió el cohete ${lanzamiento.propulsor} en su ${vuelo ? `${vuelo} vuelo` : `vuelo número ${lanzamiento.vuelo}`}.`)
  }
  if (cayo && vida.caida) {
    const vivio = dias(nacimiento, vida.caida)
    salida.push(`Vivió ${numero.format(vivio)} ${vivio === 1 ? 'día' : 'días'}. Se quemó al volver a la atmósfera el ${fecha(vida.caida)}.`)
  } else if (cayo) salida.push('Se quemó al volver a la atmósfera.')
  else if (ESTADOS[vida.estado]) salida.push(ESTADOS[vida.estado])
  if (!cayo && vida.nombre?.endsWith('[DTC]')) salida.push('Es de los que dan señal directo a los celulares.')
  const familia = lanzamiento && hermanos(lanzamiento, cayo)
  if (familia) salida.push(familia)
  return salida
}

export function avisoAtraso(generado, hoy) {
  return dias(generado, hoy) > 3 ? `Los datos son del ${fecha(generado)}: las posiciones pueden estar corridas.` : null
}

const llano = texto => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** Una ciudad ({ciudad}) o un satélite ({indice}); null si no se entiende. */
export function buscar(texto, nombres) {
  const pedido = llano(texto)
  if (!pedido) return null
  const satelite = /^(?:starlink)?[\s-]*(\d+)$/.exec(pedido)
  if (satelite) {
    const indice = nombres.indexOf(`STARLINK-${satelite[1]}`)
    return indice < 0 ? null : { indice }
  }
  const exacta = CIUDADES.find(([nombre]) => llano(nombre) === pedido)
  const parecidas = CIUDADES.filter(([nombre]) => llano(nombre).startsWith(pedido))
  const ciudad = exacta ?? (parecidas.length === 1 ? parecidas[0] : null)
  return ciudad && { ciudad }
}

/** Puntos [x, y] de la línea de altura. Siempre abarca al menos 10 km, para no exagerar cambios chicos. */
export function trazo(alturas, ancho, alto) {
  const tiempos = alturas.map(([dia]) => Date.parse(dia)), kms = alturas.map(([, km]) => km)
  const desde = tiempos[0], total = tiempos.at(-1) - desde || 1
  const centro = (Math.max(...kms) + Math.min(...kms)) / 2, rango = Math.max(Math.max(...kms) - Math.min(...kms), 10)
  return alturas.map(([, km], i) => [(tiempos[i] - desde) / total * ancho, alto / 2 - (km - centro) / rango * alto])
}

const semana = new Intl.DateTimeFormat('es-AR', { weekday: 'long' })
const diaYMes = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long' })
const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const RUMBOS = ['norte', 'noreste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste']
const rumbo = grados => RUMBOS[Math.round(grados / 45) % 8]
export const DIAS_CIELO = 3 // más allá, los datos de hoy ya no alcanzan para dar una hora

/** Cuándo se puede ver pasar. La hora es la del dispositivo. */
export function fraseCielo(pasada, lugar) {
  if (!pasada) return `En los próximos ${DIAS_CIELO} días no se va a poder ver desde ${lugar || 'tu cielo'}: pasa de día, bajo o en la sombra de la Tierra.`
  const { inicio, fin, desde, hasta } = pasada, minutos = Math.max(Math.round((fin - inicio) / 60_000), 1)
  return `Pasa por ${lugar ? `el cielo de ${lugar}` : 'tu cielo'} el ${semana.format(inicio)} ${diaYMes.format(inicio)} a las ${hora.format(inicio)}${lugar ? ', hora de tu dispositivo' : ''}, durante ${minutos === 1 ? '1 minuto' : `unos ${minutos} minutos`}. `
    + `Aparece por el ${rumbo(desde)} y se va hacia el ${rumbo(hasta)}. Es un punto tenue: buscalo lejos de las luces de la ciudad.`
}
