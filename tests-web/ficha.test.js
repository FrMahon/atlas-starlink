import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CIUDADES } from '../site/js/ciudades.js'
import { avisoAtraso, buscar, fraseCielo, frases, sinSigla, trazo } from '../site/js/ficha.js'

const HOY = '2026-12-26'
const lanzamiento = { fecha: '2019-05-24', base: 'Cape Canaveral SFS, FL, USA', propulsor: 'B1049', vuelo: 3, vuelos_totales: 11, en_orbita: 10, caidos: 50 }
const vida = { nombre: 'STARLINK-31', nacimiento: '2019-05-24', caida: null, estado: 'estable', alturas: [['2026-12-26', 346.9]] }

test('un caído cuenta cuánto vivió y cuándo se quemó, sin altura', () => {
  const texto = frases({ ...vida, estado: 'reentrado', caida: '2020-10-01' }, lanzamiento, HOY).join(' ')
  assert.match(texto, /Vivió 496 días/)
  assert.match(texto, /1 de octubre de 2020/)
  assert.doesNotMatch(texto, /altura/)
  assert.match(texto, /10 siguen dando vueltas y 49 ya cayeron/) // él mismo no se cuenta
})

test('sin historia todavía, lo dice', () => {
  assert.ok(frases({ ...vida, estado: 'sin_historia' }, lanzamiento, HOY).includes('Todavía no juntamos suficientes días para saber si sube o baja.'))
})

test('solo promete que se quema el que está cayendo, no el que baja a otra órbita', () => {
  assert.match(frases({ ...vida, estado: 'cayendo' }, lanzamiento, HOY).join(' '), /quemándose en la atmósfera/)
  const bajando = frases({ ...vida, estado: 'bajando' }, lanzamiento, HOY).join(' ')
  assert.match(bajando, /Está bajando/)
  assert.doesNotMatch(bajando, /quem/)
})

test('cuenta de dónde salió, en qué cohete y cuántos hermanos tiene', () => {
  const texto = frases(vida, lanzamiento, HOY).join(' ')
  assert.match(texto, /24 de mayo de 2019 desde Cabo Cañaveral, Florida/)
  assert.match(texto, /B1049/)
  assert.match(texto, /tercer vuelo/)
  assert.match(texto, /9 siguen dando vueltas y 50 ya cayeron/)
})

test('con un solo hermano habla en singular, y sin hermanos no inventa', () => {
  assert.match(frases(vida, { ...lanzamiento, en_orbita: 2, caidos: 1 }, HOY).join(' '), /1 sigue dando vueltas y 1 ya cayó/)
  assert.match(frases(vida, { ...lanzamiento, en_orbita: 2, caidos: 0 }, HOY).join(' '), /1 hermano, que sigue dando vueltas/)
  assert.doesNotMatch(frases(vida, { ...lanzamiento, en_orbita: 1, caidos: 0 }, HOY).join(' '), /hermano/)
})

test('cuenta cuando da señal a los celulares, sin mostrar la sigla', () => {
  const texto = frases({ ...vida, nombre: 'STARLINK-11388 [DTC]' }, lanzamiento, HOY).join(' ')
  assert.match(texto, /directo a los celulares/)
  assert.equal(sinSigla('STARLINK-11388 [DTC]'), 'STARLINK-11388')
  assert.equal(sinSigla('STARLINK-31'), 'STARLINK-31')
})

test('sin los datos del lanzamiento muestra lo que hay', () => {
  const texto = frases(vida, undefined, HOY).join(' ')
  assert.match(texto, /24 de mayo de 2019/)
  assert.doesNotMatch(texto, /undefined|null|NaN/)
})

test('no dice un mes con 60 días ni un año con 730', () => {
  const salio = nacimiento => frases({ ...vida, nacimiento }, undefined, HOY)[0]
  assert.match(salio('2026-10-27'), /hace 60 días/)
  assert.match(salio('2026-10-26'), /hace 2 meses/)
  assert.match(salio('2024-12-26'), /hace 23 meses/)
  assert.match(salio('2024-12-25'), /hace 2 años/)
})

test('avisa cuando los datos quedaron viejos', () => {
  assert.equal(avisoAtraso('2026-12-26', '2026-12-26'), null)
  assert.equal(avisoAtraso('2026-12-23', '2026-12-26'), null)
  assert.match(avisoAtraso('2026-12-22', '2026-12-26'), /22 de diciembre de 2026/)
})

test('el buscador entiende ciudades sin tildes y satélites con o sin el nombre completo', () => {
  const nombres = ['STARLINK-1008', 'STARLINK-31', 'STARLINK-310']
  assert.equal(buscar('cordoba', nombres).ciudad[0], 'Córdoba')
  assert.equal(buscar(' Bahía Blanca ', nombres).ciudad[0], 'Bahía Blanca')
  assert.equal(buscar('31', nombres).indice, 1)
  assert.equal(buscar('starlink 1008', nombres).indice, 0)
  assert.equal(buscar('tok', nombres).ciudad[0], 'Tokio') // alcanza con el comienzo si no hay dudas
  assert.equal(buscar('xyz', nombres), null)
  assert.equal(buscar('', nombres), null)
})

test('las ciudades tienen coordenadas posibles y no se repiten', () => {
  assert.ok(CIUDADES.length >= 60)
  assert.equal(new Set(CIUDADES.map(c => c[0])).size, CIUDADES.length)
  for (const [nombre, lat, lon] of CIUDADES) assert.ok(Math.abs(lat) < 70 && Math.abs(lon) <= 180, nombre)
})

test('la línea de altura va de punta a punta y no exagera cambios chicos', () => {
  const p = trazo([['2026-12-01', 550], ['2026-12-02', 551], ['2026-12-11', 550]], 200, 40)
  assert.deepEqual(p.map(q => q[0]), [0, 20, 200]) // el eje es el tiempo, no el orden
  assert.ok(Math.abs(p[1][1] - p[0][1]) <= 4 + 1e-9) // 1 km sobre un mínimo de 10
  const [alto, bajo] = trazo([['2026-12-01', 550], ['2026-12-11', 300]], 200, 40)
  assert.deepEqual([alto, bajo], [[0, 0], [200, 40]])
})

test('cuenta cuándo pasa por el cielo y para dónde mirar', () => {
  const inicio = new Date(2026, 11, 28, 21, 14).getTime()
  const frase = fraseCielo({ inicio, fin: inicio + 200_000, desde: 315, hasta: 92 }, 'Bahía Blanca')
  assert.match(frase, /^Pasa por el cielo de Bahía Blanca el lunes 28 de diciembre a las 21:14, hora de tu dispositivo, durante unos 3 minutos\./)
  assert.match(frase, /Aparece por el noroeste y se va hacia el este\./)
  assert.match(fraseCielo({ inicio, fin: inicio + 60_000, desde: 359, hasta: 181 }, ''), /por tu cielo .* a las 21:14, durante 1 minuto\. Aparece por el norte y se va hacia el sur/)
  assert.match(fraseCielo(null, 'Lima'), /En los próximos 3 días no se va a poder ver desde Lima/)
})
