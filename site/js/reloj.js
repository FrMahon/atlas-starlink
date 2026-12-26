// El tiempo de la escena: real o acelerado. Pide los cuadros por adelantado para no frenarse nunca.
const PASO_REAL_MS = 2000

export function crearReloj({ pedirCuadro, alCambiar, ahora = Date.now, velocidad = 60 }) {
  let t = ahora(), a = null, b = null, siguiente = null, pedido = 0

  const paso = () => velocidad * PASO_REAL_MS

  function reiniciar() {
    pedido++ // lo que venga de antes ya no sirve
    a = b = siguiente = null
    pedirCuadro(t, pedido)
  }

  function rotar() {
    [a, b, siguiente] = [b, siguiente, null]
    alCambiar(a, b)
    pedirCuadro(b.t + paso(), pedido)
  }

  return {
    reiniciar,
    get t() { return t },
    get velocidad() { return velocidad },
    set velocidad(valor) { velocidad = valor; reiniciar() },
    volverAAhora() { t = ahora(); velocidad = 1; reiniciar() },

    /** Llega un cuadro del trabajador. */
    recibir(cuadro) {
      if (cuadro.pedido !== pedido) return
      if (!a) { a = cuadro; pedirCuadro(a.t + paso(), pedido) }
      else if (!b) { b = cuadro; alCambiar(a, b); pedirCuadro(b.t + paso(), pedido) }
      else siguiente = cuadro
    },

    /** Avanza el tiempo. Devuelve cuánto va entre los dos cuadros, de 0 a 1, o null si todavía no hay. */
    avanzar(msReales) {
      const enVivo = velocidad === 1
      if (enVivo) t = ahora()
      if (!b) return null
      if (!enVivo) t += velocidad * msReales
      if (t >= b.t && siguiente) rotar()
      if (enVivo && t > b.t + paso()) { // la pestaña estuvo dormida: se vuelve a pedir desde el presente
        reiniciar()
        return null
      }
      if (t > b.t) t = b.t // el cálculo se atrasó: mejor esperar que saltar
      return (t - a.t) / (b.t - a.t)
    },
  }
}
