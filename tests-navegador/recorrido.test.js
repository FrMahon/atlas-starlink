// El recorrido de un visitante en un navegador de verdad, con cinco satélites de muestra y sin salir a internet.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { extname } from 'node:path'
import { chromium } from 'playwright'

const SITIO = new URL('../site/', import.meta.url)
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const HOY = new Date().toISOString().slice(0, 10)
const muestra = JSON.parse(await readFile(new URL('../tests/muestras/starlink.json', import.meta.url)))
const orbitales = ['MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR']
const datos = {
  'datos/flota.json': {
    generado: HOY, campos: ['norad', 'nombre', 'lanzamiento', 'estado', 'EPOCH', ...orbitales, 'tipo', 'masa_kg', 'envergadura_m'],
    filas: muestra.map(s => [s.NORAD_CAT_ID, s.OBJECT_NAME, '2019-074', 'estable', `${HOY}T00:00:00`, ...orbitales.map(c => s[c]), 'v1', 305, 9]),
  },
  'datos/lanzamientos.json': { '2019-074': { fecha: '2019-11-11', base: 'Cape Canaveral SFS, FL, USA', propulsor: 'B1048', vuelo: 4, en_orbita: 5, caidos: 1 } },
  'datos/vidas/2019-074.json': {
    ...Object.fromEntries(muestra.map(s => [s.NORAD_CAT_ID, { nombre: s.OBJECT_NAME, nacimiento: '2019-11-11', caida: null, estado: 'estable', alturas: [] }])),
    44713: { nombre: 'STARLINK-1007', nacimiento: '2019-11-11', caida: '2024-10-02', estado: 'reentrado', alturas: [] },
  },
}

let navegador, servidor, base
before(async () => {
  servidor = createServer(async (pedido, respuesta) => {
    const ruta = new URL(pedido.url, 'http://x').pathname.slice(1) || 'index.html'
    try {
      const cuerpo = datos[ruta] ? JSON.stringify(datos[ruta]) : await readFile(new URL(ruta, SITIO))
      respuesta.writeHead(200, { 'content-type': TIPOS[extname(ruta)] ?? 'application/json' }).end(cuerpo)
    } catch { respuesta.writeHead(404).end() }
  })
  await new Promise(listo => servidor.listen(0, '127.0.0.1', listo))
  base = `http://127.0.0.1:${servidor.address().port}/`
  navegador = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }) // 3D sin placa de video
})
after(async () => { await navegador?.close(); servidor.close() })

