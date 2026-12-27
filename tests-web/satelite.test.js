import assert from 'node:assert/strict'
import { test } from 'node:test'
import { explicar } from '../site/js/partes.js'
import { crearSatelite, cualModelo, nombreModelo } from '../site/js/satelite.js'

// las texturas se dibujan en un lienzo del navegador: acá alcanza con uno que no haga nada
const pincel = new Proxy({}, { get: () => () => pincel, set: () => true })
globalThis.document = { createElement: () => ({ getContext: () => pincel }) }

const partes = modelo => {
  const todas = new Set()
  crearSatelite(modelo).traverse(o => { if (o.isMesh) todas.add(o.userData.parte) })
  return todas
}

test('los primeros, más livianos y sin láser, no se llaman V1.5', () => {
  const nombre = (tipo, masa, satelite = 'STARLINK-1') => nombreModelo(cualModelo(tipo, masa, satelite))
  assert.equal(nombre('v1', 260), 'V1')
  assert.equal(nombre('v1', 305), 'V1.5')
  assert.equal(nombre('v1', null), 'V1.5')
  assert.equal(nombre('v2', 575), 'V2 Mini')
  assert.equal(nombre('v2', 960, 'STARLINK-11072 [DTC]'), 'V2 Mini para celulares')
  assert.equal(nombre('v3', 2000), 'V3')
  assert.equal(nombre(null, null), '') // GCAT todavía no lo tiene
})

test('cada pieza de cada modelo tiene su explicación', () => {
  for (const modelo of ['v1', 'v15', 'v2', 'celular', 'v3']) {
    for (const parte of partes(modelo)) {
      const { nombre, texto } = explicar(parte, modelo)
      assert.ok(nombre && texto && !texto.includes('undefined'), `${modelo}: ${parte}`)
    }
  }
})

test('cada modelo tiene solo las partes que se sabe que lleva', () => {
  assert.ok(!partes('v1').has('laser') && partes('v15').has('laser'))
  assert.ok(partes('celular').has('celular') && !partes('v2').has('celular'))
  assert.match(explicar('motor', 'v15').texto, /kriptón/)
  assert.match(explicar('motor', 'v2').texto, /argón/)
  assert.doesNotMatch(explicar('motor', 'v3').texto, /kriptón|argón/) // SpaceX no lo dijo
})

test('los modelos no pasan el presupuesto de triángulos ni tienen puntos rotos', () => {
  for (const modelo of ['v1', 'v15', 'v2', 'celular', 'v3']) {
    let triangulos = 0
    crearSatelite(modelo).traverse(o => {
      if (!o.isMesh) return
      const { position, normal, uv } = o.geometry.attributes
      triangulos += position.count / 3
      for (const { array } of [position, normal, uv]) assert.ok(array.every(Number.isFinite), `${modelo}: ${o.userData.parte}`)
    })
    assert.ok(triangulos < 60_000, `${modelo}: ${triangulos}`)
  }
})
