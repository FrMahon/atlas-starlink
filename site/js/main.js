import { CIUDADES } from './ciudades.js'
import { armar, leer, limpiarNombre } from './enlace.js'
import { avisoAtraso, buscar, DIAS_CIELO, fraseCielo, frases, sinSigla, trazo } from './ficha.js'
import { ACENTO, CAYENDO, crearMundo } from './mundo.js'
import { coordenadas, curiosidades, enVivo, orbita, tramos } from './numeros.js'
import { direccionSol } from './orbitas.js'
import { crearReloj } from './reloj.js'
import { ESTADOS, explicar, nombrePieza, ORDEN } from './partes.js'
import { cualModelo, nombreModelo } from './satelite.js'

const $ = selector => document.querySelector(selector)
const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const dia = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const decimales = n => new Intl.NumberFormat('es-AR', { minimumFractionDigits: n, maximumFractionDigits: n })
const uno = decimales(1), dos = decimales(2)
const RAPIDO = 60, MINUTOS_CAMINO = 8
const hoy = () => new Date().toISOString().slice(0, 10)
const traer = async ruta => {
  // si se corta la red se insiste una vez, y ahí vale la copia del navegador aunque esté vencida
  const respuesta = await fetch(ruta).catch(() => fetch(ruta, { cache: 'force-cache' }))
  if (!respuesta.ok) throw new Error(`${ruta}: ${respuesta.status}`)
  return respuesta.json()
}

// La adopción vive en este navegador, con el mismo formato que el link. Sin permiso para guardar, dura lo que dure la página.
let guardada = null
const adopcion = {
  leer() { try { return leer(localStorage.getItem('adopcion') ?? '') ?? guardada } catch { return guardada } },
  guardar(nueva) { guardada = nueva; try { localStorage.setItem('adopcion', armar(nueva)) } catch { /* sigue en memoria */ } },
}

/** Sin 3D igual se puede buscar, leer la ficha y ver los números. */
function mundoPlano(cantidad) {
  let posiciones = new Float32Array(cantidad * 3)
  const nada = () => {}
  return {
    cuadros: a => { posiciones = a.posiciones }, posicion: i => [...posiciones.subarray(i * 3, i * 3 + 3)], enPantalla: () => [0, 0],
    dibujar: nada, seguir: nada, soltar: nada, trazarCamino: nada, volarA: nada, hilo: nada, soltarHilo: nada, resaltar: nada, marcarParte: nada, separar: nada,
  }
}

