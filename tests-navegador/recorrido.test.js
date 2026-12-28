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

async function abrir(ruta = '', opciones = {}, antes = () => {}, preparar = () => {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce', ...opciones })
  const pagina = await contexto.newPage(), errores = [], pedidos = []
  pagina.on('pageerror', e => errores.push(String(e)))
  pagina.on('request', p => pedidos.push(p.url()))
  await pagina.addInitScript(antes)
  await preparar(pagina)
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

test('una parte muestra sus fuentes, sus piezas se marcan y el satélite se separa y se vuelve a juntar', async () => {
  const { contexto, pagina, errores, dice } = await abrir('?norad=44714&lanzamiento=2019-074')
  await pagina.click('#partes')
  while (await pagina.textContent('#parte-nombre') !== 'Motor') await pagina.click('#otra-parte')
  await dice('#parte-sabido', 'kriptón')
  assert.match(await pagina.getAttribute('#parte-sabido a', 'href'), /^https:/)
  await dice('#parte-callado', 'Cuántos motores tiene')
  const anodo = pagina.locator('#parte-piezas li', { hasText: 'Ánodo' })
  assert.match(await anodo.textContent(), /No publicado/)
  await anodo.locator('button').click()
  assert.equal(await anodo.locator('button').getAttribute('aria-pressed'), 'true')
  await pagina.click('#separar')
  await dice('#separar', 'Juntar las piezas')
  await pagina.click('#separar')
  await dice('#separar', 'Separar las piezas')
  assert.equal(await pagina.locator('#parte-piezas [aria-pressed=true]').count(), 0)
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

test('si la ubicación llega cuando ya abrió su satélite caído, se queda con el suyo', async () => {
  const { contexto, pagina, errores, dice } = await abrir('', {}, () => {
    localStorage.setItem('adopcion', '?norad=44713&lanzamiento=2019-074&nombre=Pepe')
    navigator.geolocation.getCurrentPosition = conLugar => { window.permitir = () => conLugar({ coords: { latitude: -38.7, longitude: -62.3 } }) }
  })
  await pagina.click('#ubicarme')
  await pagina.click('#mio')
  await dice('#historia', 'Se quemó al volver a la atmósfera')
  await pagina.evaluate(() => permitir())
  await pagina.waitForTimeout(2000) // lo que tardaría en saltar al más cercano
  assert.equal(await pagina.textContent('#nombre'), 'Pepe')
  assert.equal(await pagina.locator('#bautizar').isVisible(), false)
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('el botón de los que caen no cuenta a los que solo bajan', async () => {
  const flota = structuredClone(datos['datos/flota.json'])
  flota.filas[0][3] = flota.filas[2][3] = 'bajando'
  flota.filas[1][3] = 'cayendo'
  const { contexto, pagina, errores, dice } = await abrir('', {}, () => {}, pagina => pagina.route('**/datos/flota.json', ruta => ruta.fulfill({ json: flota })))
  await dice('#cayendo', 'Ver los que están cayendo (1)')
  await pagina.click('#cayendo')
  await dice('#ayuda', 'van a quemarse en la atmósfera')
  assert.deepEqual(errores, [])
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

const anotarDibujos = () => {
  const orden = window.orden = [], P = WebGL2RenderingContext.prototype, { texSubImage2D, drawArrays } = P
  P.texSubImage2D = function (...datos) { if (datos.at(-1) instanceof ImageBitmap && datos.at(-1).width === 2 * datos.at(-1).height) orden.push('foto'); return texSubImage2D.apply(this, datos) }
  P.drawArrays = function (...datos) { if (datos[0] === this.POINTS && orden.at(-1) !== 'flota') orden.push('flota'); return drawArrays.apply(this, datos) }
}

test('no se dibuja nada hasta tener las fotos de la Tierra, para que la entrada no se trabe', async () => {
  const { contexto, pagina, errores } = await abrir('', {}, anotarDibujos)
  await pagina.waitForFunction(() => orden.includes('flota'), null, { timeout: 60_000 })
  const orden = await pagina.evaluate(() => window.orden)
  assert.ok(orden.indexOf('flota') >= 3, orden.join(' ')) // día, noche y resplandor; las nubes pueden venir después
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('si la foto de la Tierra no llega nunca, los satélites se ven igual', async () => {
  const { contexto, pagina, errores } = await abrir('', {}, anotarDibujos, pagina => pagina.route('**/img/dia-*.webp', () => {}))
  await pagina.waitForFunction(() => orden.includes('flota'), null, { timeout: 60_000 })
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('si la placa de video se reinicia, la Tierra vuelve a pedir sus fotos', async () => {
  const { contexto, pagina, errores, pedidos } = await abrir('?norad=44714&lanzamiento=2019-074', {}, () => {
    window.abiertas = new Set()
    const crear = window.createImageBitmap, cerrar = ImageBitmap.prototype.close
    window.createImageBitmap = async (...datos) => { const imagen = await crear(...datos); abiertas.add(imagen); return imagen }
    ImageBitmap.prototype.close = function () { abiertas.delete(this); cerrar.call(this) }
  })
  const enteras = () => pedidos.filter(p => /img\/(dia|noche|resplandor)[^/]*\.webp|nubes\.webp/.test(p)).length
  const sinSoltar = () => pagina.evaluate(() => [...abiertas].filter(imagen => imagen.width !== imagen.height).length) // las enteras no son cuadradas
  const mosaicos = () => pedidos.filter(p => p.includes('/mosaicos/')).length
  const hasta = async cuantos => { for (let i = 0; i < 300 && mosaicos() < cuantos; i++) await pagina.waitForTimeout(100) }
  await hasta(8)
  await pagina.waitForTimeout(3000) // que terminen de entrar todos los que se ven
  const antes = mosaicos()
  assert.deepEqual([enteras(), await sinSoltar()], [4, 0]) // ya en la placa, no ocupan también memoria común
  await pagina.evaluate(async () => {
    const placa = document.querySelector('#mundo').getContext('webgl2').getExtension('WEBGL_lose_context')
    placa.loseContext()
    await new Promise(listo => setTimeout(listo, 500))
    placa.restoreContext()
  })
  await hasta(antes + 8)
  assert.ok(antes >= 8 && mosaicos() >= antes + 8, `antes ${antes}, después ${mosaicos()}`)
  assert.equal(enteras(), 8)
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('sin 3D igual se abre la ficha', async () => {
  const { contexto, pagina, errores, dice } = await abrir('?norad=44714&lanzamiento=2019-074', {}, () => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await dice('#historia', 'Salió el 11 de noviembre de 2019')
  assert.ok(await pagina.evaluate(() => document.body.classList.contains('sin-mundo')))
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('con ?metricas se ve cuánto cuesta dibujar, y si la placa se va y no vuelve se sigue sin 3D', async () => {
  const { contexto, pagina, errores, dice } = await abrir('?norad=44714&lanzamiento=2019-074&metricas')
  await dice('#metricas', /\d+ cuadros por segundo[^]*[1-9]\d* dibujos[^]*satélites a la vista[^]*densidad/)
  await pagina.click('#partes')
  await pagina.evaluate(() => {
    const lienzo = document.querySelector('#mundo')
    window.placa = lienzo.getContext('webgl2')
    placa.getExtension('WEBGL_lose_context').loseContext()
  })
  await pagina.locator('body.sin-mundo').waitFor({ timeout: 30_000 })
  await dice('#vuelo', 'km de altura')
  assert.ok(await pagina.evaluate(() => placa.isContextLost()))
  assert.equal(await pagina.locator('#metricas').isVisible(), false)
  await pagina.click('#volver')
  await dice('#ayuda', 'no puede mostrar el mundo 3D')
  assert.deepEqual(errores, [])
  await contexto.close()
})

test('un corte de red no frena la página, y sin los cohetes igual se cuenta la historia', async () => {
  let cortes = 0
  const { contexto, pagina, errores, dice } = await abrir('?norad=44714&lanzamiento=2019-074', {}, () => {}, async pagina => {
    await pagina.route('**/datos/flota.json', ruta => cortes++ ? ruta.continue() : ruta.abort())
    await pagina.route('**/datos/lanzamientos.json', ruta => ruta.abort())
  })
  await dice('#historia', 'Salió el 11 de noviembre de 2019')
  assert.equal(cortes, 2)
  assert.deepEqual(errores, [])
  await contexto.close()
})
