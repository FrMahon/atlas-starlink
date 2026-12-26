// Los tres modelos de Starlink, con las medidas publicadas (en metros).
// Los detalles chicos son aproximados: SpaceX no publica planos. El tamaño en la escena está exagerado.
// Ejes: x al costado, y hacia arriba (lejos de la Tierra), z hacia atrás.
import * as THREE from 'three'

const METRO = .00115 // cuánto mide un metro del modelo en la escena

export const MODELOS = {
  v1: { nombre: 'V1.5', cuerpo: [1.4, .2, 2.8], panel: [2.8, 8.1], alas: false, antenas: 4, platos: 2, largo: 9 },
  v2: { nombre: 'V2 Mini', cuerpo: [4.1, .3, 2.7], panel: [4.1, 12.6], alas: true, antenas: 5, platos: 3, largo: 29 },
  v3: { nombre: 'V3', cuerpo: [8.1, .3, 3.6], panel: [5.4, 25.8], alas: true, antenas: 6, platos: 4, largo: 60 },
}

/** GCAT junta en v1 a los V1 originales, de 260 kg, y a los V1.5, que pesan 290 o más. */
export const nombreModelo = (tipo, masa) => tipo === 'v1' && masa && masa < 280 ? 'V1' : MODELOS[tipo]?.nombre ?? ''

function lienzo(ancho, alto, dibujar) {
  const tela = Object.assign(document.createElement('canvas'), { width: ancho, height: alto })
  dibujar(tela.getContext('2d'), ancho, alto)
  const textura = new THREE.CanvasTexture(tela)
  textura.colorSpace = THREE.SRGBColorSpace
  textura.anisotropy = 8
  return textura
}

/** Un tramo del panel solar: celdas azul casi negro, con sus contactos plateados. */
const celdas = () => lienzo(1024, 384, (c, ancho, alto) => {
  c.fillStyle = '#66718a'
  c.fillRect(0, 0, ancho, alto)
  const columnas = 16, filas = 6, w = ancho / columnas, h = alto / filas
  for (let x = 0; x < columnas; x++) {
    for (let y = 0; y < filas; y++) {
      const t = Math.sin(x * 12.9 + y * 78.2) * .5 + .5
      c.fillStyle = `rgb(${12 + t * 8} ${20 + t * 13} ${46 + t * 24})`
      c.fillRect(x * w + 2, y * h + 2, w - 4, h - 4)
      c.fillStyle = '#8f9cb855'
      for (let i = 1; i < 4; i++) c.fillRect(x * w + i * w / 4, y * h + 2, 1.5, h - 4)
    }
  }
})

/** La cara de arriba del cuerpo: chapas atornilladas, radiadores y aislante. */
const chapas = () => lienzo(1024, 1024, (c, ancho, alto) => {
  c.fillStyle = '#9ba1aa'
  c.fillRect(0, 0, ancho, alto)
  const zonas = [[0, 0, .34, .5, '#b3b8bf'], [.34, 0, .33, .3, '#7d838c'], [.67, 0, .33, .5, '#aeb3bb'], [.34, .3, .33, .4, '#c4a56a'],
    [0, .5, .34, .5, '#868c95'], [.67, .5, .33, .5, '#a5abb4'], [.34, .7, .33, .3, '#b9bec5']]
  for (const [x, y, w, h, color] of zonas) {
    c.fillStyle = color
    c.fillRect(x * ancho + 4, y * alto + 4, w * ancho - 8, h * alto - 8)
    c.fillStyle = '#4b515a'
    for (let i = 0; i <= 6; i++) {
      for (const [px, py] of [[x + w * i / 6, y + .012], [x + w * i / 6, y + h - .012]]) c.fillRect(px * ancho - 2, py * alto - 2, 4, 4)
    }
  }
  c.strokeStyle = '#5a606a'
  c.lineWidth = 3
  for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(0, i * alto / 8); c.lineTo(ancho, i * alto / 8); c.stroke() }
})