async function empezar() {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
  const { generado, campos, filas } = await traer('datos/flota.json')
  const dato = (i, campo) => filas[i][campos.indexOf(campo)]

  const modeloDe = i => cualModelo(dato(i, 'tipo'), dato(i, 'masa_kg'), dato(i, 'nombre'))
  const nombres = filas.map((_, i) => sinSigla(dato(i, 'nombre')))
  const indices = condicion => filas.map((_, i) => i).filter(condicion)

  let mundo, con3D = true, par = null
  try {
    mundo = crearMundo($('#mundo'), filas.map((_, i) => ({ modelo: modeloDe(i), estado: dato(i, 'estado') })), { chico: matchMedia('(max-width: 60rem)').matches, quieto })
  } catch (error) {
    console.warn(error)
    aplanar()
  }
  function aplanar() {
    mundo = mundoPlano(filas.length)
    con3D = false
    document.body.classList.add('sin-mundo')
    $('#metricas').hidden = true
  }
  let listo = () => { mostrarEntrada(); abrirEnlace() } // recién cuando hay posiciones se puede viajar a un satélite
  const trabajador = new Worker('build/trabajador.js', { type: 'module' })
  const reloj = crearReloj({
    pedirCuadro: (t, pedido) => trabajador.postMessage({ tipo: 'cuadro', t, pedido }),
    alCambiar: (a, b) => {
      par = [a, b]
      mundo.cuadros(a, b)
      listo?.()
      listo = null
    },
    velocidad: quieto ? 1 : RAPIDO,
  })
  trabajador.postMessage({ tipo: 'flota', campos, filas })
  reloj.reiniciar()

  // ---- elegir y seguir
  let elegido = null, camino = null, pedidoCamino = null, forma = null
  let quien = null // { norad, lanzamiento, original }: el de la ficha, esté volando o ya caído
  let espera = 0, cercania = '', intento = 0 // intento: lo que contesta tarde a uno viejo no cuenta
  const lanzamientos = () => (lanzamientos.pedido ??= traer('datos/lanzamientos.json').catch(e => { lanzamientos.pedido = null; throw e }))
  const suyo = () => { const mia = adopcion.leer(); return mia && mia.norad === quien?.norad ? mia : null }

  const pedirCamino = () => {
    pedidoCamino = reloj.t
    trabajador.postMessage({ tipo: 'camino', indice: elegido, t: reloj.t })
  }
  const modelo = () => modeloDe(elegido)
  const nombreDe = quien => quien.apodo || suyo()?.nombre || ''
  const elegir = (i, apodo = '') => {
    if (i === elegido) return
    intento++
    clearTimeout(espera)
    const datos = { norad: dato(i, 'norad'), lanzamiento: dato(i, 'lanzamiento'), original: nombres[i], apodo }
    if (Math.hypot(...mundo.posicion(i)) < .5) { // la órbita ya no se puede calcular: queda su historia
      cercania = 'Hoy no pudimos calcular dónde está. '
      return soloHistoria(datos)
    }
    if (origen?.indice !== i) mundo.soltarHilo()
    elegido = i
    camino = null
    forma = orbita(filas[i], campos)
    mundo.resaltar(null)
    mundo.seguir(i, modelo())
    mostrarForma()
    pedirCamino()
    pasarPorArriba(-1)
    abrirFicha(datos)
  }
  const soloHistoria = datos => {
    intento++
    clearTimeout(espera)
    if (elegido !== null) mundo.soltar()
    elegido = null
    mundo.soltarHilo()
    mundo.resaltar(null)
    abrirFicha(datos)
  }
  const soltar = () => {
    if (!quien) return
    const volando = elegido !== null
    elegido = quien = null
    if (volando) mundo.soltar()
    mundo.soltarHilo()
    $('#elegido').hidden = $('#numeros').hidden = true
    mostrarEntrada()
    $(con3D ? '#mundo' : '#donde').focus({ preventScroll: true })
  }

  // ---- la ficha
  async function abrirFicha(nuevo) {
    quien = nuevo
    mostrarParte(null)
    $('#nombre').textContent = nombreDe(nuevo) || nuevo.original
    $('#elegido').hidden = false
    $('#numeros').hidden = $('#vuelo').hidden = $('#modelo').hidden = elegido === null
    $('#entrada').hidden = $('#ayuda').hidden = $('#todos').hidden = $('footer').hidden = true
    $('#bautizar').hidden = $('#alturas').hidden = true
    $('#respuesta').textContent = $('#historia').textContent = ''
    $('#adoptar').textContent = suyo() ? 'Cambiarle el nombre' : 'Adoptarlo'
    $('#adoptar').hidden = $('#compartir').hidden = elegido === null // un caído, recién cuando se confirma que existió
    $('#hermanos').hidden = familia().length === 0
    $('#partes').hidden = $('#cielo').hidden = elegido === null
    acomodar()
    $('#nombre').focus({ preventScroll: true })
    const cerca = cercania
    // se arma al final: mientras cargaba la historia pudo haberle puesto nombre
    const presentacion = () => nombreDe(nuevo) ? `${nombreDe(nuevo)} es ${nuevo.original}. ` : ''
    cercania = ''
    try {
      const [vidas, todos] = await Promise.all([traer(`datos/vidas/${nuevo.lanzamiento}.json`), lanzamientos().catch(() => ({}))]) // sin los cohetes, igual hay historia
      const vida = vidas[nuevo.norad]
      if (quien !== nuevo) return // ya eligió otro
      if (!vida) throw new Error(`sin datos de ${nuevo.norad}`)
      nuevo.original = sinSigla(vida.nombre)
      $('#nombre').textContent = nombreDe(nuevo) || nuevo.original
      $('#compartir').hidden = false
      $('#adoptar').hidden = !$('#bautizar').hidden
      $('#historia').textContent = presentacion() + cerca + frases(vida, todos[nuevo.lanzamiento], hoy()).join(' ')
      dibujarAlturas(vida.alturas)
      if (elegido !== null && vida.nacimiento) mostrarCuriosidades((Date.now() - Date.parse(vida.nacimiento)) / 864e5)
    } catch (error) {
      console.warn(error)
      if (quien === nuevo) $('#historia').textContent = presentacion() + cerca + (elegido === null ? 'No encontramos este satélite. Puede que el link esté mal copiado.' : 'No pudimos cargar su historia. Probá de nuevo en un rato.')
    }
  }
  const familia = () => quien?.lanzamiento ? indices(i => i !== elegido && dato(i, 'lanzamiento') === quien.lanzamiento) : []

  function dibujarAlturas(alturas) {
    if (alturas.length < 2) return
    const puntos = trazo(alturas, 200, 40), svg = $('#alturas svg'), pie = $('#alturas figcaption')
    const contar = i => `${uno.format(alturas[i][1])} km el ${dia.format(new Date(alturas[i][0]))}`
    const marcar = i => {
      svg.querySelector('circle').setAttribute('cx', puntos[i][0])
      svg.querySelector('circle').setAttribute('cy', puntos[i][1])
    }
    const reposo = () => {
      marcar(puntos.length - 1)
      pie.textContent = `Altura: de ${contar(0)} a ${contar(alturas.length - 1)}`
    }
    svg.querySelector('path').setAttribute('d', 'M' + puntos.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L'))
    svg.onpointermove = e => {
      const { left, width } = svg.getBoundingClientRect(), x = (e.clientX - left) / width * 208 - 4
      const i = puntos.reduce((mejor, p, j) => Math.abs(p[0] - x) < Math.abs(puntos[mejor][0] - x) ? j : mejor, 0)
      marcar(i)
      pie.textContent = `Altura: ${contar(i)}`
    }
    svg.onpointerleave = reposo
    reposo()
    $('#alturas').hidden = false
  }

  // ---- la entrada: todos los satélites, o solo un grupo encendido
  function mostrarEntrada(mensaje) {
    const mia = adopcion.leer()
    $('#entrada').hidden = $('#ayuda').hidden = $('footer').hidden = false
    $('#todos').hidden = true
    mundo.resaltar(null)
    $('#mio').hidden = !mia
    if (mia) $('#mio').textContent = `Volver a ver a ${mia.nombre || `tu Starlink`}`
    $('#ayuda').textContent = mensaje ?? (con3D
      ? `${numero.format(filas.length)} satélites dando vueltas a la Tierra. Tocá uno para seguirlo.`
      : 'Este navegador no puede mostrar el mundo 3D, pero podés buscar un satélite y conocer su vida.')
  }
  function mostrarGrupo(cuales, color, mensaje, boton, alVolver) {
    intento++
    soltar()
    mundo.resaltar(cuales, color)
    $('#entrada').hidden = true
    $('#ayuda').textContent = mensaje
    $('#todos').hidden = false
    $('#todos').textContent = boton
    $('#todos').onclick = alVolver
    $('#todos').focus({ preventScroll: true })
  }
  $('#numeros').append(Object.assign($('#creditos').cloneNode(true), { id: '' })) // también a la vista de quien llega por un link
  const cayendo = indices(i => dato(i, 'estado') === 'cayendo')
  $('#cayendo').hidden = cayendo.length === 0
  $('#cayendo').textContent = `Ver los que están cayendo (${numero.format(cayendo.length)})`
  $('#cayendo').addEventListener('click', () => mostrarGrupo(cayendo, CAYENDO,
    'Estos están cayendo y van a quemarse en la atmósfera. Tocá uno para conocerlo.', 'Ver todos', () => mostrarEntrada()))
  $('#hermanos').addEventListener('click', () => {
    const { norad, lanzamiento, original } = quien, propio = nombreDe(quien), nombre = propio || original, cuales = familia()
    mostrarGrupo(cuales, ACENTO, cuales.length === 1 ? `Este subió en el mismo cohete que ${nombre}.` : `Estos ${cuales.length} subieron en el mismo cohete que ${nombre}.`,
      `Volver a ${nombre}`, () => ir({ norad, lanzamiento, nombre: propio }))
  })

  /** Va a un satélite por su número: si ya no vuela, muestra solo su historia. */
  function ir({ norad, lanzamiento, nombre }) {
    const i = filas.findIndex(fila => fila[campos.indexOf('norad')] === norad)
    if (i >= 0) return elegir(i, nombre)
    soloHistoria({ norad, lanzamiento, original: `Starlink número ${norad}`, apodo: nombre })
  }
  function abrirEnlace() {
    const pedido = leer(location.search)
    if (pedido) ir(pedido)
  }

  // ---- adoptar
  let origen = null
  function adoptarCerca(lat, lon, lugar) {
    origen = { lat, lon, lugar, intento: ++intento }
    casa = { lat, lon, lugar }
    reloj.volverAAhora() // el más cercano de verdad, ahora mismo
    mostrarRitmo()
    trabajador.postMessage({ tipo: 'cercano', t: Date.now(), lat, lon })
  }
  function presentar({ indice, distanciaKm }) {
    if (origen.intento !== intento) return // mientras tanto eligió otra cosa
    origen.indice = indice
    const { lat, lon, lugar } = origen, distancia = `${numero.format(distanciaKm)} km`
    mundo.hilo(lat, lon, indice)
    mundo.volarA(lat - Math.sign(lat) * 6, lon + 2, 1.4) // en diagonal, para que se vea el hilo
    $('#entrada').hidden = $('footer').hidden = true
    $('#ayuda').textContent = `El más cercano ${lugar ? `a ${lugar}` : 'a vos'} es ${nombres[indice]}. Pasa a ${distancia}.`
    clearTimeout(espera)
    espera = setTimeout(() => {
      cercania = `Cuando lo encontraste pasaba a ${distancia} ${lugar ? `de ${lugar}` : 'tuyo'}. `
      elegir(indice)
      if (!suyo()) pedirNombre()
    }, quieto || !con3D ? 0 : 4200)
  }
  /** Pide la ubicación y avisa en `donde`. Si mientras tanto eligió otra cosa, no hace nada. */
  function ubicar(donde, conLugar, sinPermiso) {
    const este = ++intento
    if (!navigator.geolocation) return sinPermiso()
    $(donde).textContent = 'Esperando tu permiso. Tu ubicación no sale de este navegador.'
    navigator.geolocation.getCurrentPosition(({ coords }) => { if (este === intento) conLugar(coords.latitude, coords.longitude) },
      () => { if (este === intento) sinPermiso() }, { timeout: 15_000, maximumAge: 3_600_000 })
  }
  $('#ubicarme').addEventListener('click', () => ubicar('#ayuda', (lat, lon) => adoptarCerca(lat, lon, ''), () => {
    $('#ayuda').textContent = 'No pudimos ver dónde estás. Escribí tu ciudad y lo buscamos igual.'
    $('#donde').focus()
  }))

  // cuándo pasa por el cielo: vale el último lugar que usó para buscar; si no hay, se pide
  let casa = null
  const pedirPasada = () => {
    $('#respuesta').textContent = 'Buscando la próxima vez que se pueda ver…'
    trabajador.postMessage({ tipo: 'pasada', indice: elegido, t: Date.now(), dias: DIAS_CIELO, ...casa })
  }
  $('#cielo').addEventListener('click', () => {
    if (casa) return pedirPasada()
    ubicar('#respuesta', (lat, lon) => { casa = { lat, lon, lugar: '' }; pedirPasada() }, () => {
      $('#respuesta').textContent = 'No pudimos ver dónde estás. Volvé a la Tierra, buscá tu ciudad y preguntá de nuevo.'
    })
  })
  for (const [ciudad] of CIUDADES) $('#ciudades').append(new Option(ciudad, ciudad))
  $('#buscador').addEventListener('submit', e => {
    e.preventDefault()
    const texto = $('#donde').value, hallado = buscar(texto, nombres)
    if (!hallado) {
      $('#ayuda').textContent = texto.trim() ? `No encontramos «${limpiarNombre(texto)}». Probá con una ciudad grande cercana o con otro número.` : 'Escribí una ciudad o el número de un Starlink.'
      return $('#donde').focus()
    }
    $('#donde').value = ''
    $('#donde').blur()
    if (hallado.ciudad) adoptarCerca(hallado.ciudad[1], hallado.ciudad[2], hallado.ciudad[0])
    else elegir(hallado.indice)
  })
  $('#mio').addEventListener('click', () => ir(adopcion.leer()))

  function pedirNombre() {
    $('#bautizar').hidden = false
    $('#adoptar').hidden = true
    $('#apodo').value = suyo()?.nombre ?? ''
    $('#respuesta').textContent = ''
    $('#apodo').focus({ preventScroll: true })
  }
  $('#adoptar').addEventListener('click', pedirNombre)
  $('#bautizar').addEventListener('submit', e => {
    e.preventDefault()
    const nombre = limpiarNombre($('#apodo').value)
    if (!nombre) return $('#apodo').focus()
    adopcion.guardar({ norad: quien.norad, lanzamiento: quien.lanzamiento, nombre })
    quien.apodo = nombre
    $('#nombre').textContent = nombre
    $('#adoptar').textContent = 'Cambiarle el nombre'
    $('#adoptar').hidden = false
    $('#bautizar').hidden = true
    $('#respuesta').textContent = `${nombre} es ${quien.original}, y ahora es tuyo. Compartilo para que lo sigan.`
    $('#compartir').focus({ preventScroll: true })
  })
  $('#compartir').addEventListener('click', async () => {
    const propio = nombreDe(quien), nombre = propio || quien.original
    const url = location.origin + location.pathname + armar({ norad: quien.norad, lanzamiento: quien.lanzamiento, nombre: propio })
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      return navigator.share({ title: `${nombre}, un Starlink`, url }).catch(() => {}) // canceló: no hay nada que avisar
    }
    try {
      await navigator.clipboard.writeText(url)
      $('#respuesta').textContent = 'Link copiado.'
    } catch {
      prompt('Copiá este link:', url)
    }
  })
  mundo.alTocar = i => elegir(i)
  // la placa de video se fue y no volvió: se sigue con la ficha y los números
  mundo.alPerder = () => {
    if (parte) mostrarParte(null)
    pasarPorArriba(-1)
    mundo.destruir()
    aplanar()
    if (par) mundo.cuadros(...par)
    if (!quien) mostrarEntrada()
  }

  // ---- las partes: se tocan en el modelo o se recorren con el botón
  let parte = null, separadas = false
  const crear = (etiqueta, propiedades, ...hijos) => { const e = Object.assign(document.createElement(etiqueta), propiedades); e.append(...hijos); return e }
  function separar(si) {
    separadas = si
    mundo.separar(si)
    $('#separar').textContent = si ? 'Juntar las piezas' : 'Separar las piezas'
  }
  function mostrarParte(cual, pieza) {
    const otra = cual !== parte
    parte = cual
    mundo.marcarParte(cual, pieza)
    $('#parte').hidden = !cual
    $('#elegido').classList.toggle('con-parte', !!cual)
    if (!cual) return separar(false)
    if (!separadas && mundo.estaAdentro(cual, pieza)) separar(true)
    if (otra) {
      const { nombre, texto, sabido, callado } = explicar(cual, modelo())
      $('#parte-nombre').textContent = nombre
      $('#parte-texto').textContent = texto
      $('#parte-sabido').replaceChildren(...sabido.map(({ dato, fuente, url, estado }) => crear('li', {}, `${dato} `,
        crear('span', { className: 'fuente' }, `${ESTADOS[estado]}: `, crear('a', { href: url, target: '_blank', rel: 'noopener', textContent: fuente })))))
      $('#parte-sabido').hidden = $('#titulo-sabido').hidden = !sabido.length
      $('#parte-callado').replaceChildren(...callado.map(textContent => crear('li', { textContent })))
      $('#parte-piezas').replaceChildren(...[...mundo.piezas(cual)].map(([clave, estado]) => {
        const boton = crear('button', { type: 'button', textContent: nombrePieza(cual, clave) })
        boton.dataset.pieza = clave
        boton.addEventListener('click', () => mostrarParte(cual, boton.getAttribute('aria-pressed') === 'true' ? undefined : clave)) // otra vez: vuelve la parte entera
        return crear('li', {}, boton, crear('span', { className: 'fuente', textContent: ESTADOS[estado] }))
      }))
      $('#parte-datos').scrollTop = 0
    }
    for (const boton of $('#parte-piezas').querySelectorAll('button')) {
      const es = boton.dataset.pieza === pieza
      boton.setAttribute('aria-pressed', es)
      if (es) boton.scrollIntoView({ block: 'nearest' })
    }
  }
  const recorrerPartes = () => {
    const tiene = mundo.partes(), lista = ORDEN.filter(p => tiene.has(p))
    mostrarParte(lista[(lista.indexOf(parte) + 1) % lista.length])
    mundo.mirarParte(parte)
    $('#otra-parte').focus({ preventScroll: true })
  }
  const cerrarParte = () => { mostrarParte(null); $('#partes').focus({ preventScroll: true }) }
  mundo.alTocarParte = mostrarParte
  $('#partes').addEventListener('click', recorrerPartes)
  $('#otra-parte').addEventListener('click', recorrerPartes)
  $('#cerrar-parte').addEventListener('click', cerrarParte)
  $('#separar').addEventListener('click', () => {
    separar(!separadas)
    if (separadas) return
    // al cerrarse, lo de adentro deja de verse
    const adentro = mundo.estaAdentro(parte)
    if (adentro) mundo.mirarParte('cuerpo')
    mostrarParte(adentro ? 'cuerpo' : parte)
  })

  // ---- los números: la forma de la órbita queda fija; lo demás corre en vivo
  const apretada = matchMedia('(max-width: 60rem), (max-height: 44rem)')
  // en pantallas chicas la historia va adentro del panel, salvo que ya no vuele y no haya panel
  function acomodar() {
    if (apretada.matches && elegido !== null) $('#numeros summary').after($('#vida'))
    else $('#vuelo').after($('#vida'))
  }
  const abrirPanel = () => { $('#numeros').open = !apretada.matches; acomodar() }
  apretada.addEventListener('change', abrirPanel)
  abrirPanel()
  function mostrarForma() {
    const masa = dato(elegido, 'masa_kg'), largo = dato(elegido, 'envergadura_m')
    const minutos = Math.floor(forma.periodoMin), segundos = Math.floor((forma.periodoMin % 1) * 60)
    $('#n-t').textContent = `${minutos} min ${segundos} s`
    $('#modelo').textContent = `Starlink ${nombreModelo(modelo())}${masa ? `, ${numero.format(masa)} kg` : ''}${largo ? ` y ${numero.format(largo)} m de punta a punta` : ''}`
    mostrarCuriosidades()
  }
  function mostrarCuriosidades(dias) {
    $('#curiosidades').replaceChildren(...curiosidades(forma, dato(elegido, 'masa_kg'), dias).map(texto => Object.assign(document.createElement('li'), { textContent: texto })))
  }
  function mostrarNumeros() {
    const posicion = mundo.posicion(elegido)
    if (Math.hypot(...posicion) < .5) return void ($('#vuelo').textContent = 'No pudimos calcular dónde está.')
    const { h, v, lat, lon } = enVivo(forma, posicion)
    $('#vuelo').textContent = `Va a ${numero.format(v * 3600)} km/h, a ${numero.format(h)} km de altura`
    if (!$('#numeros').open) return
    $('#n-v').textContent = `${dos.format(v)} km por segundo`
    $('#n-h').textContent = `${uno.format(h)} km`
    $('#n-p').textContent = coordenadas(lat, lon)
    $('#aca').setAttribute('cx', lon)
    $('#aca').setAttribute('cy', -lat)
  }
  $('#volver').addEventListener('click', soltar)
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return
    if (e.target.id === 'apodo') { $('#bautizar').hidden = true; $('#adoptar').hidden = false; $('#adoptar').focus({ preventScroll: true }) }
    else if (parte) cerrarParte()
    else if (quien) soltar()
    else if (!$('#todos').hidden) mostrarEntrada()
  })

  let apuntado = -1
  const pasarPorArriba = i => {
    if (i === elegido) i = -1
    apuntado = i
    $('#mundo').classList.toggle('sobre', i >= 0)
    $('#etiqueta').hidden = i < 0
    if (i >= 0) $('#etiqueta').textContent = nombres[i]
  }
  mundo.alPasar = i => { if (i !== apuntado) pasarPorArriba(i) }
  let sobreParte = false
  mundo.alPasarParte = (cual, x, y) => {
    if (cual) {
      pasarPorArriba(-1)
      $('#etiqueta').textContent = `${explicar(cual.parte, modelo()).nombre}: ${nombrePieza(cual.parte, cual.pieza).toLowerCase()}`
      $('#etiqueta').style.transform = `translate(${x}px, ${y}px) translateY(-50%)`
    }
    if (cual || sobreParte) {
      $('#etiqueta').hidden = !cual
      $('#mundo').classList.toggle('sobre', !!cual)
    }
    sobreParte = !!cual
    $('#etiqueta').classList.toggle('de-parte', sobreParte)
  }

  trabajador.onmessage = ({ data }) => {
    if (data.tipo === 'cuadro') reloj.recibir(data)
    if (data.tipo === 'cercano' && data.resultado) presentar(data.resultado)
    if (data.tipo === 'pasada' && data.indice === elegido) $('#respuesta').textContent = fraseCielo(data.resultado, data.lugar)
    if (data.tipo === 'camino' && data.indice === elegido) {
      camino = data
      mundo.trazarCamino(data)
      const adelante = data.puntos.slice(data.desde.indexOf(0) * 3)
      $('#recorrido').setAttribute('d', tramos(adelante).map(t => 'M' + t.map(([lon, lat]) => `${lon.toFixed(1)} ${(-lat).toFixed(1)}`).join('L')).join(''))
    }
  }
  trabajador.onerror = fallar

  // ---- tiempo real o acelerado
  const mostrarRitmo = () => {
    const real = reloj.velocidad === 1
    $('#ritmo').textContent = real ? `En vivo, ${hora.format(reloj.t)}` : `${RAPIDO} veces más rápido, ${hora.format(reloj.t)}`
    $('#cambiar').textContent = real ? `Acelerar ${RAPIDO} veces` : 'Ver a velocidad real'
  }
  $('#cambiar').addEventListener('click', () => {
    if (reloj.velocidad === 1) reloj.velocidad = RAPIDO
    else reloj.volverAAhora()
    if (elegido !== null) pedirCamino()
    mostrarRitmo()
  })

  const aviso = avisoAtraso(generado, hoy())
  $('#aviso').hidden = !aviso
  $('#aviso').textContent = aviso ?? ''

  // ---- con ?metricas en la dirección, cuánto cuesta dibujar
  const metricas = new URLSearchParams(location.search).has('metricas')
  let desde = 0, cuadros = 0, trabajo = 0
  function medir(ahora, ms) {
    cuadros++
    trabajo += ms
    if (ahora - desde < 500) return
    const { dibujos, triangulos, visibles, siluetas, densidad } = mundo.medidas()
    $('#metricas').hidden = false
    $('#metricas').textContent = [`${numero.format(cuadros * 1000 / (ahora - desde))} cuadros por segundo`, `${uno.format(trabajo / cuadros)} ms de procesador por cuadro`,
      `${dibujos} dibujos, ${numero.format(triangulos)} triángulos`, `${numero.format(visibles)} satélites a la vista, ${siluetas} cerca`, `densidad ${dos.format(densidad)}`].join('\n')
    desde = ahora
    cuadros = trabajo = 0
  }

  // ---- dibujar
  let antes = performance.now(), mezcla = 0, ultimoTexto = 0, ultimosNumeros = 0
  requestAnimationFrame(function cuadro(ahora) {
    requestAnimationFrame(cuadro)
    // al cambiar la velocidad no hay cuadros nuevos por un instante: se queda donde estaba
    const nueva = reloj.avanzar(Math.min(ahora - antes, 250))
    antes = ahora
    if (nueva !== null) mezcla = nueva
    const empieza = performance.now()
    mundo.dibujar(mezcla, direccionSol(new Date(reloj.t)), camino ? (reloj.t - camino.t) / 60000 : 0)
    if (metricas && con3D) medir(ahora, performance.now() - empieza)
    if (elegido !== null && Math.abs(reloj.t - pedidoCamino) > MINUTOS_CAMINO * 60000) pedirCamino()
    if (apuntado >= 0) {
      const [x, y] = mundo.enPantalla(apuntado)
      $('#etiqueta').style.transform = `translate(${x}px, ${y}px) translateY(-50%)`
    }
    if (ahora - ultimoTexto > 500) {
      ultimoTexto = ahora
      mostrarRitmo()
    }
    if (elegido !== null && ahora - ultimosNumeros > 100) {
      ultimosNumeros = ahora
      mostrarNumeros()
    }
  })
}

function fallar(error) {
  console.error(error)
  $('#ayuda').hidden = false
  $('#ayuda').textContent = 'No se pudo cargar el mundo 3D. Probá recargar la página o abrirla en otro navegador.'
}

empezar().catch(fallar)
