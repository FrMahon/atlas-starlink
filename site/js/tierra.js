// La Tierra: una esfera para verla de lejos y mosaicos nítidos que se cargan solo de cerca.
import * as THREE from 'three'

const COLUMNAS = 16, FILAS = 8
const LADO = { dia: 1350, noche: 843.75 }, BORDE = 4 // como los deja herramientas/texturas.py
const MAXIMO = 44, A_LA_VEZ = 6

const VERTICE = /* glsl */ `
  uniform vec4 zona; varying vec2 vLocal, vMapa; varying vec3 vMundo;
  void main() {
    vLocal = uv; vMapa = zona.xy + uv * zona.zw; vMundo = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`

const FRAGMENTO = /* glsl */ `
  uniform sampler2D dia, noche, nubes; uniform vec4 recorteDia, recorteNoche; uniform vec3 sol;
  uniform float hayNubes, detalle, aparece;
  varying vec2 vLocal, vMapa; varying vec3 vMundo;

  float azar(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float ruido(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(azar(i), azar(i + vec3(1,0,0)), f.x), mix(azar(i + vec3(0,1,0)), azar(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(azar(i + vec3(0,0,1)), azar(i + vec3(1,0,1)), f.x), mix(azar(i + vec3(0,1,1)), azar(i + 1.), f.x), f.y), f.z);
  }
  // la foto de nubes tiene 10 km por píxel: de cerca se le agrega textura a los bordes, sin mover las nubes
  float densidad(vec2 uv, vec3 n) {
    float d = texture2D(nubes, uv).r;
    if (detalle > .01) {
      float grano = ruido(n * 260.) * .5 + ruido(n * 610.) * .3 + ruido(n * 1500.) * .2;
      d = mix(d, smoothstep(.0, 1., d + (grano - .5) * 1.1 * (1. - abs(d * 2. - 1.))), detalle);
    }
    return d * hayNubes;
  }

  void main() {
    vec3 n = normalize(vMundo), mira = normalize(cameraPosition - vMundo);
    float alto = dot(n, sol);                       // 1: mediodía, 0: horizonte, -1: medianoche
    vec3 d = texture2D(dia, recorteDia.xy + vLocal * recorteDia.zw).rgb;
    // la foto trae el fondo del mar casi negro; desde arriba el agua profunda se ve azul
    float agua = max(smoothstep(.004, .03, d.b - d.r), 1. - smoothstep(.004, .012, d.g)) * (1. - smoothstep(.05, .2, d.r));
    d = mix(d, d * .55 + vec3(.004, .022, .062), agua);

    vec3 este = normalize(vec3(n.z, 0., -n.x)), norte = cross(n, este);
    vec2 haciaElSol = vec2(dot(sol, este) / max(length(n.xz), .1) / 6.2832, dot(sol, norte) / 3.1416);
    float nube = densidad(vMapa, n);
    float sombra = texture2D(nubes, vMapa + haciaElSol * .0035 / max(alto, .2)).r * hayNubes;

    float luz = .05 + 1.25 * max(alto, 0.);
    float reflejo = max(dot(reflect(-sol, n), mira), 0.);
    float brillo = (pow(reflejo, 60.) * .5 + pow(reflejo, 9.) * .07) * agua * smoothstep(0., .3, alto) * (1. - nube);
    vec3 suelo = d * 1.3 * luz * (1. - .5 * sombra) + brillo * vec3(1., .86, .68);
    vec3 tono = mix(vec3(1.05, .62, .42), vec3(1.), smoothstep(-.02, .3, alto)); // al atardecer se tiñen
    suelo = mix(suelo, tono * (.04 + .98 * pow(max(alto, 0.), .75)), nube * .94);

    vec3 luces = texture2D(noche, recorteNoche.xy + vLocal * recorteNoche.zw).rgb;
    float ciudad = smoothstep(.045, .75, max(luces.r, luces.g));
    vec3 deNoche = vec3(.0015, .003, .009) + d * vec3(.012, .02, .045)
      + ciudad * mix(vec3(1.2, .62, .24), vec3(1.5, 1.2, .82), ciudad) * (1. - .8 * nube) + nube * vec3(.008, .012, .022);
    vec3 color = mix(deNoche, suelo, smoothstep(-.12, .16, alto));

    // el aire se ve de canto: azul de día, cobrizo donde está amaneciendo o anocheciendo
    float canto = pow(1. - max(dot(n, mira), 0.), 4.);
    vec3 aire = mix(vec3(.95, .4, .2), vec3(.28, .55, 1.), smoothstep(-.06, .16, alto));
    color += aire * canto * smoothstep(-.18, .25, alto) * .7;
    gl_FragColor = vec4(color, aparece);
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

export function crearTierra(sol, { chico, anisotropia }) {
  const grupo = new THREE.Group()
  const cargador = new THREE.TextureLoader()
  const preparar = (t, color = true) => {
    if (color) t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = anisotropia
    return t
  }
  const entera = nombre => preparar(cargador.load(`img/${nombre}-${chico ? 'chica' : 'grande'}.webp`))
  const comunes = { sol, nubes: { value: null }, hayNubes: { value: 0 }, detalle: { value: 0 } }

  grupo.add(new THREE.Mesh(
    new THREE.SphereGeometry(.9992, 160, 80),
    new THREE.ShaderMaterial({
      vertexShader: VERTICE, fragmentShader: FRAGMENTO,
      uniforms: {
        ...comunes, dia: { value: entera('dia') }, noche: { value: entera('noche') }, aparece: { value: 1 },
        zona: { value: new THREE.Vector4(0, 0, 1, 1) },
        recorteDia: { value: new THREE.Vector4(0, 0, 1, 1) }, recorteNoche: { value: new THREE.Vector4(0, 0, 1, 1) },
      },
    }),
  ))
  grupo.add(new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 96, 48),
    new THREE.ShaderMaterial({
      vertexShader: VERTICE, fragmentShader: FRAGMENTO_AIRE, uniforms: { sol, zona: { value: new THREE.Vector4(0, 0, 1, 1) } },
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  ))

  // si las nubes de ayer no están, la Tierra se ve despejada
  cargador.load('datos/nubes.webp', t => {
    t.wrapS = THREE.RepeatWrapping
    comunes.nubes.value = preparar(t, false)
    comunes.hayNubes.value = 1
  }, undefined, () => {})

  // ---- mosaicos
  const mosaicos = new Map()
  let cargando = 0
  const centros = []
  for (let fila = 0; fila < FILAS; fila++) {
    for (let columna = 0; columna < COLUMNAS; columna++) {
      const theta = (fila + .5) / FILAS * Math.PI, phi = (columna + .5) / COLUMNAS * 2 * Math.PI
      centros.push({ columna, fila, centro: new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)) })
    }
  }
  const recorte = lado => {
    const total = lado + 2 * BORDE
    return new THREE.Vector4(BORDE / total, BORDE / total, lado / total, lado / total)
  }

  async function cargar({ columna, fila }, clave) {
    const mosaico = { usado: performance.now(), malla: null }
    mosaicos.set(clave, mosaico)
    cargando++
    try {
      const [dia, noche] = await Promise.all(['dia', 'noche'].map(n => cargador.loadAsync(`img/mosaicos/${n}-${columna}-${fila}.webp`)))
      mosaico.malla = new THREE.Mesh(
        new THREE.SphereGeometry(1, 28, 28, columna / COLUMNAS * 2 * Math.PI, 2 * Math.PI / COLUMNAS, fila / FILAS * Math.PI, Math.PI / FILAS),
        new THREE.ShaderMaterial({
          vertexShader: VERTICE, fragmentShader: FRAGMENTO, transparent: true,
          uniforms: {
            ...comunes, dia: { value: preparar(dia) }, noche: { value: preparar(noche) }, aparece: { value: 0 },
            zona: { value: new THREE.Vector4(columna / COLUMNAS, 1 - (fila + 1) / FILAS, 1 / COLUMNAS, 1 / FILAS) },
            recorteDia: { value: recorte(LADO.dia) }, recorteNoche: { value: recorte(LADO.noche) },
          },
        }),
      )
      mosaico.malla.renderOrder = -1 // antes que satélites y estelas
      grupo.add(mosaico.malla)
    } catch {
      // sin este mosaico se sigue viendo la imagen entera; se reintenta más tarde
      setTimeout(() => mosaicos.delete(clave), 15_000)
    } finally {
      cargando--
    }
  }

  function descartar(clave, { malla }) {
    grupo.remove(malla)
    malla.geometry.dispose()
    malla.material.uniforms.dia.value.dispose()
    malla.material.uniforms.noche.value.dispose()
    malla.material.dispose()
    mosaicos.delete(clave)
  }

  return {
    grupo,
    /** Trae los mosaicos que hacen falta desde donde está la cámara. */
    acercar(camara) {
      const distancia = camara.length()
      comunes.detalle.value = THREE.MathUtils.clamp((2 - distancia) / .7, 0, 1)
      for (const { malla } of mosaicos.values()) {
        if (malla) malla.material.uniforms.aparece.value = Math.min(malla.material.uniforms.aparece.value + .05, 1)
      }
      if (distancia > 2.7) return
      const direccion = camara.clone().normalize()
      const horizonte = Math.acos(1 / distancia) + .16
      const visibles = centros.map((c, clave) => ({ ...c, clave, angulo: c.centro.angleTo(direccion) }))
        .filter(c => c.angulo < horizonte).sort((a, b) => a.angulo - b.angulo).slice(0, MAXIMO)
      for (const c of visibles) {
        const mosaico = mosaicos.get(c.clave)
        if (mosaico) mosaico.usado = performance.now()
        else if (cargando < A_LA_VEZ) cargar(c, c.clave)
      }
      if (mosaicos.size > MAXIMO) {
        const [clave, viejo] = [...mosaicos].filter(([, m]) => m.malla).sort((a, b) => a[1].usado - b[1].usado)[0] ?? []
        if (viejo && performance.now() - viejo.usado > 2000) descartar(clave, viejo)
      }
    },
  }
}
