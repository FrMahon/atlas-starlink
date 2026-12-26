// La escena: la Tierra con la luz del momento, los satélites, el hilo y la cámara.
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { lugar } from './orbitas.js'

export const TIPO = { comun: 0, hermano: 1, cayendo: 2, tuyo: 3 }

const vec = (lat, lon) => new THREE.Vector3(...lugar(lat, lon))

const VERTICE_TIERRA = /* glsl */ `
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vMundo;
  void main() {
    vUv = uv; vNormal = normalize(position); vMundo = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`

const FRAGMENTO_TIERRA = /* glsl */ `
  uniform sampler2D dia, noche; uniform vec3 sol;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vMundo;
  void main() {
    vec3 n = normalize(vNormal);
    float alto = dot(n, sol);                       // 1: mediodía, 0: horizonte, -1: medianoche
    float claro = smoothstep(-.1, .22, alto);
    vec3 d = texture2D(dia, vUv).rgb;
    vec3 suelo = d * 1.25 * (.1 + 1.2 * max(alto, 0.));
    vec3 oscuro = texture2D(noche, vUv).rgb;
    float ciudad = smoothstep(.06, .75, max(oscuro.r, oscuro.g));
    vec3 deNoche = vec3(.0035, .007, .022) + d * vec3(.018, .028, .06) + ciudad * vec3(1.25, .86, .5);
    vec3 color = mix(deNoche, suelo, claro);
    // el aire se ve de canto, azul de día y cobrizo en el borde de la noche
    float canto = pow(1. - max(dot(n, normalize(cameraPosition - vMundo)), 0.), 5.);
    vec3 aire = mix(vec3(.9, .42, .22), vec3(.3, .55, 1.), smoothstep(-.08, .12, alto));
    color += aire * canto * smoothstep(-.2, .25, alto) * .7;
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }`

const FRAGMENTO_AIRE = /* glsl */ `
  uniform vec3 sol; varying vec3 vNormal; varying vec3 vMundo;
  void main() {
    vec3 n = normalize(vNormal);
    float borde = pow(max(-dot(n, normalize(cameraPosition - vMundo)), 0.), 2.6);
    float claro = smoothstep(-.35, .4, dot(n, sol));
    gl_FragColor = vec4(mix(vec3(.75, .35, .25), vec3(.3, .55, 1.), claro), borde * claro * 1.5);
    #include <colorspace_fragment>
  }`

const VERTICE_FLOTA = /* glsl */ `
  attribute vec3 posB; attribute float luz; attribute float tipo;
  uniform float mezcla, escala, atenuar; varying vec4 vColor; varying float vTipo;
  void main() {
    vTipo = tipo;
    vec4 p = modelViewMatrix * vec4(mix(position, posB, mezcla), 1.);
    gl_Position = projectionMatrix * p;
    float tam = 2.1;
    vColor = mix(vec4(.32, .42, .78, .34), vec4(.86, .93, 1., .95), luz);
    vColor.a *= atenuar;
    if (tipo > .5) { vColor = vec4(1., .88, .62, .55 + .45 * luz); tam = 3.; }
    if (tipo > 1.5) { vColor = vec4(1., .55, .2, .6 + .4 * luz); tam = 3.; }
    if (tipo > 2.5) { vColor = vec4(1., .11, .2, 1.); tam = 13.; }
    // en la primera posición sin calcular quedan en el centro de la Tierra, tapados
    gl_PointSize = escala * tam * clamp(2.6 / -p.z, .8, 3.2);
  }`

const FRAGMENTO_FLOTA = /* glsl */ `
  varying vec4 vColor; varying float vTipo;
  void main() {
    float r = length(gl_PointCoord - .5) * 2.;
    float a = smoothstep(1., .35, r);
    if (vTipo > 2.5) a = max(smoothstep(.5, .4, r), smoothstep(.74, .8, r) * smoothstep(1., .94, r)); // punto y aro
    if (a < .02) discard;
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
    #include <colorspace_fragment>
  }`

