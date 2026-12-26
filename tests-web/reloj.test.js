import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crearReloj } from '../site/js/reloj.js'

function armar() {
  const pedidos = []
  const reloj = crearReloj((t, pedido) => pedidos.push({ t, pedido }), () => 1000)
  reloj.reiniciar()
  const responder = () => reloj.recibir(pedidos.shift())
  return { reloj, pedidos, responder }
}

test('necesita dos cuadros para empezar', () => {
  const { reloj, pedidos, responder } = armar()
  assert.equal(reloj.avanzar(16), null)
  assert.equal(responder(), false)
  assert.equal(pedidos[0].t, 1000 + 60 * 2000)
  assert.equal(responder(), true)
  assert.equal(reloj.avanzar(1000), 0.5)
})

test('pide el siguiente una sola vez y sigue sin saltos', () => {
  const { reloj, pedidos, responder } = armar()
  responder(); responder()
  reloj.avanzar(1999)
  assert.equal(pedidos.length, 0)
  assert.equal(reloj.avanzar(50), 1)
  reloj.avanzar(50)
  assert.equal(pedidos.length, 1)
  assert.equal(reloj.t, 1000 + 60 * 2000)
  responder()
  assert.equal(reloj.avanzar(0), 0)
})

test('al cambiar la velocidad descarta los cuadros viejos', () => {
  const { reloj, pedidos, responder } = armar()
  responder()
  const viejo = pedidos.shift()
  reloj.velocidad = 10
  assert.equal(reloj.recibir(viejo), false)
  responder()
  assert.equal(pedidos[0].t - reloj.t, 10 * 2000)
})

test('en pausa no avanza', () => {
  const { reloj, responder } = armar()
  reloj.velocidad = 0
  responder(); responder(); responder()
  reloj.avanzar(5000)
  assert.equal(reloj.t, 1000)
})
