import { crearMundo } from './mundo.js'
import { coordenadas, enVivo, orbita, tramos } from './numeros.js'
import { direccionSol } from './orbitas.js'
import { crearReloj } from './reloj.js'
import { MODELOS } from './satelite.js'

const $ = selector => document.querySelector(selector)
const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const decimales = n => new Intl.NumberFormat('es-AR', { minimumFractionDigits: n, maximumFractionDigits: n })
const uno = decimales(1), dos = decimales(2), tres = decimales(3), cinco = decimales(5)
const RAPIDO = 60, MINUTOS_CAMINO = 8

async function empezar() {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
  const respuesta = await fetch('datos/flota.json')
  if (!respuesta.ok) throw new Error(`flota.json: ${respuesta.status}`)
  const { campos, filas } = await respuesta.json()
  const dato = (i, campo) => filas[i][campos.indexOf(campo)]

  const mundo = crearMundo($('#mundo'), filas.length, { chico: matchMedia('(max-width: 60rem)').matches, quieto })
  const trabajador = new Worker('build/trabajador.js', { type: 'module' })
  const reloj = crearReloj({
    pedirCuadro: (t, pedido) => trabajador.postMessage({ tipo: 'cuadro', t, pedido }),
    alCambiar: (a, b) => mundo.cuadros(a, b),
    velocidad: quieto ? 1 : RAPIDO,
  })
  trabajador.postMessage({ tipo: 'flota', campos, filas })
  reloj.reiniciar()

  // ---- elegir y seguir
  let elegido = null, camino = null, pedidoCamino = null, forma = null
  const pedirCamino = () => {
    pedidoCamino = reloj.t
    trabajador.postMessage({ tipo: 'camino', indice: elegido, t: reloj.t })
  }
  const elegir = i => {
    if (i === elegido) return
    elegido = i
    camino = null
    forma = orbita(filas[i], campos)
    mundo.seguir(i, dato(i, 'tipo'))
    mostrarForma()
    pedirCamino()
    pasarPorArriba(-1)
    $('#nombre').textContent = dato(i, 'nombre')
    $('#elegido').hidden = $('#numeros').hidden = false
    $('#ayuda').hidden = true
  }
  const soltar = () => {
    if (elegido === null) return
    elegido = null
    mundo.soltar()
    $('#elegido').hidden = $('#numeros').hidden = true
    $('#ayuda').hidden = false
  }
  mundo.alTocar = elegir

  // ---- los números: la forma de la órbita queda fija; lo demás corre en vivo
  const apretada = matchMedia('(max-width: 60rem), (max-height: 44rem)')
  const acomodar = () => { $('#numeros').open = !apretada.matches }
  apretada.addEventListener('change', acomodar)
  acomodar()
  function mostrarForma() {
    const masa = dato(elegido, 'masa_kg'), largo = dato(elegido, 'envergadura_m')
    const minutos = Math.floor(forma.periodoMin), segundos = Math.floor((forma.periodoMin % 1) * 60)
    $('#n-t').textContent = `${minutos} min ${segundos} s`
    $('#n-i').textContent = `${dos.format(forma.inclinacion)}°`
    $('#n-x').textContent = cinco.format(forma.excentricidad)
    $('#modelo').textContent = `Starlink ${MODELOS[dato(elegido, 'tipo')]?.nombre ?? ''}${masa ? `, ${numero.format(masa)} kg` : ''}${largo ? ` y ${numero.format(largo)} m de punta a punta` : ''}`
    $('#constantes').textContent = `μ = 398.600 km³/s², la gravedad de la Tierra. R = 6.378 km, su radio. a = ${numero.format(forma.a)} km, el radio medio de la órbita.${masa ? ` Esa energía es la de ${uno.format(masa * 398600.4418e6 / forma.a / 2 / 4.184e9)} toneladas de TNT.` : ''}`
  }
  function mostrarNumeros() {
    const { h, v, lat, lon } = enVivo(forma, mundo.posicion(elegido)), masa = dato(elegido, 'masa_kg')
    $('#vuelo').textContent = `Va a ${numero.format(v * 3600)} km/h, a ${numero.format(h)} km de altura`
    if (!$('#numeros').open) return
    $('#n-v').textContent = `${tres.format(v)} km/s`
    $('#n-h').textContent = `${uno.format(h)} km`
    $('#n-e').textContent = masa ? `${uno.format(masa * (v * 1000) ** 2 / 2 / 1e9)} GJ` : 'sin dato'
    $('#n-p').textContent = coordenadas(lat, lon)
    $('#aca').setAttribute('cx', lon)
    $('#aca').setAttribute('cy', -lat)
  }
  $('#volver').addEventListener('click', soltar)
  addEventListener('keydown', e => { if (e.key === 'Escape') soltar() })

  let apuntado = -1
  const pasarPorArriba = i => {
    if (i === elegido) i = -1
    apuntado = i
    $('#mundo').classList.toggle('sobre', i >= 0)
    $('#etiqueta').hidden = i < 0
    if (i >= 0) $('#etiqueta').textContent = dato(i, 'nombre')
  }
  mundo.alPasar = i => { if (i !== apuntado) pasarPorArriba(i) }

  trabajador.onmessage = ({ data }) => {
    if (data.tipo === 'cuadro') reloj.recibir(data)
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

  $('#ayuda').textContent = `${numero.format(filas.length)} satélites dando vueltas a la Tierra. Tocá uno para seguirlo.`

  // ---- dibujar
  let antes = performance.now(), mezcla = 0, ultimoTexto = 0, ultimosNumeros = 0
  requestAnimationFrame(function cuadro(ahora) {
    requestAnimationFrame(cuadro)
    // al cambiar la velocidad no hay cuadros nuevos por un instante: se queda donde estaba
    const nueva = reloj.avanzar(Math.min(ahora - antes, 250))
    antes = ahora
    if (nueva !== null) mezcla = nueva
    mundo.dibujar(mezcla, direccionSol(new Date(reloj.t)), camino ? (reloj.t - camino.t) / 60000 : 0)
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
  window.elegir = elegir; window.mundo = mundo // ayuda de prueba, se quita en la tarea 8
}

function fallar(error) {
  console.error(error)
  $('#ayuda').hidden = false
  $('#ayuda').textContent = 'No se pudo cargar el mundo 3D. Probá recargar la página o abrirla en otro navegador.'
}

empezar().catch(fallar)
