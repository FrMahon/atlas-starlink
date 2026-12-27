import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crearCalidad } from '../site/js/calidad.js'

/** Simula una placa: cuánto tarda cada cuadro según la escala, sin bajar de los 16,7 ms de la pantalla. */
function correr(calidad, segundos, tarda) {
  const vistas = []
  for (let t = 0; t < segundos * 1000;) {
    const ms = Math.max(tarda(calidad.escala), 16.7)
    t += ms
    calidad.medir(ms)
    if (vistas.at(-1) !== calidad.escala) vistas.push(calidad.escala)
  }
  return vistas
}

test('si la placa llega, no toca nada', () => {
  assert.deepEqual(correr(crearCalidad(.4), 60, () => 16), [1])
})

test('si no llega, baja hasta que llega, y nunca de la mínima', () => {
  const calidad = crearCalidad(.4)
  correr(calidad, 9, escala => 40 * escala ** 2)
  assert.ok(calidad.escala < .75 && 40 * calidad.escala ** 2 < 20, String(calidad.escala))
  const floja = crearCalidad(.4)
  correr(floja, 9, escala => 400 * escala ** 2)
  assert.equal(floja.escala, .4)
})

test('no insiste con una resolución que ya anduvo mal', () => {
  const calidad = crearCalidad(.4)
  let lentos = 0
  correr(calidad, 120, escala => { const ms = 40 * escala ** 2; if (ms > 20) lentos += ms; return ms })
  assert.ok(lentos < 12_000, `${lentos} ms a los tirones de 120.000`)
})

test('si bajar no ayuda, el freno es otro: vuelve a la nitidez de antes y prueba cada vez menos', () => {
  const calidad = crearCalidad(.4), vistas = correr(calidad, 100, () => 33)
  assert.equal(calidad.escala, 1)
  assert.ok(vistas.length <= 9, String(vistas))
})

test('cuando afloja el trabajo, vuelve a la resolución completa', () => {
  const calidad = crearCalidad(.4)
  correr(calidad, 9, escala => 40 * escala ** 2)
  assert.ok(calidad.escala < 1)
  correr(calidad, 90, () => 8)
  assert.equal(calidad.escala, 1)
})

test('cuatro trabas por segundo son fotos que llegan, no falta de placa', () => {
  const calidad = crearCalidad(.4)
  for (let i = 0; i < 1200; i++) calidad.medir(i % 12 ? 16.7 : 90)
  assert.equal(calidad.escala, 1)
})

test('una traba suelta, o volver de otra pestaña, no le baja la calidad', () => {
  const calidad = crearCalidad(.4)
  for (let i = 0; i < 3000; i++) calidad.medir(i % 300 ? 16.7 : 5000)
  assert.equal(calidad.escala, 1)
})
