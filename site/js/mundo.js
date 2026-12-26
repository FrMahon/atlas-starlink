// La escena: la Tierra con la luz del momento, la flota con sus estelas y las dos cámaras.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { lugar } from './orbitas.js'

const ROSA = '#ff5c7c'
const ESTELA_LEJOS_MS = 16_000, ESTELA_CERCA_MS = 45_000 // cuánto de lo recorrido muestra cada estela
const vec = (lat, lon) => new THREE.Vector3(...lugar(lat, lon))
const suavizar = k => k * k * k * (k * (k * 6 - 15) + 10)

const VERTICE_TIERRA = /* glsl */ `
  varying vec2 vUv; varying vec3 vMundo;
  void main() { vUv = uv; vMundo = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`

const FRAGMENTO_TIERRA = /* glsl */ `
  uniform sampler2D dia, noche; uniform vec3 sol; varying vec2 vUv; varying vec3 vMundo;
  void main() {
    vec3 n = normalize(vMundo), mira = normalize(cameraPosition - vMundo);
    float alto = dot(n, sol);                       // 1: mediodía, 0: horizonte, -1: medianoche
    vec3 d = texture2D(dia, vUv).rgb;
    float agua = smoothstep(.05, .1, d.b - d.r);
    float brillo = pow(max(dot(reflect(-sol, n), mira), 0.), 42.) * agua * smoothstep(0., .3, alto);
    vec3 suelo = d * 1.2 * (.08 + 1.2 * max(alto, 0.)) + brillo * vec3(1., .82, .6) * .55;
    vec3 luces = texture2D(noche, vUv).rgb;
    float ciudad = smoothstep(.05, .7, max(luces.r, luces.g));
    vec3 deNoche = vec3(.002, .004, .012) + d * vec3(.012, .02, .045) + ciudad * vec3(1.4, .9, .48);
    vec3 color = mix(deNoche, suelo, smoothstep(-.1, .2, alto));
    // el aire se ve de canto: azul de día, cobrizo donde está amaneciendo o anocheciendo
    float canto = pow(1. - max(dot(n, mira), 0.), 4.);
    vec3 aire = mix(vec3(.95, .4, .2), vec3(.28, .55, 1.), smoothstep(-.06, .16, alto));
    gl_FragColor = vec4(color + aire * canto * smoothstep(-.18, .25, alto) * .8, 1.);
    #include <colorspace_fragment>
  }`

const FRAGMENTO_AIRE = /* glsl */ `
  uniform vec3 sol; varying vec3 vMundo;
  void main() {
    vec3 n = normalize(vMundo);
    float borde = pow(max(-dot(n, normalize(cameraPosition - vMundo)), 0.), 3.2);
    float claro = smoothstep(-.3, .35, dot(n, sol));
    gl_FragColor = vec4(mix(vec3(.9, .38, .22), vec3(.28, .55, 1.), claro), borde * claro * 2.2);
    #include <colorspace_fragment>
  }`

// Entre dos cuadros se avanza por el arco, no por la recta: así la altura no sube y baja.
const EN_ORBITA = /* glsl */ `
  vec3 enOrbita(vec3 a, vec3 b, float k) {
    vec3 p = mix(a, b, k);
    return dot(p, p) < .5 ? vec3(0.) : normalize(p) * mix(length(a), length(b), k);
  }`

const VERTICE_FLOTA = /* glsl */ `
  attribute vec3 posB; attribute float luz; attribute float elegido;
  uniform float mezcla, escala, aparecer; varying vec4 vColor; varying float vElegido;
  ${EN_ORBITA}
  void main() {
    vec4 p = modelViewMatrix * vec4(enOrbita(position, posB, mezcla), 1.);
    gl_Position = projectionMatrix * p;
    vElegido = elegido;
    vColor = mix(vec4(.3, .4, .8, .3), vec4(.88, .94, 1., 1.), luz);
    vColor.a *= aparecer;
    float tam = 3.2 * clamp(2.4 / -p.z, .75, 2.6);
    // de lejos, el elegido lleva un aro; de cerca lo reemplaza el modelo
    if (elegido > .5) { vColor = vec4(1., .11, .2, smoothstep(.25, .7, -p.z)); tam = 17.; }
    gl_PointSize = escala * tam;
  }`

const FRAGMENTO_FLOTA = /* glsl */ `
  varying vec4 vColor; varying float vElegido;
  void main() {
    float r = length(gl_PointCoord - .5) * 2.;
    float a = smoothstep(.62, .3, r) + .28 * pow(max(1. - r, 0.), 2.);  // núcleo y resplandor
    if (vElegido > .5) a = max(smoothstep(.36, .28, r), smoothstep(.8, .86, r) * smoothstep(1., .94, r));
    gl_FragColor = vec4(vColor.rgb, vColor.a * min(a, 1.));
    #include <colorspace_fragment>
  }`

