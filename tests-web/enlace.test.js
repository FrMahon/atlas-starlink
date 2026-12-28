import assert from 'node:assert/strict'
import { test } from 'node:test'
import { armar, leer, limpiarTexto } from '../site/js/enlace.js'

test('lo que se arma se puede leer', () => {
  const satelite = { norad: 100123, lanzamiento: '2024-001' }
  assert.deepEqual(leer(armar(satelite)), satelite)
})

test('un link roto o tocado a mano no se lee', () => {
  for (const mal of ['', '?', '?norad=-5&lanzamiento=2024-001', '?norad=1.5&lanzamiento=2024-001', '?norad=1e5&lanzamiento=2024-001',
    '?norad=0&lanzamiento=2024-001', '?norad=44714&lanzamiento=../../x', '?norad=44714&lanzamiento=2024-1', '?norad=44714']) {
    assert.equal(leer(mal), null, mal)
  }
})

test('lo que se escribió se muestra como texto corto y de una sola línea', () => {
  assert.equal(limpiarTexto('<img src=x>'), '<img src=x>')
  assert.equal(limpiarTexto('x'.repeat(200)).length, 30)
  assert.equal(limpiarTexto('  Juana\n\tla   loca\u202e '), 'Juana la loca')
  assert.equal(limpiarTexto('\u200b\u2060 \u061c'), '') // lo invisible no cuenta
  assert.equal(limpiarTexto('👨‍👩‍👧 Pepe'), '👨‍👩‍👧 Pepe') // los emojis compuestos siguen enteros
  assert.equal([...limpiarTexto('🛰'.repeat(40))].length, 30) // sin partir un emoji al medio
})