export function crearMundo(canvas, cantidad, { chico = false, quieto = false } = {}) {
  const pintor = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  pintor.setPixelRatio(Math.min(devicePixelRatio, 2))
  pintor.setClearColor('#050818')
  const escena = new THREE.Scene()
  const camara = new THREE.PerspectiveCamera(42, 1, .01, 60)
  camara.position.copy(vec(-22, -52)).multiplyScalar(3.3)

  const control = new OrbitControls(camara, canvas)
  Object.assign(control, { enableDamping: !quieto, dampingFactor: .07, enablePan: false, minDistance: 1.22, maxDistance: 7 })

  const sol = { value: new THREE.Vector3(1, 0, 0) }
  const cargador = new THREE.TextureLoader()
  const textura = nombre => {
    const t = cargador.load(`img/${nombre}-${chico ? 'chica' : 'grande'}.webp`)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return { value: t }
  }
  escena.add(new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 64),
    new THREE.ShaderMaterial({
      vertexShader: VERTICE_TIERRA, fragmentShader: FRAGMENTO_TIERRA,
      uniforms: { dia: textura('dia'), noche: textura('noche'), sol },
    }),
  ))
  escena.add(new THREE.Mesh(
    new THREE.SphereGeometry(1.045, 96, 48),
    new THREE.ShaderMaterial({
      vertexShader: VERTICE_TIERRA, fragmentShader: FRAGMENTO_AIRE, uniforms: { sol },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  ))

  const geo = new THREE.BufferGeometry()
  const atributo = (nombre, ancho) => {
    const a = new THREE.BufferAttribute(new Float32Array(cantidad * ancho), ancho).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute(nombre, a)
    return a
  }
  const posA = atributo('position', 3), posB = atributo('posB', 3), luz = atributo('luz', 1), tipo = atributo('tipo', 1)
  const flota = new THREE.Points(geo, new THREE.ShaderMaterial({
    vertexShader: VERTICE_FLOTA, fragmentShader: FRAGMENTO_FLOTA,
    uniforms: { mezcla: { value: 0 }, escala: { value: 1 }, atenuar: { value: 1 } },
    transparent: true, depthWrite: false,
  }))
  flota.frustumCulled = false
  escena.add(flota)

  // el hilo es un cilindro de largo 1 que se estira entre los dos puntos
  const hilo = new THREE.Mesh(
    new THREE.CylinderGeometry(.0011, .0011, 1, 6).translate(0, .5, 0),
    new THREE.MeshBasicMaterial({ color: '#ff5c7c', transparent: true, opacity: .9 }),
  )
  const casa = new THREE.Mesh(
    new THREE.RingGeometry(.007, .011, 32),
    new THREE.MeshBasicMaterial({ color: '#ff5c7c', side: THREE.DoubleSide }),
  )
  hilo.visible = casa.visible = false
  escena.add(hilo, casa)

  const ARRIBA = new THREE.Vector3(0, 1, 0)
  const corrida = { x: 0, y: 0 }
  let atado = null, seguido = null, vuelo = null, alTocar = () => {}

  function donde(i, destino = new THREE.Vector3()) {
    const m = flota.material.uniforms.mezcla.value
    return destino.fromBufferAttribute(posA, i).lerp(new THREE.Vector3().fromBufferAttribute(posB, i), m)
  }

  function medir() {
    const { clientWidth: ancho, clientHeight: alto } = canvas
    pintor.setSize(ancho, alto, false)
    camara.aspect = ancho / alto
    // en pantallas angostas se abre el ángulo para que la Tierra entre entera
    camara.fov = camara.aspect < 1 ? 2 * Math.atan(Math.tan(21 * Math.PI / 180) / camara.aspect ** .8) * 180 / Math.PI : 42
    // corre la Tierra hacia un costado para dejarle lugar al texto
    camara.setViewOffset(ancho, alto, -corrida.x * ancho, -corrida.y * alto, ancho, alto)
    flota.material.uniforms.escala.value = pintor.getPixelRatio() * (chico ? 1.15 : 1)
  }
  new ResizeObserver(medir).observe(canvas)

  medir()

  /** ¿La Tierra tapa este punto? */
  function tapado(p) {
    const haciaP = p.clone().sub(camara.position), largo = haciaP.length()
    haciaP.divideScalar(largo)
    const medio = -camara.position.dot(haciaP)
    return medio > 0 && medio < largo && camara.position.clone().addScaledVector(haciaP, medio).lengthSq() < 1
  }

  function masCercaDelDedo(x, y, radio) {
    const { width, height, left, top } = canvas.getBoundingClientRect()
    const p = new THREE.Vector3(), q = new THREE.Vector3()
    let mejor = -1, minima = radio
    for (let i = 0; i < cantidad; i++) {
      donde(i, p)
      if (p.lengthSq() < 1) continue
      q.copy(p).project(camara)
      const d = Math.hypot((q.x + 1) / 2 * width + left - x, (1 - q.y) / 2 * height + top - y)
      if (d < minima && q.z < 1 && !tapado(p)) { minima = d; mejor = i }
    }
    return mejor
  }

  let bajada = null
  canvas.addEventListener('pointerdown', e => { bajada = [e.clientX, e.clientY]; vuelo = null })
  canvas.addEventListener('pointerup', e => {
    if (!bajada || Math.hypot(e.clientX - bajada[0], e.clientY - bajada[1]) > 6) return
    const i = masCercaDelDedo(e.clientX, e.clientY, e.pointerType === 'touch' ? 24 : 16)
    if (i >= 0) alTocar(i)
  })

  return {
    /** Dos cuadros seguidos: la escena se mueve entre uno y otro. */
    cuadros(a, b) {
      posA.array.set(a.posiciones); posB.array.set(b.posiciones); luz.array.set(b.luz)
      posA.needsUpdate = posB.needsUpdate = luz.needsUpdate = true
    },

    dibujar(mezcla, direccionSol) {
      const antes = seguido === null ? null : donde(seguido).normalize()
      flota.material.uniforms.mezcla.value = mezcla
      sol.value.set(...direccionSol)
      if (vuelo) {
        const avance = Math.min((performance.now() - vuelo.desde) / vuelo.ms, 1)
        const suave = avance * avance * (3 - 2 * avance)
        const hasta = seguido === null ? vuelo.hasta : donde(seguido).normalize()
        const giro = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(vuelo.dir, hasta), suave)
        camara.position.copy(vuelo.dir).applyQuaternion(giro)
          .multiplyScalar(THREE.MathUtils.lerp(vuelo.distancia, vuelo.distanciaFinal, suave))
        if (avance === 1) vuelo = null
      } else if (antes) {
        // acompaña al satélite sin quitarle a la persona el control de la cámara
        camara.position.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(antes, donde(seguido).normalize()))
      }
      control.update()
      if (atado) {
        const punta = donde(atado.indice).sub(atado.casa)
        hilo.scale.set(1, punta.length(), 1)
        hilo.quaternion.setFromUnitVectors(ARRIBA, punta.normalize())
        // cuando el satélite baja del horizonte, el hilo se suelta
        hilo.visible = punta.dot(atado.casa) > 0
      }
      pintor.render(escena, camara)
    },

    /** Marca satélites por tipo; el resto queda común y, si se pide, más apagado. */
    marcar(marcas, apagarResto = false) {
      tipo.array.fill(TIPO.comun)
      for (const [i, t] of marcas) tipo.array[i] = t
      tipo.needsUpdate = true
      flota.material.uniforms.atenuar.value = apagarResto ? .28 : 1
    },

    hilo(lat, lon, indice) {
      const base = vec(lat, lon)
      atado = { casa: base, indice }
      hilo.position.copy(base)
      casa.position.copy(base).multiplyScalar(1.002)
      casa.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), base)
      casa.visible = true
    },
    soltarHilo() { atado = null; hilo.visible = casa.visible = false },

    volarA(lat, lon, distancia, ms = 1600) {
      seguido = null
      vuelo = { dir: camara.position.clone().normalize(), hasta: vec(lat, lon), distancia: camara.position.length(),
        distanciaFinal: distancia, desde: performance.now(), ms: quieto ? 1 : ms }
    },
    seguir(indice, distancia = 1.75, ms = 2600) {
      seguido = indice
      vuelo = { dir: camara.position.clone().normalize(), distancia: camara.position.length(),
        distanciaFinal: distancia, desde: performance.now(), ms: quieto ? 1 : ms }
    },
    dejarDeSeguir() { seguido = null },

    /** Corre la escena: fracción del ancho y del alto de la pantalla. */
    encuadrar(x, y) { Object.assign(corrida, { x, y }); medir() },
    altura: i => (donde(i).length() - 1) * 6378.137,
    set alTocar(fn) { alTocar = fn },
  }
}
