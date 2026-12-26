import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nombreModelo } from '../site/js/satelite.js'

test('los primeros, más livianos y sin láser, no se llaman V1.5', () => {
  assert.equal(nombreModelo('v1', 260), 'V1')
  assert.equal(nombreModelo('v1', 305), 'V1.5')
  assert.equal(nombreModelo('v1', null), 'V1.5')
  assert.equal(nombreModelo('v2', 575), 'V2 Mini')
  assert.equal(nombreModelo(null, null), '') // GCAT todavía no lo tiene
})
