// La escena: la Tierra con la luz del momento, la flota con sus estelas y las dos cámaras.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { lugar } from './orbitas.js'
import { crearSatelite, MODELOS } from './satelite.js'
import { crearTierra } from './tierra.js'

const ROSA = '#ff5c7c'
const ESTELA_LEJOS_MS = 16_000, ESTELA_CERCA_MS = 45_000 // cuánto de lo recorrido muestra cada estela
const vec = (lat, lon) => new THREE.Vector3(...lugar(lat, lon))
const suavizar = k => k * k * k * (k * (k * 6 - 15) + 10)

// Entre dos cuadros se avanza por el arco, no por la recta: así la altura no sube y baja.
const EN_ORBITA = /* glsl */ `
  vec3 enOrbita(vec3 a, vec3 b, float k) {
    vec3 p = mix(a, b, k);
    return dot(p, p) < .5 ? vec3(0.) : normalize(p) * mix(length(a), length(b), k);
  }`

const VERTICE_FLOTA = /* glsl */ `
  attribute vec3 posB; attribute float luz, elegido, grupo;
  uniform float mezcla, escala, aparecer, filtro; uniform vec3 tinta; varying vec4 vColor; varying float vElegido;
  ${EN_ORBITA}
  void main() {
    vec4 p = modelViewMatrix * vec4(enOrbita(position, posB, mezcla), 1.);
    gl_Position = projectionMatrix * p;
    vElegido = elegido;
    vColor = mix(vec4(.3, .4, .8, .3), vec4(.88, .94, 1., 1.), luz);
    vColor.a *= aparecer;
    float tam = 3.2 * clamp(2.4 / -p.z, .75, 2.6);
    if (filtro > .5) { // solo se destacan los del grupo
      vColor = grupo > .5 ? vec4(tinta, aparecer) : vec4(vColor.rgb, vColor.a * .16);
      if (grupo > .5) tam = max(tam * 2.2, 11.);
    }
    // de lejos, el elegido lleva un aro; de cerca lo reemplaza el modelo
    if (elegido > .5) { vColor = vec4(1., .11, .2, smoothstep(.35, .9, -p.z)); tam = 17.; }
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
  attribute vec3 posA, posB; attribute float luz, elegido, grupo;
  uniform float mezcla, cola, aparecer, filtro; uniform vec3 tinta; varying vec4 vColor;
  ${EN_ORBITA}
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(enOrbita(posA, posB, mezcla - position.x * cola), 1.);
    float a = (1. - position.x) * mix(.08, .34, luz) * aparecer;
    vColor = vec4(mix(vec3(.35, .5, .95), vec3(.7, .84, 1.), luz), elegido > .5 ? 0. : a);
    if (filtro > .5) vColor = grupo > .5 ? vec4(tinta, (1. - position.x) * .6) : vec4(vColor.rgb, vColor.a * .12);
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

/** Lo que se refleja en el metal del satélite: arriba, el cielo con la franja de la galaxia; abajo, la Tierra con nubes y su borde de aire. */
function crearReflejos(pintor) {
  const escena = new THREE.Scene()
  escena.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 v;
    float nube(vec3 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * sin(p.x + 1.7 * sin(p.y * .9 + float(i))) * sin(p.z + 1.3 * sin(p.x * .8)); p = p.zxy * 2.1; a *= .55; } return smoothstep(-.05, .4, s); }
    void main() {
      vec3 d = normalize(v);
      float galaxia = exp(-14. * pow(dot(d, normalize(vec3(.5, .62, -.6))), 2.));
      vec3 cielo = vec3(.012, .015, .025) + vec3(.05, .055, .08) * galaxia;
      vec3 suelo = d / max(-d.y, .12); // las nubes se achican hacia el horizonte
      vec3 tierra = mix(vec3(.4, .62, 1.05), vec3(.07, .18, .42), smoothstep(-.3, -1., d.y));
      tierra = mix(tierra, vec3(1.15, 1.2, 1.3), nube(suelo * 4.) * .75);
      vec3 borde = vec3(.5, .85, 1.7) * smoothstep(-.4, -.3, d.y) * smoothstep(-.2, -.29, d.y);
      gl_FragColor = vec4(mix(tierra, cielo, smoothstep(-.32, -.27, d.y)) + borde, 1.);
    }`,
  })))
  const generador = new THREE.PMREMGenerator(pintor)
  const { texture } = generador.fromScene(escena, .008)
  generador.dispose()
  return texture
}