/** Antena plana: cientos de elementos en panal. */
const panal = () => lienzo(512, 512, (c, ancho, alto) => {
  c.fillStyle = '#d3d6da'
  c.fillRect(0, 0, ancho, alto)
  c.fillStyle = '#b4b9c0'
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    c.beginPath()
    c.arc((x + (y % 2) / 2 + .25) * ancho / 24, (y + .5) * alto / 24, 6.5, 0, 7)
    c.fill()
  }
  c.strokeStyle = '#8d939c'
  c.lineWidth = 8
  c.strokeRect(0, 0, ancho, alto)
})

let materiales = null
function crearMateriales() {
  const metal = (color, metalness = .75, roughness = .35, mas = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...mas })
  return {
    celda: new THREE.MeshPhysicalMaterial({ map: celdas(), metalness: .2, roughness: .45, clearcoat: .35, clearcoatRoughness: .3 }),
    dorso: metal('#8f959e', .3, .6),
    marco: metal('#c8ced8', .9, .28),
    arriba: metal('#ffffff', .6, .42, { map: chapas() }),
    borde: metal('#868d97', .8, .35),
    antena: metal('#ffffff', .35, .3, { map: panal() }),
    blanco: metal('#e9ebee', .1, .55),
    oscuro: metal('#23272e', .6, .4),
    dorado: metal('#c89b4b', .95, .3),
    vidrio: new THREE.MeshPhysicalMaterial({ color: '#0a1220', metalness: .2, roughness: .05, clearcoat: 1 }),
  }
}

/** Ala plegable: tramos unidos por bisagras, apenas en zigzag como quedan al desplegarse. Crece hacia +y, mira hacia +z. */
function crearAla([ancho, largo]) {
  const m = materiales, ala = new THREE.Group(), tramos = Math.round(largo / 1.05), alto = largo / tramos
  const caras = [m.marco, m.marco, m.marco, m.marco, m.celda, m.dorso]
  const lamina = new THREE.BoxGeometry(ancho, alto * .965, .025), bisagra = new THREE.CylinderGeometry(.022, .022, ancho * .96, 8).rotateZ(Math.PI / 2)
  for (let i = 0; i < tramos; i++) {
    const tramo = new THREE.Mesh(lamina, caras)
    tramo.position.y = (i + .5) * alto
    tramo.rotation.x = (i % 2 ? 1 : -1) * .02
    const union = new THREE.Mesh(bisagra, m.borde)
    union.position.y = i * alto
    ala.add(tramo, union)
  }
  for (const lado of [-1, 1]) { // tensores que mantienen el ala estirada
    const tensor = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, largo, 6), m.marco)
    tensor.position.set(lado * ancho * .36, largo / 2, -.07)
    ala.add(tensor)
  }
  return ala
}