const VERTICE_ESTELA = /* glsl */ `
  attribute vec3 posA, posB; attribute float luz; attribute float elegido;
  uniform float mezcla, cola, aparecer; varying vec4 vColor;
  ${EN_ORBITA}
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(enOrbita(posA, posB, mezcla - position.x * cola), 1.);
    float a = (1. - position.x) * mix(.08, .34, luz) * aparecer;
    vColor = vec4(mix(vec3(.35, .5, .95), vec3(.7, .84, 1.), luz), elegido > .5 ? 0. : a);
  }`

const FRAGMENTO_COLOR = /* glsl */ `
  varying vec4 vColor;
  void main() { gl_FragColor = vColor;
    #include <colorspace_fragment>
  }`

const VERTICE_CAMINO = /* glsl */ `
  attribute float minuto; uniform float ahora; varying vec4 vColor;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    float m = minuto - ahora;
    vColor = vec4(1., .11, .2, m > 0. ? mix(.95, .04, clamp(m / 80., 0., 1.)) : .5 * smoothstep(-10., 0., m));
  }`

function crearCielo() {
  const cielo = new THREE.Group()
  const n = 1600, puntos = new Float32Array(n * 3), colores = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    new THREE.Vector3().randomDirection().multiplyScalar(40).toArray(puntos, i * 3)
    const brillo = .12 + .6 * Math.random() ** 5
    colores.set([brillo * .9, brillo * .95, brillo], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(puntos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colores, 3))
  cielo.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false })))
  return cielo
}

function crearSol() {
  const lienzo = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
  const pincel = lienzo.getContext('2d')
  const degrade = pincel.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [punto, color] of [[0, '#fff'], [.07, '#fffaf0'], [.11, '#ffe9c466'], [.35, '#ffd9a018'], [1, '#ffd9a000']]) degrade.addColorStop(punto, color)
  pincel.fillStyle = degrade
  pincel.fillRect(0, 0, 256, 256)
  const material = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(lienzo), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const sprite = new THREE.Sprite(material)
  sprite.scale.setScalar(9)
  return sprite
}

/** Un Starlink simplificado: cuerpo chato y un panel solar largo. No está a escala. */
function crearModelo() {
  const lienzo = Object.assign(document.createElement('canvas'), { width: 256, height: 1024 })
  const pincel = lienzo.getContext('2d')
  pincel.fillStyle = '#b9c4da'
  pincel.fillRect(0, 0, 256, 1024)
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 8; x++) {
      pincel.fillStyle = (x + y * 3) % 5 ? '#20376f' : '#294384'
      pincel.fillRect(x * 32 + 1, y * 32 + (y % 8 ? 1 : 5), 30, y % 8 ? 30 : 26)
    }
  }
  const celdas = new THREE.CanvasTexture(lienzo)
  celdas.colorSpace = THREE.SRGBColorSpace
  celdas.anisotropy = 8

  const modelo = new THREE.Group()
  const caja = (medidas, posicion, material) => {
    const pieza = new THREE.Mesh(new THREE.BoxGeometry(...medidas), new THREE.MeshStandardMaterial(material))
    pieza.position.set(...posicion)
    modelo.add(pieza)
  }
  caja([.0044, .0005, .009], [0, 0, 0], { color: '#eef1f6', metalness: .3, roughness: .45 })
  caja([.0004, .002, .0004], [0, .001, .0036], { color: '#c9d0dc', metalness: .5, roughness: .4 })
  caja([.0042, .0168, .00014], [0, .0102, .0036], { map: celdas, metalness: .35, roughness: .35, emissive: '#101c3c' })
  modelo.visible = false
  return modelo
}

