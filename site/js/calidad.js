// La nitidez se ajusta sola: si los cuadros llegan tarde se dibuja con menos píxeles, y se vuelve atrás si no era eso.
// Mira cada cuánto llegan los cuadros porque el reloj de la placa de video no está en todos los navegadores.
const TANDA_MS = 1000, LENTO_MS = 20 // menos de 50 cuadros por segundo
const TRABA_MS = 250 // lo que pasa de esto es una pestaña dormida
const ACOMODO = 10 // los primeros cuadros después de un cambio arman las imágenes de nuevo: no cuentan
const ESPERA_MS = 60_000 // cuánto se espera para insistir con algo que salió mal; cada vez, el doble

export function crearCalidad(minima) {
  let escala = 1, suma = 0, cuadros = [], saltear = 0, lentas = 0
  let desde = null // recién agrandó: la escala a la que vuelve si no llega
  let partida = null // cuánto tardaba antes de empezar a achicar
  let techo = Infinity // la escala más baja que no anduvo: no se vuelve a probar hasta que pase la espera
  let inutil = false // achicar no ayudó: el freno es otro
  let falta = 0, espera = ESPERA_MS

  function cambiar(a) { escala = a; saltear = ACOMODO; lentas = 0 }
  const esperar = () => { falta = espera; espera *= 2 }

  function decidir(media) {
    if (falta <= 0) { techo = Infinity; inutil = false }
    const lenta = media > LENTO_MS, vuelta = desde
    desde = null
    if (vuelta && lenta) {
      techo = escala
      esperar()
      return cambiar(vuelta)
    }
    if (!lenta) {
      lentas = 0
      partida = null
      const mayor = Math.min(1, escala * 1.25)
      if (escala < 1 && mayor < techo) { desde = escala; cambiar(mayor) }
    } else if (++lentas > 1 && !inutil) {
      if (escala > minima) {
        partida ??= media
        techo = escala
        falta = Math.max(falta, ESPERA_MS)
        cambiar(Math.max(minima, escala * Math.min(Math.max(Math.sqrt(16 / media), .6), .85)))
      } else if (partida && media > partida * .9) { // recién acá se sabe: la memoria de la placa tarda en acomodarse
        partida = null
        techo = Infinity
        inutil = true
        esperar()
        cambiar(1)
      }
    }
  }

  return {
    get escala() { return escala },
    /** Cuánto pasó desde el cuadro anterior. */
    medir(ms) {
      if (saltear) return void saltear--
      cuadros.push(Math.min(ms, TRABA_MS))
      suma += cuadros.at(-1)
      if (suma < TANDA_MS) return
      // sin contar los peores: unas pocas trabas son fotos que llegan, no falta de placa
      const buenos = cuadros.sort((a, b) => a - b).slice(0, Math.ceil(cuadros.length * .9))
      falta -= suma
      suma = 0
      cuadros = []
      decidir(buenos.reduce((total, ms) => total + ms) / buenos.length)
    },
  }
}
