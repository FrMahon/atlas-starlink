// Corre aparte para que calcular miles de órbitas no trabe la pantalla.
import { aSatrec, calcular, camino, masCercano, proximaPasada } from './orbitas.js'

let satrecs = []

onmessage = ({ data }) => {
  if (data.tipo === 'flota') {
    satrecs = data.filas.map(fila => aSatrec(fila, data.campos))
  } else if (data.tipo === 'cuadro') {
    const posiciones = new Float32Array(satrecs.length * 3)
    const luz = new Float32Array(satrecs.length)
    calcular(satrecs, new Date(data.t), posiciones, luz)
    postMessage({ tipo: 'cuadro', pedido: data.pedido, t: data.t, posiciones, luz }, [posiciones.buffer, luz.buffer])
  } else if (data.tipo === 'camino') {
    const { puntos, desde } = camino(satrecs[data.indice], new Date(data.t))
    postMessage({ tipo: 'camino', indice: data.indice, t: data.t, puntos, desde })
  } else if (data.tipo === 'cercano') {
    postMessage({ tipo: 'cercano', resultado: masCercano(satrecs, new Date(data.t), data.lat, data.lon) })
  } else if (data.tipo === 'pasada') {
    postMessage({ ...data, resultado: proximaPasada(satrecs[data.indice], new Date(data.t), data.lat, data.lon, data.dias) })
  }
}