function crearCuerpo({ cuerpo: [ancho, alto, fondo], antenas, platos }) {
  const m = materiales, cuerpo = new THREE.Group()
  const poner = (geometria, material, x, y, z, giroX = 0, giroZ = 0) => {
    const pieza = new THREE.Mesh(geometria, material)
    pieza.position.set(x, y, z)
    pieza.rotation.set(giroX, 0, giroZ)
    cuerpo.add(pieza)
    return pieza
  }
  poner(new THREE.BoxGeometry(ancho, alto * .6, fondo), [m.borde, m.borde, m.arriba, m.borde, m.borde, m.borde], 0, 0, 0)
  for (const lado of [-1, 1]) {
    poner(new THREE.BoxGeometry(ancho + .06, alto * .75, .05), m.marco, 0, 0, lado * fondo / 2)
    poner(new THREE.BoxGeometry(.05, alto * .75, fondo + .06), m.marco, lado * ancho / 2, 0, 0)
  }
  // abajo, mirando a la Tierra: antenas planas para los usuarios y platos para las estaciones
  const alargado = ancho > fondo, largo = Math.max(ancho, fondo), corto = Math.min(ancho, fondo)
  const zona = largo * .74, columnas = Math.ceil(antenas / 2), paso = zona / columnas, lado = Math.min(paso, corto / 2) * .92
  for (let i = 0; i < antenas; i++) {
    const a = -largo / 2 + .1 + (Math.floor(i / 2) + .5) * paso, b = (i % 2 ? 1 : -1) * corto * .245 * (i === antenas - 1 && antenas % 2 ? 0 : 1)
    poner(new THREE.BoxGeometry(lado, .07, lado), m.antena, alargado ? a : b, -alto * .3 - .035, alargado ? b : a)
  }
  const curva = Array.from({ length: 9 }, (_, i) => new THREE.Vector2(.04 + i / 8 * .27, (i / 8) ** 2 * .13))
  const plato = new THREE.LatheGeometry(curva, 28), pie = new THREE.CylinderGeometry(.045, .06, .24, 12), foco = new THREE.SphereGeometry(.035, 12, 8)
  plato.scale(1, -1, 1)
  m.blanco.side = THREE.DoubleSide
  for (let i = 0; i < platos; i++) {
    const a = largo / 2 - .38, b = (i - (platos - 1) / 2) * corto / platos, [x, z] = alargado ? [a, b] : [b, a]
    poner(pie, m.borde, x, -alto * .3 - .1, z)
    poner(plato, m.blanco, x, -alto * .3 - .2, z, .25, -.2)
    poner(foco, m.oscuro, x + .03, -alto * .3 - .46, z - .05)
  }
  // arriba: enlaces láser, rastreadores de estrellas, baterías y el motor de plasma
  const y = alto * .3
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1]]) {
    const x = sx * (ancho / 2 - .24), z = sz * (fondo / 2 - .26)
    poner(new THREE.CylinderGeometry(.13, .15, .16, 20), m.blanco, x, y + .08, z)
    poner(new THREE.SphereGeometry(.12, 20, 12, 0, 7, 0, Math.PI / 2), m.vidrio, x, y + .16, z)
  }
  for (const s of [-1, 1]) {
    poner(new THREE.CylinderGeometry(.1, .055, .26, 16, 1, true), m.oscuro, s * .17, y + .14, -fondo * .12, .5, s * .4)
    poner(new THREE.BoxGeometry(ancho * .2, .12, fondo * .24), m.oscuro, s * ancho * .2, y + .06, fondo * .12)
  }
  poner(new THREE.BoxGeometry(ancho * .16, .1, fondo * .16), m.dorado, 0, y + .05, fondo * .3)
  poner(new THREE.CylinderGeometry(.14, .16, .2, 24), m.marco, 0, 0, fondo / 2 + .12, Math.PI / 2)
  poner(new THREE.TorusGeometry(.085, .025, 10, 28), m.dorado, 0, 0, fondo / 2 + .23)
  poner(new THREE.CylinderGeometry(.018, .018, .1, 8), m.blanco, .16, .05, fondo / 2 + .2, Math.PI / 2)
  return cuerpo
}

export function crearSatelite(tipo) {
  materiales ??= crearMateriales()
  const modelo = MODELOS[tipo] ?? MODELOS.v2
  const { cuerpo: [ancho, alto, fondo], panel, alas } = modelo
  const satelite = new THREE.Group(), giratorios = []
  satelite.add(crearCuerpo(modelo))
  if (alas) {
    // dos alas en línea, una a cada costado; giran sobre su eje para mirar al sol
    for (const lado of [-1, 1]) {
      const eje = new THREE.Group(), ala = crearAla(panel)
      const brazo = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .5, 12).rotateZ(Math.PI / 2), materiales.marco)
      ala.rotation.z = -lado * Math.PI / 2
      ala.position.x = lado * .4
      brazo.position.x = lado * .2
      eje.position.x = lado * ancho / 2
      eje.add(ala, brazo)
      satelite.add(eje)
      giratorios.push(eje)
    }
  } else {
    // una sola ala parada, como la aleta de un tiburón
    const eje = new THREE.Group(), ala = crearAla(panel)
    ala.position.y = .3
    eje.add(ala, new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .6, 12), materiales.marco))
    eje.position.set(0, alto / 2, fondo / 2 - .2)
    satelite.add(eje)
    giratorios.push(eje)
  }
  satelite.scale.setScalar(METRO)
  satelite.userData = {
    radio: (alas ? modelo.largo / 2 : 7) * METRO,
    /** sol: hacia dónde está, en los ejes del satélite. */
    mirarAlSol(sol) {
      for (const eje of giratorios) {
        if (alas) eje.rotation.x = Math.atan2(-sol.y, sol.z)
        else eje.rotation.y = Math.atan2(sol.x, sol.z)
      }
    },
  }
  return satelite
}
