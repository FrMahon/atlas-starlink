import assert from 'node:assert/strict'
import { test } from 'node:test'
import { armar, leer, limpiarNombre } from '../site/js/enlace.js'

test('lo que se arma se puede leer, con tildes y emojis', () => {
  for (const nombre of ['Pepe', 'Ñandú José 🛰️', 'a&b=c#d+e %41', '']) {
    const adopcion = { norad: 100123, lanzamiento: '2024-001', nombre }
    assert.deepEqual(leer(armar(adopcion)), adopcion)
  }
})

test('un link roto o tocado a mano no se lee', () => {
  for (const mal of ['', '?', '?norad=-5&lanzamiento=2024-001', '?norad=1.5&lanzamiento=2024-001', '?norad=1e5&lanzamiento=2024-001',
    '?norad=0&lanzamiento=2024-001', '?norad=44714&lanzamiento=../../x', '?norad=44714&lanzamiento=2024-1', '?norad=44714']) {
    assert.equal(leer(mal), null, mal)
  }
})

test('el nombre es texto corto y de una sola línea', () => {
  assert.equal(limpiarNombre('<img src=x>'), '<img src=x>')
  assert.equal(limpiarNombre('x'.repeat(200)).length, 30)
  assert.equal(limpiarNombre('  Juana\n\tla   loca\u202e '), 'Juana la loca')
  assert.equal(limpiarNombre('\u200b\u2060 \u061c'), '') // invisible no es un nombre
  assert.equal(limpiarNombre('👨‍👩‍👧 Pepe'), '👨‍👩‍👧 Pepe') // los emojis compuestos siguen enteros
  assert.equal([...limpiarNombre('🛰'.repeat(40))].length, 30) // sin partir un emoji al medio
  assert.equal(leer('?norad=1&lanzamiento=2024-001&nombre=' + 'x'.repeat(90)).nombre.length, 30)
})
