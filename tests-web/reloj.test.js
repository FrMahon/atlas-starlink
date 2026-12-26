import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crearReloj } from '../site/js/reloj.js'

function armar() {
  const pedidos = [], pares = [], compu = { hora: 1000 }
  const reloj = crearReloj({
    pedirCuadro: (t, pedido) => pedidos.push({ t, pedido }),
    alCambiar: (a, b) => pares.push([a.t, b.t]),
    ahora: () => compu.hora,
  })
  reloj.reiniciar()
  return { reloj, pedidos, pares, compu, responder: () => reloj.recibir(pedidos.shift()) }
}
const PASO = 60 * 2000

test('empieza con dos cuadros y ya pide el tercero, para no frenarse después', () => {
  const { reloj, pedidos, pares, responder } = armar()
  assert.equal(reloj.avanzar(16), null)
  responder(); responder()
  assert.deepEqual(pares, [[1000, 1000 + PASO]])
  assert.deepEqual(pedidos.map(p => p.t), [1000 + 2 * PASO])
  assert.equal(reloj.avanzar(1000), 0.5)
})

test('pasa de un par al siguiente sin frenar ni saltar', () => {
  const { reloj, pares, responder } = armar()
  responder(); responder(); responder()
  reloj.avanzar(1990)
  assert.equal(reloj.avanzar(30), 0.01)
  assert.equal(reloj.t, 1000 + 2020 * 60)
  assert.deepEqual(pares.at(-1), [1000 + PASO, 1000 + 2 * PASO])
})

test('si el cálculo se atrasa, espera en el último cuadro y pide una sola vez', () => {
  const { reloj, pedidos, responder } = armar()
  responder(); responder()
  assert.equal(reloj.avanzar(2100), 1)
  assert.equal(reloj.avanzar(500), 1)
  assert.equal(pedidos.length, 1)
  responder()
  assert.equal(reloj.avanzar(0), 0)
})

test('al cambiar la velocidad descarta lo viejo y sigue desde el mismo momento', () => {
  const { reloj, pedidos, pares, responder } = armar()
  responder(); responder()
  reloj.avanzar(1000)
  const viejo = pedidos.shift()
  reloj.velocidad = 10
  assert.equal(reloj.avanzar(16), null)
  reloj.recibir(viejo)
  assert.equal(pares.length, 1)
  responder(); responder()
  assert.deepEqual(pares.at(-1), [1000 + 60000, 1000 + 60000 + 20000])
})

test('volver a ahora usa la hora real y velocidad real', () => {
  const { reloj, responder } = armar()
  responder(); responder(); reloj.avanzar(1000)
  reloj.volverAAhora()
  assert.equal(reloj.t, 1000)
  assert.equal(reloj.velocidad, 1)
})

test('en vivo sigue la hora de la compu aunque la pantalla se dibuje a los saltos', () => {
  const { reloj, pedidos, compu, responder } = armar()
  reloj.volverAAhora()
  for (let i = 0; i < 6 && pedidos.length; i++) responder()
  compu.hora += 1000
  assert.equal(reloj.avanzar(250), 0.5) // pasó un segundo, aunque el cuadro diga 250 ms
  assert.equal(reloj.t, 2000)
})

test('en vivo, después de una pestaña dormida, vuelve al presente', () => {
  const { reloj, pedidos, pares, compu, responder } = armar()
  reloj.volverAAhora()
  for (let i = 0; i < 6 && pedidos.length; i++) responder()
  compu.hora += 3_600_000
  reloj.avanzar(250)
  for (let i = 0; i < 6 && pedidos.length; i++) responder()
  assert.equal(pares.at(-1)[0], compu.hora)
  assert.equal(reloj.avanzar(16), 0)
  assert.equal(reloj.t, compu.hora)
})
