import { crearMundo } from './mundo.js'
import { direccionSol, velocidadKmh } from './orbitas.js'
import { crearReloj } from './reloj.js'

const $ = selector => document.querySelector(selector)
const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const RAPIDO = 60, MINUTOS_CAMINO = 8

async function empezar() {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
  const respuesta = await fetch('datos/flota.json')
  if (!respuesta.ok) throw new Error(`flota.json: ${respuesta.status}`)
  const { campos, filas } = await respuesta.json()
  const NOMBRE = campos.indexOf('nombre')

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
  let elegido = null, camino = null, pedidoCamino = null
  const pedirCamino = () => {
    pedidoCamino = reloj.t
    trabajador.postMessage({ tipo: 'camino', indice: elegido, t: reloj.t })
  }
  const elegir = i => {
    if (i === elegido) return
    elegido = i
    camino = null
    mundo.seguir(i)
    pedirCamino()
    pasarPorArriba(-1)
    $('#nombre').textContent = filas[i][NOMBRE]
    $('#elegido').hidden = false
    $('#ayuda').hidden = true
  }
  const soltar = () => {
    if (elegido === null) return
    elegido = null
    mundo.soltar()
    $('#elegido').hidden = true
    $('#ayuda').hidden = false
  }
  mundo.alTocar = elegir
  $('#volver').addEventListener('click', soltar)
  addEventListener('keydown', e => { if (e.key === 'Escape') soltar() })

  let apuntado = -1
  const pasarPorArriba = i => {
    if (i === elegido) i = -1
    apuntado = i
    $('#mundo').classList.toggle('sobre', i >= 0)
    $('#etiqueta').hidden = i < 0
    if (i >= 0) $('#etiqueta').textContent = filas[i][NOMBRE]
  }
  mundo.alPasar = i => { if (i !== apuntado) pasarPorArriba(i) }

  trabajador.onmessage = ({ data }) => {
    if (data.tipo === 'cuadro') reloj.recibir(data)
    if (data.tipo === 'camino' && data.indice === elegido) { camino = data; mundo.trazarCamino(data) }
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
  let antes = performance.now(), mezcla = 0, ultimoTexto = 0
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
      if (elegido !== null) {
        const altura = mundo.alturaKm(elegido)
        $('#vuelo').textContent = `Va a ${numero.format(velocidadKmh(altura))} km/h, a ${numero.format(altura)} km de altura`
      }
    }
  })
  window.mundo = mundo // ayuda de prueba, se quita en la tarea 8
}

function fallar(error) {
  console.error(error)
  $('#ayuda').hidden = false
  $('#ayuda').textContent = 'No se pudo cargar el mundo 3D. Probá recargar la página o abrirla en otro navegador.'
}

empezar().catch(fallar)
