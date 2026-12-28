import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ESTADOS, estadoDe, explicar, nombrePieza, ORDEN } from '../site/js/partes.js'
import { crearSatelite, cualModelo, MODELOS, nombreModelo, olvidarModelos, satelitePorPasos } from '../site/js/satelite.js'

// las texturas se dibujan en un lienzo del navegador: acá alcanza con uno que no haga nada
const pincel = new Proxy({}, { get: () => () => pincel, set: () => true })
globalThis.document = { createElement: () => ({ getContext: () => pincel }) }

const mallas = modelo => {
  const todas = []
  crearSatelite(modelo).traverse(o => { if (o.isMesh) todas.push(o) })
  return todas
}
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

test('cada malla dice qué pieza es y cuánto se sabe de ella', () => {
  for (const modelo of MODELOS) for (const { userData: { parte, pieza, sourceStatus } } of mallas(modelo)) {
    assert.ok(nombrePieza(parte, pieza), `${modelo}: ${parte} ${pieza}`)
    assert.ok(sourceStatus in ESTADOS, `${modelo}: ${parte} ${pieza} ${sourceStatus}`)
  }
})

test('todo dato confirmado tiene su fuente, y lo de un modelo no se le atribuye a otro', () => {
  for (const modelo of MODELOS) for (const parte of ORDEN) {
    const { sabido, callado } = explicar(parte, modelo)
    for (const { dato, fuente, url, estado } of sabido) assert.ok(dato && fuente && url.startsWith('https://') && ['official', 'filing'].includes(estado), `${modelo}: ${dato}`)
    assert.ok(callado.length && callado.every(dato => typeof dato === 'string'), `${modelo}: ${parte}`)
  }
  const dichos = (parte, modelo) => explicar(parte, modelo).sabido.map(({ dato }) => dato).join(' ')
  assert.match(dichos('rueda', 'v2'), /aluminio/)
  assert.doesNotMatch(dichos('rueda', 'v15') + dichos('rueda', 'v3'), /aluminio/) // el dato es del satélite actual
  assert.equal(estadoDe('rueda', 'volante', 'v2'), 'official')
  assert.equal(estadoDe('rueda', 'volante', 'v15'), 'undisclosed')
  assert.equal(estadoDe('laser', 'disipador', 'v2'), 'undisclosed')
})

test('la vista separada sabe cuánto correr cada punto, y los modelos arrancan armados', () => {
  for (const modelo of MODELOS) for (const { geometry, morphTargetInfluences, userData } of mallas(modelo)) {
    const [corrida] = geometry.morphAttributes.position
    assert.equal(corrida.count, geometry.attributes.position.count)
    assert.ok(corrida.array.every(Number.isFinite))
    assert.deepEqual([...morphTargetInfluences], [0])
    if (userData.adentro) assert.ok(corrida.array.some(Boolean) || userData.pieza === 'estructura', `${modelo}: ${userData.parte} ${userData.pieza}`)
  }
  const bateria = mallas('v2').find(o => o.userData.pieza === 'bateria')
  assert.ok(bateria.userData.adentro)
})

test('solo las luces del satélite pasan el tope de brillo: lo demás no resplandece y se le ve el contorno', () => {
  for (const modelo of MODELOS) for (const { userData: { material, parte, pieza } } of mallas(modelo)) {
    const efecto = { fragmentShader: '#include <opaque_fragment>' }
    material.onBeforeCompile(efecto)
    assert.equal(efecto.fragmentShader.includes('min(outgoingLight'), !(material.emissiveIntensity > 1), `${modelo}: ${parte} ${pieza}`)
  }
})

test('los modelos no pasan el presupuesto de triángulos ni tienen puntos rotos', () => {
  for (const modelo of ['v1', 'v15', 'v2', 'celular', 'v3']) {
    let triangulos = 0
    crearSatelite(modelo).traverse(o => {
      if (!o.isMesh) return
      const { position, normal, uv } = o.geometry.attributes
      if (!o.userData.adentro) triangulos += position.count / 3 // lo de adentro se dibuja solo al separar
      for (const { array } of [position, normal, uv]) assert.ok(array.every(Number.isFinite), `${modelo}: ${o.userData.parte}`)
    })
    assert.ok(triangulos < 60_000, `${modelo}: ${triangulos}`)
  }
})

test('armado de a pasos queda igual que de una, y si alguien lo pidió en el medio vale ese', () => {
  const resumen = satelite => { const todas = []; satelite.traverse(o => { if (o.isMesh) todas.push([o.userData.parte, o.userData.pieza, o.userData.sourceStatus, o.geometry.attributes.position.count]) }); return todas }
  for (const modelo of MODELOS) {
    olvidarModelos()
    const entero = resumen(crearSatelite(modelo))
    olvidarModelos()
    const pasos = satelitePorPasos(modelo)
    let cuantos = 0, paso
    while (!(paso = pasos.next()).done) cuantos++
    assert.ok(cuantos > 10, `${modelo}: ${cuantos} pasos`)
    assert.deepEqual(resumen(paso.value), entero)
    assert.equal(crearSatelite(modelo), paso.value)

    olvidarModelos()
    const interrumpido = satelitePorPasos(modelo)
    for (let i = 0; i < 5; i++) interrumpido.next()
    const pedido = crearSatelite(modelo)
    while (!(paso = interrumpido.next()).done);
    assert.equal(paso.value, pedido)
  }
})
