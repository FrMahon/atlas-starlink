import { crearMundo, TIPO } from './mundo.js'
import { direccionSol } from './orbitas.js'
import { crearReloj } from './reloj.js'

const $ = selector => document.querySelector(selector)
const numero = new Intl.NumberFormat('es-AR')
const fechaHora = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
const respuesta = await fetch('datos/flota.json')
const flota = await respuesta.json()

const trabajador = new Worker('build/trabajador.js', { type: 'module' })
trabajador.postMessage({ tipo: 'flota', campos: flota.campos, filas: flota.filas })

const mundo = crearMundo($('#mundo'), flota.filas.length, { chico: matchMedia('(max-width: 60rem)').matches, quieto })
const reloj = crearReloj((t, pedido) => trabajador.postMessage({ tipo: 'cuadro', t, pedido }))

trabajador.onmessage = ({ data }) => {
  if (data.tipo === 'cuadro' && reloj.recibir(data)) mundo.cuadros(...reloj.cuadros)
}

const elegirVelocidad = valor => { $(`[name=velocidad][value="${valor}"]`).checked = true }
document.querySelectorAll('[name=velocidad]').forEach(radio =>
  radio.addEventListener('change', () => { reloj.velocidad = Number(radio.value) }))
$('#ahora').addEventListener('click', () => { reloj.volverAAhora(); elegirVelocidad(1) })
if (quieto) { reloj.velocidad = 1; elegirVelocidad(1) } else reloj.reiniciar()

const angosta = matchMedia('(max-width: 60rem)')
const encuadrar = () => angosta.matches ? mundo.encuadrar(0, .06) : mundo.encuadrar(.17, 0)
angosta.addEventListener('change', encuadrar)
encuadrar()

mundo.alTocar = i => { mundo.marcar([[i, TIPO.tuyo]]); mundo.seguir(i) }
$('#cuantos').textContent = `Hay ${numero.format(flota.filas.length)} dando vueltas a la Tierra. Uno te está pasando cerca ahora mismo.`

let antes = performance.now()
function cuadro(ahora) {
  const mezcla = reloj.avanzar(Math.min(ahora - antes, 250))
  antes = ahora
  mundo.dibujar(mezcla ?? 0, direccionSol(new Date(reloj.t)))
  const texto = fechaHora.format(reloj.t)
  if ($('#reloj').value !== texto) $('#reloj').value = texto
  requestAnimationFrame(cuadro)
}
requestAnimationFrame(cuadro)

// para probar desde la consola
window.mundo = mundo