export function crearMundo(canvas, cantidad, { chico = false, quieto = false } = {}) {
  const pintor = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  pintor.setPixelRatio(Math.min(devicePixelRatio, 2))
  pintor.setClearColor('#03050f')
  const escena = new THREE.Scene()
  const camara = new THREE.PerspectiveCamera(40, 1, .004, 90)

  // ---- Tierra, sol y estrellas
  const sol = { value: new THREE.Vector3(1, 0, 0) }
  const cargador = new THREE.TextureLoader()
  const textura = nombre => {
    const t = cargador.load(`img/${nombre}-${chico ? 'chica' : 'grande'}.webp`)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return { value: t }
  }
  escena.add(new THREE.Mesh(
    new THREE.SphereGeometry(1, 160, 80),
    new THREE.ShaderMaterial({ vertexShader: VERTICE_TIERRA, fragmentShader: FRAGMENTO_TIERRA, uniforms: { dia: textura('dia'), noche: textura('noche'), sol } }),
  ))
  escena.add(new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 96, 48),
    new THREE.ShaderMaterial({ vertexShader: VERTICE_TIERRA, fragmentShader: FRAGMENTO_AIRE, uniforms: { sol }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  ))
  const cielo = crearCielo(), astro = crearSol(), luzSol = new THREE.DirectionalLight('#fff4e0', 3.4)
  escena.add(cielo, astro, luzSol, new THREE.AmbientLight('#7f9ad8', .5))

  // ---- Flota: un punto y una estela por satélite
  const comunes = { mezcla: { value: 0 }, cola: { value: 0 }, escala: { value: 1 }, aparecer: { value: quieto ? 1 : 0 } }
  const a = new Float32Array(cantidad * 3), b = new Float32Array(cantidad * 3)
  const luz = new Float32Array(cantidad), elegido = new Float32Array(cantidad)
  const puntos = new THREE.BufferGeometry(), estelas = new THREE.InstancedBufferGeometry()
  estelas.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0]), 3))
  estelas.instanceCount = cantidad
  const atributos = []
  for (const [enPuntos, enEstelas, datos, ancho] of [['position', 'posA', a, 3], ['posB', 'posB', b, 3], ['luz', 'luz', luz, 1], ['elegido', 'elegido', elegido, 1]]) {
    const uno = new THREE.BufferAttribute(datos, ancho), otro = new THREE.InstancedBufferAttribute(datos, ancho)
    puntos.setAttribute(enPuntos, uno)
    estelas.setAttribute(enEstelas, otro)
    atributos.push(uno, otro)
  }
  const material = (vertexShader, fragmentShader, uniforms = comunes) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false })
  const flota = new THREE.Points(puntos, material(VERTICE_FLOTA, FRAGMENTO_FLOTA))
  const cometas = new THREE.LineSegments(estelas, material(VERTICE_ESTELA, FRAGMENTO_COLOR))
  const camino = new THREE.Line(new THREE.BufferGeometry(), material(VERTICE_CAMINO, FRAGMENTO_COLOR, { ahora: { value: 0 } }))
  const modelo = crearModelo()
  camino.visible = false
  for (const objeto of [flota, cometas, camino]) objeto.frustumCulled = false
  escena.add(cometas, camino, flota, modelo)

  // ---- El hilo entre la casa y el satélite
  const hilo = new THREE.Mesh(new THREE.CylinderGeometry(.0009, .0009, 1, 6).translate(0, .5, 0), new THREE.MeshBasicMaterial({ color: ROSA, transparent: true, opacity: .85 }))
  const casa = new THREE.Mesh(new THREE.RingGeometry(.006, .009, 40), new THREE.MeshBasicMaterial({ color: ROSA, side: THREE.DoubleSide }))
  hilo.visible = casa.visible = false
  escena.add(hilo, casa)

  // ---- Dos cámaras: una gira alrededor de la Tierra; la otra, alrededor del satélite elegido.
  // Cada una tiene sus controles; la que se ve pasa de una a la otra.
  const lejana = new THREE.PerspectiveCamera(), cercana = new THREE.PerspectiveCamera()
  const controlar = (cual, opciones) => Object.assign(new OrbitControls(cual, canvas), { enableDamping: true, dampingFactor: .06, enablePan: false, rotateSpeed: .55 }, opciones)
  lejana.position.copy(vec(-18, -50)).multiplyScalar(quieto ? 3.4 : 6.5)
  cercana.position.set(.075, .05, .085)
  const giroLejano = controlar(lejana, { minDistance: 1.35, maxDistance: 8 })
  const giroCercano = controlar(cercana, { minDistance: .035, maxDistance: .9, maxPolarAngle: 1.45, enabled: false })

  let duracionPar = 1, cercania = 0 // cercanía: 0 mirando la Tierra, 1 pegado a un satélite
  let seguido = null, atado = null, pase = null, entrada = quieto ? null : performance.now()
  let alTocar = () => {}, alPasar = () => {}
  const p = new THREE.Vector3(), q = new THREE.Vector3(), base = new THREE.Matrix4(), marco = new THREE.Quaternion()

  function donde(i, destino = new THREE.Vector3()) {
    const k = comunes.mezcla.value
    p.fromArray(a, i * 3); q.fromArray(b, i * 3)
    const radio = THREE.MathUtils.lerp(p.length(), q.length(), k)
    return destino.lerpVectors(p, q, k).setLength(radio || 1e-9)
  }

  /** Orienta los ejes según el satélite: arriba, lejos de la Tierra; adelante, hacia donde va. */
  function orientar(i, posicion) {
    const arriba = posicion.clone().normalize()
    const normal = new THREE.Vector3().fromArray(a, i * 3).cross(q.fromArray(b, i * 3)).normalize()
    const adelante = normal.cross(arriba).normalize()
    base.makeBasis(adelante.clone().cross(arriba), arriba, adelante.negate())
    marco.setFromRotationMatrix(base)
  }

  function medir() {
    const { clientWidth: ancho, clientHeight: alto } = canvas
    if (!ancho || !alto) return
    pintor.setSize(ancho, alto, false)
    camara.aspect = ancho / alto
    // en pantallas angostas se abre el ángulo para que la Tierra entre entera
    camara.fov = camara.aspect < 1 ? 2 * Math.atan(Math.tan(20 * Math.PI / 180) / camara.aspect ** .85) * 180 / Math.PI : 40
    camara.updateProjectionMatrix()
    comunes.escala.value = pintor.getPixelRatio()
  }
  new ResizeObserver(medir).observe(canvas)
  medir()

  /** El satélite más cercano al dedo o al mouse, sin contar los que tapa la Tierra. */
  function buscar(x, y, radio) {
    const { width, height, left, top } = canvas.getBoundingClientRect()
    const m = new THREE.Matrix4().multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse).elements
    const c = camara.position, haciaP = new THREE.Vector3(), punto = new THREE.Vector3()
    let mejor = -1, minima = radio
    for (let i = 0; i < cantidad; i++) {
      donde(i, punto)
      const w = m[3] * punto.x + m[7] * punto.y + m[11] * punto.z + m[15]
      if (w <= 0 || punto.lengthSq() < 1) continue
      const px = ((m[0] * punto.x + m[4] * punto.y + m[8] * punto.z + m[12]) / w + 1) / 2 * width + left
      const py = (1 - (m[1] * punto.x + m[5] * punto.y + m[9] * punto.z + m[13]) / w) / 2 * height + top
      const d = Math.hypot(px - x, py - y)
      if (d >= minima) continue
      const largo = haciaP.subVectors(punto, c).length()
      const medio = -c.dot(haciaP.divideScalar(largo))
      const tapado = medio > 0 && medio < largo && haciaP.multiplyScalar(medio).add(c).lengthSq() < 1
      if (!tapado) { minima = d; mejor = i }
    }
    return mejor
  }

  function enPantalla(i) {
    const v = donde(i).project(camara)
    return [(v.x + 1) / 2 * canvas.clientWidth, (1 - v.y) / 2 * canvas.clientHeight]
  }

  let bajada = null, mouse = null, apuntado = -1
  canvas.addEventListener('pointerdown', e => { bajada = e.isPrimary ? [e.clientX, e.clientY] : null; mouse = null })
  canvas.addEventListener('pointerup', e => {
    if (bajada && Math.hypot(e.clientX - bajada[0], e.clientY - bajada[1]) < 8) {
      // si uno está señalado, vale ese aunque se haya corrido un poco mientras se hacía clic
      let i = apuntado
      if (i >= 0) {
        const [x, y] = enPantalla(i), { left, top } = canvas.getBoundingClientRect()
        if (Math.hypot(x + left - e.clientX, y + top - e.clientY) > 60) i = -1
      }
      if (i < 0) i = buscar(e.clientX, e.clientY, e.pointerType === 'mouse' ? 22 : 34)
      apuntado = -1
      if (i >= 0) alTocar(i)
    }
    bajada = null
  })
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) mouse = [e.clientX, e.clientY] })
  canvas.addEventListener('pointerleave', () => { mouse = null; apuntado = -1; alPasar(-1) })

  function empezarPase(ms) {
    pase = { posicion: camara.position.clone(), giro: camara.quaternion.clone(), desde: performance.now(), ms: quieto ? 1 : ms }
  }

  function moverCamara() {
    if (entrada) {
      const k = Math.min((performance.now() - entrada) / 2800, 1)
      comunes.aparecer.value = suavizar(k)
      lejana.position.setLength(THREE.MathUtils.lerp(6.5, 3.4, suavizar(k)))
      if (k === 1) entrada = null
    }
    if (seguido === null) {
      // cuanto más cerca del suelo, más despacio gira
      giroLejano.rotateSpeed = .55 * THREE.MathUtils.clamp((lejana.position.length() - 1) / 2.4, .12, 1)
      giroLejano.update()
      camara.position.copy(lejana.position)
      camara.quaternion.copy(lejana.quaternion)
    } else {
      giroCercano.update()
      donde(seguido, modelo.position)
      orientar(seguido, modelo.position)
      modelo.quaternion.copy(marco)
      camara.position.copy(cercana.position).applyQuaternion(marco).add(modelo.position)
      camara.quaternion.multiplyQuaternions(marco, cercana.quaternion)
    }
    if (pase) {
      const k = Math.min((performance.now() - pase.desde) / pase.ms, 1), s = suavizar(k)
      // viaja rodeando la Tierra, nunca a través
      const hasta = camara.position.clone(), radio = THREE.MathUtils.lerp(pase.posicion.length(), hasta.length(), s)
      const giro = new THREE.Quaternion().setFromUnitVectors(pase.posicion.clone().normalize(), hasta.normalize())
      camara.position.copy(pase.posicion).applyQuaternion(new THREE.Quaternion().slerp(giro, s)).setLength(radio)
      camara.quaternion.slerpQuaternions(pase.giro, camara.quaternion.clone(), s)
      if (k === 1) pase = null
    }
    camara.updateMatrixWorld()
    cercania = THREE.MathUtils.clamp((2.4 - camara.position.length()) / 1.2, 0, 1)
    comunes.cola.value = THREE.MathUtils.lerp(ESTELA_LEJOS_MS, ESTELA_CERCA_MS, cercania) / duracionPar
  }

  return {
    /** Dos cuadros seguidos: la escena se mueve entre uno y otro. */
    cuadros(uno, otro) {
      a.set(uno.posiciones); b.set(otro.posiciones); luz.set(uno.luz)
      duracionPar = otro.t - uno.t
      for (const atributo of atributos) atributo.needsUpdate = true
    },

    dibujar(mezcla, direccionSol, minutosDelCamino) {
      comunes.mezcla.value = mezcla
      sol.value.set(...direccionSol)
      astro.position.copy(sol.value).multiplyScalar(45)
      luzSol.position.copy(sol.value)
      cielo.rotation.y = Math.atan2(-sol.value.z, sol.value.x) // las estrellas acompañan al sol, no al suelo
      camino.material.uniforms.ahora.value = minutosDelCamino
      moverCamara()
      if (atado) {
        const punta = donde(atado.indice).sub(atado.casa)
        hilo.scale.set(1, punta.length(), 1)
        hilo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), punta.normalize())
        hilo.visible = punta.dot(atado.casa) > 0 // cuando baja del horizonte, el hilo se suelta
      }
      pintor.render(escena, camara)
      if (mouse && !pase) { // solo al mover el mouse: quieto, la etiqueta acompaña al que ya señaló
        apuntado = buscar(...mouse, 22)
        mouse = null
        alPasar(apuntado)
      }
    },

    seguir(i) {
      empezarPase(2400)
      elegido.fill(0)
      elegido[i] = 1
      for (const atributo of atributos) atributo.needsUpdate = true
      seguido = i
      camino.visible = false
      modelo.visible = true
      giroLejano.enabled = false
      giroCercano.enabled = true
    },
    soltar() {
      if (seguido === null) return
      lejana.position.copy(camara.position).setLength(3.4)
      empezarPase(1800)
      elegido.fill(0)
      for (const atributo of atributos) atributo.needsUpdate = true
      seguido = null
      camino.visible = modelo.visible = false
      giroLejano.enabled = true
      giroCercano.enabled = false
    },
    trazarCamino({ indice, puntos: recorrido, desde }) {
      if (indice !== seguido) return
      camino.geometry.dispose()
      camino.geometry = new THREE.BufferGeometry()
      camino.geometry.setAttribute('position', new THREE.BufferAttribute(recorrido, 3))
      camino.geometry.setAttribute('minuto', new THREE.BufferAttribute(new Float32Array(desde), 1))
      camino.visible = true
    },
    volarA(lat, lon, distancia) {
      empezarPase(1800)
      lejana.position.copy(vec(lat, lon)).multiplyScalar(distancia)
    },

    hilo(lat, lon, indice) {
      const suelo = vec(lat, lon)
      atado = { casa: suelo, indice }
      hilo.position.copy(suelo)
      casa.position.copy(suelo).multiplyScalar(1.002)
      casa.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), suelo)
      casa.visible = true
    },
    soltarHilo() { atado = null; hilo.visible = casa.visible = false },

    /** Dónde se ve, en píxeles de la pantalla. */
    enPantalla,
    alturaKm: i => (donde(i).length() - 1) * 6378.137,
    set alTocar(fn) { alTocar = fn },
    set alPasar(fn) { alPasar = fn },
  }
}
