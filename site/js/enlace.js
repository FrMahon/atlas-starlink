// El link para compartir: ?norad=44714&lanzamiento=2019-074&nombre=Pepe. Lo que llega de afuera se valida acá.
const LARGO = 30

/** Una sola línea, corta y sin caracteres invisibles que den vuelta el texto. */
export function limpiarNombre(texto) {
  const limpio = String(texto).replace(/\s+/g, ' ').replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').trim()
  return [...limpio].slice(0, LARGO).join('').trim()
}

export const armar = ({ norad, lanzamiento, nombre }) => `?${new URLSearchParams({ norad, lanzamiento, nombre })}`

export function leer(search) {
  const datos = new URLSearchParams(search)
  const norad = datos.get('norad') ?? '', lanzamiento = datos.get('lanzamiento') ?? ''
  if (!/^[1-9]\d{0,8}$/.test(norad) || !/^\d{4}-\d{3}$/.test(lanzamiento)) return null
  return { norad: Number(norad), lanzamiento, nombre: limpiarNombre(datos.get('nombre') ?? '') }
}
