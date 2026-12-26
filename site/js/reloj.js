// El tiempo de la escena: puede ir más rápido que el real, frenarse o volver a ahora.
const PASO_REAL_MS = 2000

export function crearReloj(pedirCuadro, ahora = Date.now) {
  let velocidad = 60, t = ahora(), a = null, b = null, pedido = 0, pendiente = false

  const paso = () => Math.max(velocidad, 1) * PASO_REAL_MS
  const pedir = momento => { pendiente = true; pedirCuadro(momento, pedido) }

  function reiniciar() {
    pedido++ // lo que venga de antes ya no sirve
    a = b = null
    pedir(t)
  }

  return {
    reiniciar,
    get t() { return t },
    get velocidad() { return velocidad },
    set velocidad(valor) { velocidad = valor; reiniciar() },
    volverAAhora() { t = ahora(); velocidad = 1; reiniciar() },

    /** Llega un cuadro del trabajador. Devuelve true si cambió el par que se está mostrando. */
    recibir(cuadro) {
      if (cuadro.pedido !== pedido) return false
      pendiente = false
      if (!a) a = cuadro
      else if (!b) b = cuadro
      else { a = b; b = cuadro }
      if (!b || t >= b.t) pedir((b ?? a).t + paso())
      return Boolean(b)
    },

    /** Avanza el tiempo. Devuelve cuánto falta entre los dos cuadros, de 0 a 1, o null si todavía no hay. */
    avanzar(msReales) {
      if (!b) return null
      t += velocidad * msReales
      if (t >= b.t && !pendiente) pedir(b.t + paso())
      // si el cálculo se atrasa, el tiempo espera: mejor frenar que saltar
      if (t > b.t) t = b.t
      return (t - a.t) / (b.t - a.t)
    },
    get cuadros() { return [a, b] },
  }
}
