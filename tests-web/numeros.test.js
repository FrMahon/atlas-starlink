import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { propagate } from 'satellite.js'
import { coordenadas, curiosidades, enVivo, orbita, tramos } from '../site/js/numeros.js'
import { aSatrec, calcular } from '../site/js/orbitas.js'

const muestra = JSON.parse(readFileSync(new URL('../tests/muestras/starlink.json', import.meta.url)))
const campos = [...Object.keys(muestra[0]), 'norad']
const filas = muestra.map(s => [...Object.values(s), s.NORAD_CAT_ID])
const FECHA = new Date('2026-12-26T18:00:00Z')

test('la órbita cumple la tercera ley de Kepler', () => {
  const o = orbita(filas[2], campos)
  assert.ok(Math.abs(o.periodoMin - 1440 / 15.31701181) < 1e-9)
  assert.ok(Math.abs(o.a ** 3 * 4 * Math.PI ** 2 / (o.periodoMin * 60) ** 2 - 398600.4418) < 1e-3)
  assert.equal(o.inclinacion, muestra[2].INCLINATION)
})

test('la velocidad de la fórmula coincide con la que da el modelo de órbitas', () => {
  filas.forEach((fila, i) => {
    const pos = new Float32Array(3), satrec = aSatrec(fila, campos)
    calcular([satrec], FECHA, pos, new Float32Array(1))
    const { x, y, z } = propagate(satrec, FECHA).velocity
    const { v } = enVivo(orbita(fila, campos), pos)
    assert.ok(Math.abs(v / Math.hypot(x, y, z) - 1) < .003, `${i}: ${v} contra ${Math.hypot(x, y, z)}`)
  })
})

test('de la posición salen altura, latitud y longitud', () => {
  const o = orbita(filas[2], campos)
  const e = enVivo(o, [0, 0, -1.1]) // sobre el ecuador, 90° este
  assert.ok(Math.abs(e.h - 637.8137) < 1e-6)
  assert.ok(Math.abs(e.r - 7015.9507) < 1e-6)
  assert.ok(Math.abs(e.lat) < 1e-9 && Math.abs(e.lon - 90) < 1e-9)
})

test('las coordenadas se leen como en un mapa', () => {
  assert.equal(coordenadas(-38.7196, -62.2724), '38,72° S, 62,27° O')
  assert.equal(coordenadas(5, 100.5), '5,00° N, 100,50° E')
})

test('el recorrido se corta donde el mapa da la vuelta', () => {
  // cuatro puntos sobre el ecuador que cruzan los 180°
  const punto = lon => [Math.cos(lon * Math.PI / 180), 0, -Math.sin(lon * Math.PI / 180)]
  const partes = tramos(new Float32Array([170, 178, -178, -170].flatMap(punto)))
  assert.deepEqual(partes.map(t => t.map(([lon]) => Math.round(lon))), [[170, 178], [-178, -170]])
})

test('los datos curiosos salen de la órbita de cada uno', () => {
  // 15 vueltas por día: 96 minutos a 7,6 km/s
  const o = { vueltasPorDia: 15, periodoMin: 96, a: 6945.03, inclinacion: 53 }
  const texto = curiosidades(o, 300, 1000).join('\n')
  assert.match(texto, /30 veces más rápido que un avión/)
  assert.match(texto, /De Buenos Aires a Madrid tardaría 24 minutos/)
  assert.match(texto, /15 amaneceres por día/)
  assert.match(texto, /15\.000 vueltas/)
  assert.match(texto, /851 veces a la Luna y volver/) // 15.000 × 43.637 km ÷ 768.800
  assert.match(texto, /2,1 toneladas de TNT/)
})

test('no cuenta lo que no sabe', () => {
  const o = { vueltasPorDia: 15, periodoMin: 96, a: 6945.03, inclinacion: 97 }
  const texto = curiosidades(o, null).join('\n')
  assert.doesNotMatch(texto, /TNT|vueltas|NaN|null|undefined/)
  assert.doesNotMatch(texto, /amaneceres/) // los que pasan por los polos pueden ir siempre al sol
})
