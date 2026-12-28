import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { aSatrec, calcular, camino, direccionSol, evitarChoques, lugar, masCercano, proximaPasada } from '../site/js/orbitas.js'

const muestra = JSON.parse(readFileSync(new URL('../tests/muestras/starlink.json', import.meta.url)))
const campos = ['norad', 'EPOCH', 'MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR']
const fila = (s, cambios = {}) => campos.map(c => cambios[c] ?? s[c === 'norad' ? 'NORAD_CAT_ID' : c])
const satrecs = muestra.map(s => aSatrec(fila(s), campos))
const FECHA = new Date('2026-12-26T18:00:00Z')

const cerca = (real, esperado, margen) =>
  real.forEach((v, i) => assert.ok(Math.abs(v - esperado[i]) < margen, `${real} no es ${esperado}`))
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function cuadro(recs, fecha = FECHA) {
  const pos = new Float32Array(recs.length * 3)
  const luz = new Float32Array(recs.length)
  calcular(recs, fecha, pos, luz)
  return { pos, luz, de: i => [...pos.subarray(i * 3, i * 3 + 3)] }
}

test('los ejes de la escena: Greenwich adelante, polo norte arriba, 90° este hacia -z', () => {
  cerca(lugar(0, 0), [1, 0, 0], 1e-9)
  cerca(lugar(90, 0), [0, 1, 0], 1e-9)
  cerca(lugar(0, 90), [0, 0, -1], 1e-9)
})

test('en el equinoccio el sol está sobre el ecuador, y al mediodía UTC sobre Greenwich', () => {
  const sol = direccionSol(new Date('2026-03-20T12:00:00Z'))
  assert.ok(Math.abs(sol[1]) < 0.02)
  assert.ok(sol[0] > 0.99)
  assert.ok(Math.abs(punto(sol, sol) - 1) < 1e-6)
})

test('en el verano del sur el sol está en el sur', () => {
  assert.ok(direccionSol(FECHA)[1] < -0.35)
})

test('los satélites quedan a la altura esperada', () => {
  const c = cuadro(satrecs)
  satrecs.forEach((_, i) => {
    const altura = (Math.hypot(...c.de(i)) - 1) * 6378.137
    assert.ok(altura > 250 && altura < 600, `altura ${altura}`)
  })
})

test('brilla del lado del sol y se apaga detrás de la Tierra', () => {
  // una vuelta entera: en algún momento pasa bien por delante y bien por detrás
  let delante = 0, detras = 0
  for (let minuto = 0; minuto < 96; minuto += 2) {
    const fecha = new Date(FECHA.getTime() + minuto * 60000)
    const c = cuadro(satrecs, fecha)
    const sol = direccionSol(fecha)
    satrecs.forEach((_, i) => {
      const p = c.de(i), haciaElSol = punto(p, sol)
      const distanciaAlEje = Math.sqrt(punto(p, p) - haciaElSol ** 2)
      if (haciaElSol > 0) { assert.equal(c.luz[i], 1); delante++ }
      if (haciaElSol < 0 && distanciaAlEje < 0.95) { assert.equal(c.luz[i], 0); detras++ }
    })
  }
  assert.ok(delante > 10 && detras > 10)
})

test('el más cercano es el que está justo arriba', () => {
  const separados = satrecs.slice(1) // el primero, a esta hora, vuela pegado a otro de la muestra
  const c = cuadro(separados)
  separados.forEach((_, i) => {
    const [x, y, z] = c.de(i)
    const lat = Math.asin(y / Math.hypot(x, y, z)) * 180 / Math.PI
    const lon = Math.atan2(-z, x) * 180 / Math.PI
    const r = masCercano(separados, FECHA, lat, lon)
    assert.equal(r.indice, i)
    assert.ok(r.elevacion > 80)
    assert.ok(r.distanciaKm > 250 && r.distanciaKm < 620)
  })
})

test('si no hay ninguno alto, igual devuelve el de menor distancia', () => {
  const r = masCercano(satrecs.slice(0, 1), FECHA, -90, 0)
  assert.equal(r.indice, 0)
  assert.ok(r.elevacion < 25)
})

test('una órbita imposible se saltea y nunca se elige', () => {
  const rota = aSatrec(fila(muestra[0], { ECCENTRICITY: 1.5 }), campos)
  const c = cuadro([rota, satrecs[1]])
  assert.deepEqual(c.de(0), [0, 0, 0])
  assert.equal(c.luz[0], 0)
  assert.equal(masCercano([rota, satrecs[1]], FECHA, 0, 0).indice, 1)
  assert.equal(masCercano([rota], FECHA, 0, 0), null)
})

test('el camino pasa por donde está el satélite', () => {
  const { puntos, desde } = camino(satrecs[2], FECHA)
  const c = cuadro(satrecs)
  assert.equal(puntos.length, desde.length * 3)
  const i = desde.indexOf(0)
  cerca([...puntos.subarray(i * 3, i * 3 + 3)], c.de(2), 1e-6)
  assert.ok(desde[0] < 0 && desde.at(-1) > 90, 'incluye algo de lo recorrido y una vuelta entera')
})

test('la próxima pasada es de noche, con el satélite alto y al sol', () => {
  const desde = new Date(muestra[0].EPOCH + 'Z'), satrec = satrecs[0]
  const pasada = proximaPasada(satrec, desde, -38.72, -62.27, 10)
  assert.ok(pasada && pasada.inicio >= desde.getTime() && pasada.fin > pasada.inicio)
  assert.ok(pasada.fin - pasada.inicio < 15 * 60_000)
  const posiciones = new Float32Array(3), luz = new Float32Array(1), arriba = lugar(-38.72, -62.27)
  for (const t of [pasada.inicio, pasada.fin]) {
    calcular([satrec], new Date(t), posiciones, luz)
    const hacia = posiciones.map((v, i) => v - arriba[i])
    const elevacion = Math.asin(hacia.reduce((s, v, i) => s + v * arriba[i], 0) / Math.hypot(...hacia)) * 180 / Math.PI
    assert.ok(elevacion > 24 && luz[0] > .5, `${elevacion}° y luz ${luz[0]}`)
    const sol = Math.asin(direccionSol(new Date(t)).reduce((s, v, i) => s + v * arriba[i], 0)) * 180 / Math.PI
    assert.ok(sol < -6, `sol a ${sol}°`)
  }
})

test('donde nunca anochece no hay pasada para ver', () => {
  assert.equal(proximaPasada(satrecs[0], new Date('2026-12-26T00:00:00Z'), -75, 0, 2), null)
})

test('los satélites agrandados se achican lo justo para no tocarse', () => {
  const centros = new Float32Array([0, 0, 0, 3, 0, 0, 20, 0, 0, 30, 0, 0, 39, 0, 0]), radios = new Float32Array([2, 4, 1, 1, 3])
  evitarChoques(5, centros, radios, [40, 0, 0], 8)
  cerca(radios, [1, 2, 1, 1, 0], 1e-6) // dos que se tocan, dos sueltos y uno adentro del que se sigue
  const alBorde = new Float32Array([5])
  evitarChoques(1, new Float32Array([30, 0, 0]), alBorde, [40, 0, 0], 8)
  cerca(alBorde, [2], 1e-6)
})

test('una fila sin fecha no frena a las demás', () => {
  const rota = aSatrec(fila(muestra[0]).map((v, i) => campos[i] === 'EPOCH' ? null : v), campos)
  const { de } = cuadro([rota, satrecs[1]])
  assert.deepEqual(de(0), [0, 0, 0])
  assert.ok(Math.hypot(...de(1)) > 1)
})