async function abrir(ruta = '', opciones = {}, antes = () => {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce', ...opciones })
  const pagina = await contexto.newPage(), errores = [], pedidos = []
  pagina.on('pageerror', e => errores.push(String(e)))
  pagina.on('request', p => pedidos.push(p.url()))
  await pagina.addInitScript(antes)
  await pagina.goto(base + ruta)
  await pagina.locator('#ayuda', { hasText: 'Buscando' }).waitFor({ state: 'hidden', timeout: 60_000 })
  const dice = (selector, texto) => pagina.locator(selector, { hasText: texto }).waitFor({ state: 'attached', timeout: 30_000 }) // en pantallas chicas la historia está en el panel plegado
  return { contexto, pagina, errores, pedidos, dice }
}

test('buscar una ciudad, ponerle nombre, compartirlo y volver a verlo', async () => {
  const { contexto, pagina, errores, dice } = await abrir()
  await pagina.fill('#donde', 'bahia blanca')
  await pagina.press('#donde', 'Enter')
  await dice('#historia', 'de Bahía Blanca. Salió el 11 de noviembre de 2019')
  await pagina.fill('#apodo', '<b>Pepe</b>')
  await pagina.press('#apodo', 'Enter')
  assert.equal(await pagina.textContent('#nombre'), '<b>Pepe</b>')
  assert.equal(await pagina.locator('#nombre b').count(), 0)
  await pagina.evaluate(() => { navigator.clipboard.writeText = async texto => { window.copiado = texto } })
  await pagina.click('#compartir')
  await dice('#respuesta', 'Link copiado')
  const link = await pagina.evaluate(() => window.copiado)
  await pagina.click('#cielo')
  await dice('#respuesta', /Pasa por el cielo de Bahía Blanca|no se va a poder ver desde Bahía Blanca/)
  await pagina.click('#volver')
  await dice('#mio', 'Volver a ver a <b>Pepe</b>')
  assert.deepEqual(errores, [])
  await contexto.close()

  const otra = await abrir(link.slice(base.length))
  await otra.dice('#nombre', '<b>Pepe</b>')
  await otra.contexto.close()
})

test('las partes se recorren y se cierran con el teclado', async () => {
  const { contexto, pagina, errores, dice } = await abrir('?norad=44714&lanzamiento=2019-074')
  await pagina.focus('#partes')
  const vistas = new Set()
  for (let i = 0; i < 9; i++) {
    await pagina.keyboard.press('Enter')
    vistas.add(await pagina.textContent('#parte-nombre'))
  }
  assert.equal(vistas.size, 9)
  await pagina.keyboard.press('Escape')
  await dice('#modelo', 'Starlink V1.5')
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('la ubicación no sale del navegador', async () => {
  const { contexto, pagina, pedidos, dice } = await abrir('', { geolocation: { latitude: -38.7183, longitude: -62.2661 }, permissions: ['geolocation'] })
  await pagina.click('#ubicarme')
  await dice('#historia', 'tuyo. Salió')
  assert.deepEqual(pedidos.filter(p => /38\.7|62\.2/.test(p) || !p.startsWith(base)), [])
  await contexto.close()
})

test('un caído muestra su historia, y un link inventado lo dice', async () => {
  const caido = await abrir('?norad=44713&lanzamiento=2019-074')
  await caido.dice('#historia', 'Se quemó al volver a la atmósfera el 2 de octubre de 2024')
  await caido.contexto.close()
  const inventado = await abrir('?norad=99999999&lanzamiento=2019-074')
  await inventado.dice('#historia', 'No encontramos este satélite')
  await inventado.contexto.close()
})

test('las fotos de la Tierra entran ya descomprimidas, y los mosaicos de a uno por cuadro, para que no se trabe', async () => {
  const { contexto, pagina, errores } = await abrir('?norad=44714&lanzamiento=2019-074', {}, () => {
    const subidas = window.subidas = { sinDescomprimir: 0, listas: 0, juntas: 0 }
    const original = WebGL2RenderingContext.prototype.texSubImage2D
    let enEsteCuadro = 0
    WebGL2RenderingContext.prototype.texSubImage2D = function (...datos) {
      const imagen = datos.at(-1)
      if (imagen instanceof HTMLImageElement) subidas.sinDescomprimir++
      if (imagen instanceof ImageBitmap && imagen.width === imagen.height) { // los mosaicos son cuadrados; las fotos enteras, no
        subidas.listas++; subidas.juntas = Math.max(subidas.juntas, ++enEsteCuadro)
      }
      return original.apply(this, datos)
    }
    requestAnimationFrame(function cuadro() { enEsteCuadro = 0; requestAnimationFrame(cuadro) })
  })
  await pagina.waitForFunction(() => subidas.listas + subidas.sinDescomprimir >= 8, null, { timeout: 60_000 })
  const { sinDescomprimir, juntas } = await pagina.evaluate(() => subidas)
  assert.deepEqual({ sinDescomprimir, juntas }, { sinDescomprimir: 0, juntas: 1 })
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('si la placa de video se reinicia, la Tierra vuelve a pedir sus fotos', async () => {
  const { contexto, pagina, errores, pedidos } = await abrir('?norad=44714&lanzamiento=2019-074')
  const mosaicos = () => pedidos.filter(p => p.includes('/mosaicos/')).length
  const hasta = async cuantos => { for (let i = 0; i < 300 && mosaicos() < cuantos; i++) await pagina.waitForTimeout(100) }
  await hasta(8)
  await pagina.waitForTimeout(3000) // que terminen de entrar todos los que se ven
  const antes = mosaicos()
  await pagina.evaluate(async () => {
    const placa = document.querySelector('#mundo').getContext('webgl2').getExtension('WEBGL_lose_context')
    placa.loseContext()
    await new Promise(listo => setTimeout(listo, 500))
    placa.restoreContext()
  })
  await hasta(antes + 8)
  assert.ok(antes >= 8 && mosaicos() >= antes + 8, `antes ${antes}, después ${mosaicos()}`)
  assert.deepEqual(errores, [])
  await contexto.close()
})