export function crearMundo(canvas, cantidad, { chico = false, quieto = false } = {}) {
  const pintor = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  pintor.setPixelRatio(Math.min(devicePixelRatio, 2))
  pintor.setClearColor('#03050f')
  pintor.shadowMap.enabled = true // solo el satélite que se sigue hace sombra, y sobre sí mismo
  const escena = new THREE.Scene()
  const camara = new THREE.PerspectiveCamera(40, 1, .002, 90)

  // La placa compila los efectos aparte. Si se compilaran recién al mostrarlos, la imagen se frenaría.
  const compilar = objeto => pintor.compileAsync(objeto, camara, escena)

  // ---- Tierra, sol y estrellas
  const sol = { value: new THREE.Vector3(1, 0, 0) }
  const tierra = crearTierra(sol, { chico, anisotropia: Math.min(pintor.capabilities.getMaxAnisotropy(), 8), subir: textura => pintor.initTexture(textura), compilar })
  escena.add(tierra.grupo)
  const cielo = crearCielo(), astro = crearSol(), luzSol = new THREE.DirectionalLight('#fff4e0', 3.6)
  luzSol.castShadow = true
  luzSol.shadow.mapSize.setScalar(chico ? 1024 : 2048)
  escena.add(cielo, astro, luzSol, luzSol.target)
  escena.environment = crearReflejos(pintor)

  // ---- Flota: un punto y una estela por satélite
  const comunes = { mezcla: { value: 0 }, cola: { value: 0 }, escala: { value: 1 }, aparecer: { value: quieto ? 1 : 0 }, filtro: { value: 0 }, tinta: { value: new THREE.Color() } }
  const a = new Float32Array(cantidad * 3), b = new Float32Array(cantidad * 3)
  const luz = new Float32Array(cantidad), elegido = new Float32Array(cantidad), grupo = new Float32Array(cantidad)
  const puntos = new THREE.BufferGeometry(), estelas = new THREE.InstancedBufferGeometry()
  estelas.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0]), 3))
  estelas.instanceCount = cantidad
  const atributos = []
  for (const [enPuntos, enEstelas, datos, ancho] of [['position', 'posA', a, 3], ['posB', 'posB', b, 3], ['luz', 'luz', luz, 1], ['elegido', 'elegido', elegido, 1], ['grupo', 'grupo', grupo, 1]]) {
    const uno = new THREE.BufferAttribute(datos, ancho), otro = new THREE.InstancedBufferAttribute(datos, ancho)
    puntos.setAttribute(enPuntos, uno)
    estelas.setAttribute(enEstelas, otro)
    atributos.push(uno, otro)
  }
  const material = (vertexShader, fragmentShader, uniforms = comunes) =>
    new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false })
  const flota = new THREE.Points(puntos, material(VERTICE_FLOTA, FRAGMENTO_FLOTA))
  const cometas = new THREE.LineSegments(estelas, material(VERTICE_ESTELA, FRAGMENTO_COLOR))
  const recorrer = (recorrido, desde) => new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(recorrido, 3)).setAttribute('minuto', new THREE.BufferAttribute(new Float32Array(desde), 1))
  const camino = new THREE.Line(recorrer(new Float32Array(6), [0, 0]), material(VERTICE_CAMINO, FRAGMENTO_COLOR, { ahora: { value: 0 } }))
  let modelo = null
  // la plomada: una recta del satélite al suelo, para ver la altura
  const plomada = new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)),
    new THREE.LineBasicMaterial({ color: '#dfe8fa', transparent: true, opacity: .55 }))
  const pie = new THREE.Mesh(new THREE.RingGeometry(.0016, .0024, 32), new THREE.MeshBasicMaterial({ color: '#dfe8fa', side: THREE.DoubleSide, transparent: true, opacity: .8 }))
  plomada.frustumCulled = false
  plomada.visible = pie.visible = false
  camino.visible = false
  for (const objeto of [flota, cometas, camino]) objeto.frustumCulled = false
  escena.add(cometas, camino, flota, plomada, pie)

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
  const DESDE = new THREE.Vector3(.6, .62, .72).normalize()
  const giroLejano = controlar(lejana, { minDistance: 1.35, maxDistance: 8 })
  const giroCercano = controlar(cercana, { minDistance: .02, maxDistance: .9, maxPolarAngle: 1.5, enabled: false })

  let duracionPar = 1, cercania = 0 // cercanía: 0 mirando la Tierra, 1 pegado a un satélite
  let seguido = null, mirada = null, atado = null, pase = null, corrida = 0, entrada = quieto ? null : performance.now()
  let alTocar = () => {}, alPasar = () => {}, alTocarParte = () => {}, alPasarParte = () => {}
  const p = new THREE.Vector3(), q = new THREE.Vector3(), base = new THREE.Matrix4(), marco = new THREE.Quaternion()

  function donde(i, destino = new THREE.Vector3()) {
    const k = comunes.mezcla.value
    p.fromArray(a, i * 3); q.fromArray(b, i * 3)
    const radio = THREE.MathUtils.lerp(p.length(), q.length(), k)
    return destino.lerpVectors(p, q, k).setLength(radio || 1e-9)
  }

  /** Dónde está una pieza, vista desde el centro al que apunta la cámara cercana. */
  function dondeEsta({ malla, punto }, destino) {
    modelo.updateMatrixWorld(true)
    return destino.copy(punto).applyMatrix4(malla.matrixWorld).sub(modelo.position).applyQuaternion(modelo.quaternion.clone().invert()).setY(destino.y - modelo.userData.centro)
  }

  /** Orienta los ejes según el satélite: arriba, lejos de la Tierra; adelante, hacia donde va. */
  function orientar(i, posicion) {
    const arriba = posicion.clone().normalize()
    const normal = new THREE.Vector3().fromArray(a, i * 3).cross(q.fromArray(b, i * 3)).normalize()
    const adelante = normal.cross(arriba).normalize()
    base.makeBasis(adelante.clone().cross(arriba), arriba, adelante.negate())
    marco.setFromRotationMatrix(base)
  }

  const distanciaMinima = () => modelo.userData.radio * .22 + .003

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
      if (comunes.filtro.value && !grupo[i]) continue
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

  /** Qué parte del satélite seguido hay ahí. Con el dedo se prueba también alrededor: hay piezas de pocos píxeles. */
  const rayo = new THREE.Raycaster()
  function buscarParte(x, y, margen = 0) {
    if (seguido === null || pase) return null
    const { width, height, left, top } = canvas.getBoundingClientRect()
    for (const [dx, dy] of margen ? [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]] : [[0, 0]]) {
      rayo.setFromCamera(new THREE.Vector2((x + dx * margen - left) / width * 2 - 1, 1 - (y + dy * margen - top) / height * 2), camara)
      const [golpe] = rayo.intersectObject(modelo)
      if (golpe) return golpe.object.userData.parte
    }
    return null
  }

  /** El mismo material con un resplandor rosa. */
  const marcados = new Map()
  function marcado(material) {
    if (!marcados.has(material)) marcados.set(material, Object.assign(material.clone(), { emissive: new THREE.Color(ROSA), emissiveIntensity: .42 }))
    return marcados.get(material)
  }

  function enPantalla(i) {
    const v = donde(i).project(camara)
    return [(v.x + 1) / 2 * canvas.clientWidth, (1 - v.y) / 2 * canvas.clientHeight]
  }

  // si la placa de video se reinicia, se arma de nuevo lo que vivía solo en ella
  canvas.addEventListener('webglcontextrestored', () => {
    escena.environment = crearReflejos(pintor)
    tierra.olvidar()
  })
  /** Dibuja todo una vez adentro de la Tierra, donde no se ve: la primera vez es lenta y así no se nota al elegir un satélite. */
  async function precalentar() {
    await compilar(escena)
    const marcas = new THREE.Group().add(...[camino, plomada, pie, hilo, casa].map(o => Object.assign(o.clone(), { visible: true })))
    for (const hacer of [() => marcas, ...MODELOS.map(cual => () => crearSatelite(cual))]) {
      const objeto = hacer()
      await compilar(objeto)
      if (objeto === modelo) continue
      objeto.position.set(0, 0, 0)
      escena.add(objeto)
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
      if (objeto !== modelo) escena.remove(objeto)
    }
  }
  precalentar().catch(console.warn)

  let bajada = null, mouse = null, apuntado = -1
  canvas.addEventListener('pointerdown', e => { bajada = e.isPrimary ? [e.clientX, e.clientY] : null; mouse = null })
  canvas.addEventListener('pointerup', e => {
    if (bajada && Math.hypot(e.clientX - bajada[0], e.clientY - bajada[1]) < 8) {
      const parte = buscarParte(e.clientX, e.clientY, e.pointerType === 'mouse' ? 0 : 10)
      if (parte) { bajada = null; return alTocarParte(parte) }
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
  canvas.addEventListener('pointerleave', () => { mouse = null; apuntado = -1; alPasarParte(null); alPasar(-1) })

  function empezarPase(ms) {
    pase = { posicion: camara.position.clone(), giro: camara.quaternion.clone(), corrida, desde: performance.now(), ms: quieto ? 1 : ms }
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
      if (mirada) { // el cuerpo gira con el sol: la cámara acompaña a la pieza
        dondeEsta(mirada, p)
        cercana.position.add(p).sub(giroCercano.target)
        giroCercano.target.copy(p)
      }
      giroCercano.update()
      donde(seguido, modelo.position)
      orientar(seguido, modelo.position)
      modelo.quaternion.copy(marco)
      modelo.userData.mirarAlSol(sol.value.clone().applyQuaternion(marco.clone().invert()))
      const suelo = modelo.position.clone().normalize().multiplyScalar(1.0004), claridad = luz[seguido]
      plomada.geometry.attributes.position.copyArray([...modelo.position.toArray(), ...suelo.toArray()])
      plomada.geometry.attributes.position.needsUpdate = true
      plomada.visible = cercana.position.length() > modelo.userData.radio // muy de cerca, tapa el modelo
      pie.position.copy(suelo)
      pie.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), suelo.normalize())
      // en la sombra de la Tierra se apaga, sin desaparecer
      luzSol.intensity = 3.6 * claridad
      luzSol.target.position.copy(modelo.position)
      luzSol.position.copy(sol.value).multiplyScalar(modelo.userData.radio * 3).add(modelo.position)
      const deDia = THREE.MathUtils.smoothstep(suelo.dot(sol.value), -.25, .35)
      escena.environmentIntensity = .62 + .38 * deDia
      escena.environmentRotation.setFromQuaternion(marco)
      // por debajo del satélite se puede pasar mientras la cámara no toque el suelo
      giroCercano.maxPolarAngle = Math.PI / 2 + Math.asin(Math.min((modelo.position.length() - 1.012) / cercana.position.length(), .93))
      camara.position.copy(cercana.position).add(new THREE.Vector3(0, modelo.userData.centro, 0)).applyQuaternion(marco).add(modelo.position)
      camara.quaternion.multiplyQuaternions(marco, cercana.quaternion)
    }
    // en pantallas anchas el satélite se corre a la izquierda para dejarle lugar a los números
    const { x: ancho, y: alto } = pintor.getSize(new THREE.Vector2())
    corrida = seguido !== null && ancho > 960 ? 150 : 0
    if (pase) {
      const k = Math.min((performance.now() - pase.desde) / pase.ms, 1), s = suavizar(k)
      // viaja rodeando la Tierra, nunca a través
      const hasta = camara.position.clone(), radio = THREE.MathUtils.lerp(pase.posicion.length(), hasta.length(), s)
      const giro = new THREE.Quaternion().setFromUnitVectors(pase.posicion.clone().normalize(), hasta.normalize())
      camara.position.copy(pase.posicion).applyQuaternion(new THREE.Quaternion().slerp(giro, s)).setLength(radio)
      camara.quaternion.slerpQuaternions(pase.giro, camara.quaternion.clone(), s)
      corrida = THREE.MathUtils.lerp(pase.corrida, corrida, s)
      if (k === 1) pase = null
    }
    camara.setViewOffset(ancho, alto, corrida, 0, ancho, alto)
    camara.updateMatrixWorld()
    tierra.acercar(camara.position)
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
      if (pintor.getContext().isContextLost()) return
      comunes.mezcla.value = mezcla
      sol.value.set(...direccionSol)
      astro.position.copy(sol.value).multiplyScalar(45)
      cielo.rotation.y = Math.atan2(-sol.value.z, sol.value.x) // las estrellas acompañan al sol, no al suelo
      camino.material.uniforms.ahora.value = minutosDelCamino
      moverCamara()
      if (atado) {
        const punta = donde(atado.indice), fino = THREE.MathUtils.clamp(camara.position.distanceTo(punta), .02, 1)
        punta.sub(atado.casa)
        hilo.scale.set(fino, punta.length(), fino) // de cerca, que siga siendo un hilo
        hilo.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), punta.normalize())
        hilo.visible = punta.dot(atado.casa) > 0 // cuando baja del horizonte, el hilo se suelta
      }
      pintor.render(escena, camara)
      if (mouse && !pase) { // solo al mover el mouse: quieto, la etiqueta acompaña al que ya señaló
        const parte = buscarParte(...mouse)
        alPasarParte(parte, ...mouse)
        apuntado = parte ? -1 : buscar(...mouse, 22)
        mouse = null
        if (!parte) alPasar(apuntado)
      }
    },

    seguir(i, tipo) {
      empezarPase(2400)
      mirada = null
      giroCercano.target.set(0, 0, 0)
      this.marcarParte(null)
      if (modelo) escena.remove(modelo)
      modelo = crearSatelite(tipo)
      escena.add(modelo)
      cercana.position.copy(DESDE).multiplyScalar(modelo.userData.radio * 2.5 + .008)
      giroCercano.minDistance = distanciaMinima()
      const { camera: ojo } = luzSol.shadow, { radio } = modelo.userData
      Object.assign(ojo, { left: -radio, right: radio, top: radio, bottom: -radio, near: radio, far: radio * 5 })
      ojo.updateProjectionMatrix()
      luzSol.shadow.normalBias = radio * .0024
      plomada.visible = pie.visible = true
      elegido.fill(0)
      elegido[i] = 1
      for (const atributo of atributos) atributo.needsUpdate = true
      seguido = i
      camino.visible = false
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
      this.marcarParte(null)
      escena.remove(modelo)
      modelo = null
      camino.visible = plomada.visible = pie.visible = false
      giroLejano.enabled = true
      giroCercano.enabled = false
    },
    /** Las partes que tiene el satélite seguido. */
    partes() {
      const todas = new Set()
      modelo.traverse(o => { if (o.isMesh) todas.add(o.userData.parte) })
      return todas
    },
    /** Pinta una parte; con null, ninguna, y la cámara vuelve a mirar el satélite entero. */
    marcarParte(parte) {
      if (!parte && modelo && giroCercano.target.lengthSq()) {
        empezarPase(900)
        cercana.position.sub(giroCercano.target).setLength(modelo.userData.radio * 1.2)
        giroCercano.target.set(0, 0, 0)
        mirada = null
      }
      if (!parte && modelo) giroCercano.minDistance = distanciaMinima()
      modelo?.traverse(o => { if (o.isMesh) o.material = o.userData.parte === parte ? marcado(o.userData.material) : o.userData.material })
    },
    /** Acerca la cámara a una parte, del lado de afuera del satélite. */
    mirarParte(parte) {
      const { radio, centro, largo } = modelo.userData
      const mallas = []
      modelo.traverse(o => { if (o.isMesh && o.userData.parte === parte) mallas.push(o) })
      const hermanas = mallas.filter(o => o.parent === mallas[0].parent)
      const entera = ['cuerpo', 'antena', 'celular'].includes(parte) // estas se miran completas; de las otras, la primera
      const punto = entera ? hermanas.reduce((caja, o) => { o.geometry.computeBoundingBox(); return caja.union(o.geometry.boundingBox) }, new THREE.Box3()).getCenter(new THREE.Vector3()) : mallas[0].userData.punto
      empezarPase(1100)
      mirada = { malla: mallas[0], punto }
      const hacia = dondeEsta(mirada, new THREE.Vector3())
      const altura = hacia.y + centro < -.0001 ? -1.1 : .55 // las antenas planas se ven desde abajo
      const lado = ['panel', 'cuerpo', 'brazo'].includes(parte) ? DESDE.clone() : hacia.clone().setY(0).normalize().setY(altura).normalize()
      if (parte === 'panel') { mirada = null; hacia.set(0, 0, 0) }
      giroCercano.minDistance = .0035
      giroCercano.target.copy(hacia)
      cercana.position.copy(lado).multiplyScalar(parte === 'panel' ? radio * 2.2 + .006 : entera || parte === 'brazo' ? largo * 2 : .0045).add(hacia)
    },
    trazarCamino({ indice, puntos: recorrido, desde }) {
      if (indice !== seguido) return
      camino.geometry.dispose()
      camino.geometry = recorrer(recorrido, desde)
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
    /** Enciende unos satélites y apaga el resto; con null vuelven todos. */
    resaltar(indices, color) {
      comunes.filtro.value = indices ? 1 : 0
      if (!indices) return
      comunes.tinta.value.set(color)
      grupo.fill(0)
      for (const i of indices) grupo[i] = 1
      for (const atributo of atributos) atributo.needsUpdate = true
    },
    soltarHilo() { atado = null; hilo.visible = casa.visible = false },

    /** Dónde se ve, en píxeles de la pantalla. */
    enPantalla,
    posicion: i => donde(i).toArray(),
    set alTocar(fn) { alTocar = fn },
    set alPasar(fn) { alPasar = fn },
    set alTocarParte(fn) { alTocarParte = fn },
    set alPasarParte(fn) { alPasarParte = fn },
  }
}
