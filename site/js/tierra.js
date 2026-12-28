// La Tierra: una esfera para verla de lejos y mosaicos nítidos que se cargan solo de cerca.
import * as THREE from 'three'
import { TOPE } from './materiales.js'

const COLUMNAS = 16, FILAS = 8
const LADO = 1350, BORDE = 4 // como los deja herramientas/texturas.py
const A_LA_VEZ = 6, SIN_USAR_MS = 4000

const VERTICE = /* glsl */ `
  uniform vec4 zona; varying vec2 vLocal, vMapa; varying vec3 vMundo;
  void main() {
    vLocal = uv; vMapa = zona.xy + uv * zona.zw; vMundo = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`

const FRAGMENTO = /* glsl */ `
  uniform sampler2D dia, noche, resplandor, nubes; uniform vec4 recorte; uniform vec3 sol;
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
    vec3 d = texture2D(dia, recorte.xy + vLocal * recorte.zw).rgb;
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

    // de noche: ámbar en rutas y pueblos, blanco solo en el centro de las ciudades, y un halo que las nubes difunden
    float foco = texture2D(noche, recorte.xy + vLocal * recorte.zw).r, halo = texture2D(resplandor, vMapa).r;
    vec3 brasa = mix(mix(vec3(1., .36, .08), vec3(1., .6, .24), smoothstep(.05, .6, foco)), vec3(1., .86, .64), smoothstep(.75, 1., foco));
    float fuerza = pow(foco, 1.35 + 1.5 * detalle) * 1.1; // de lejos las ciudades son puntos: sin esto no se verían
    vec3 deNoche = vec3(.003, .0065, .019) + dot(d, vec3(.3, .5, .2)) * vec3(.024, .045, .1) + nube * vec3(.009, .016, .036)
      + brasa * fuerza * (1. - .94 * nube) + vec3(1., .5, .19) * halo * halo * (.16 + .38 * nube);
    vec3 color = mix(deNoche, suelo, smoothstep(-.12, .16, alto));

    // el aire se ve de canto: azul de día, cobrizo donde está amaneciendo o anocheciendo
    float canto = pow(1. - max(dot(n, mira), 0.), 4.);
    vec3 aire = mix(vec3(.95, .4, .2), vec3(.28, .55, 1.), smoothstep(-.06, .16, alto));
    color += aire * canto * smoothstep(-.18, .25, alto) * .7;
    gl_FragColor = vec4(min(color, ${TOPE.toFixed(1)}), aparece); // ni el sol en el mar resplandece
    #include <colorspace_fragment>
  }`

const FRAGMENTO_AIRE = /* glsl */ `
  uniform vec3 sol; varying vec3 vMundo;
  void main() {
    vec3 n = normalize(vMundo);
    float borde = pow(max(-dot(n, normalize(cameraPosition - vMundo)), 0.), 3.2);
    float claro = smoothstep(-.3, .35, dot(n, sol));
    vec3 color = mix(vec3(.9, .38, .22), vec3(.28, .55, 1.), claro) * borde * claro * 2.2;
    // alrededor del sol, el aire se enciende: naranja pegado al suelo y azul más arriba
    vec3 hacia = normalize(vMundo - cameraPosition);
    float altura = max(length(cross(cameraPosition, hacia)) - 1., 0.);
    vec3 alba = mix(vec3(1., .42, .12), vec3(.3, .58, 1.), smoothstep(.001, .013, altura));
    float solAlto = dot(cameraPosition, sol) < 0. ? length(cross(cameraPosition, sol)) - 1. : 1.; // con el sol lejos del horizonte no hay amanecer
    color += alba * exp(-altura * 110.) * pow(max(dot(hacia, sol), 0.), 90.) * 1.1 * smoothstep(.07, .02, solAlto);
    gl_FragColor = vec4(min(color, ${TOPE.toFixed(1)}), 1.);
    #include <colorspace_fragment>
  }`

export function crearTierra(sol, { chico, anisotropia, subir, compilar }) {
  const grupo = new THREE.Group()
  // las fotos se descomprimen aparte: hacerlo al dibujar trababa la imagen
  const cargador = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' })
  /** Las grises (luces, resplandor, nubes) ocupan un solo canal: un cuarto de memoria. */
  const crear = (gris, imagen) => {
    const textura = Object.assign(new THREE.Texture(imagen), gris ? { format: THREE.RedFormat } : { colorSpace: THREE.SRGBColorSpace })
    textura.anisotropy = anisotropia
    textura.needsUpdate = true
    return textura
  }
  const medida = chico ? 'chica' : 'grande'
  const comunes = { sol, nubes: { value: null }, hayNubes: { value: 0 }, detalle: { value: 0 }, resplandor: { value: null } }, dia = { value: null }, noche = { value: null }

  grupo.add(new THREE.Mesh(
    new THREE.SphereGeometry(.9992, 160, 80),
    new THREE.ShaderMaterial({
      vertexShader: VERTICE, fragmentShader: FRAGMENTO,
      uniforms: {
        ...comunes, dia, noche, aparece: { value: 1 },
        zona: { value: new THREE.Vector4(0, 0, 1, 1) },
        recorte: { value: new THREE.Vector4(0, 0, 1, 1) },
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

  /** Las fotos de la Tierra entera. Ya en la placa se sueltan: descomprimidas ocupan 110 MB. Avisa cuando está todo menos las nubes, que pesan y pueden entrar después. */
  function traerEnteras() {
    const pedidas = [
      [dia, `img/dia-${medida}.webp`, false], [noche, `img/noche-${medida}.webp`, true], [comunes.resplandor, 'img/resplandor.webp', true],
      // si las nubes de ayer no están, la Tierra se ve despejada
      [comunes.nubes, 'datos/nubes.webp', true, nubes => { nubes.wrapS = THREE.RepeatWrapping; comunes.hayNubes.value = 1 }, () => {}],
    ].map(([uniforme, archivo, gris, alLlegar, alFallar]) => {
      uniforme.value = null
      return cargador.loadAsync(archivo).then(imagen => {
        const textura = Object.assign(crear(gris, imagen), { onUpdate: () => imagen.close() })
        subir(textura)
        uniforme.value = textura
        alLlegar?.(textura)
      }).catch(alFallar ?? console.warn)
    })
    return Promise.all(pedidas.slice(0, 3))
  }
  const lista = traerEnteras()

  // ---- mosaicos
  const mosaicos = new Map(), maximo = chico ? 14 : 32 // cada uno ocupa unos 12 MB en la placa; con más solo se afina el borde, que se ve de canto
  const porSubir = [] // van a la placa de a uno por cuadro
  let cargando = 0
  const centros = []
  for (let fila = 0; fila < FILAS; fila++) {
    for (let columna = 0; columna < COLUMNAS; columna++) {
      const theta = (fila + .5) / FILAS * Math.PI, phi = (columna + .5) / COLUMNAS * 2 * Math.PI
      centros.push({ columna, fila, centro: new THREE.Vector3(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)) })
    }
  }
  const total = LADO + 2 * BORDE, RECORTE = new THREE.Vector4(BORDE / total, BORDE / total, LADO / total, LADO / total)

  async function cargar({ columna, fila }, clave) {
    const mosaico = { usado: performance.now(), malla: null }
    mosaicos.set(clave, mosaico)
    cargando++
    try {
      const imagenes = await Promise.all(['dia', 'noche'].map(n => cargador.loadAsync(`img/mosaicos/${n}-${columna}-${fila}.webp`)))
      const [dia, noche] = await Promise.all(imagenes.map((imagen, i) => new Promise(lista => {
        const textura = crear(i === 1, imagen)
        porSubir.push(() => { subir(textura); imagen.close(); lista(textura) })
      })))
      const malla = new THREE.Mesh(
        new THREE.SphereGeometry(1, 28, 28, columna / COLUMNAS * 2 * Math.PI, 2 * Math.PI / COLUMNAS, fila / FILAS * Math.PI, Math.PI / FILAS),
        new THREE.ShaderMaterial({
          vertexShader: VERTICE, fragmentShader: FRAGMENTO, transparent: true,
          uniforms: {
            ...comunes, dia: { value: dia }, noche: { value: noche }, aparece: { value: 0 },
            zona: { value: new THREE.Vector4(columna / COLUMNAS, 1 - (fila + 1) / FILAS, 1 / COLUMNAS, 1 / FILAS) },
            recorte: { value: RECORTE },
          },
        }),
      )
      malla.renderOrder = -1 // antes que satélites y estelas
      await compilar(malla)
      if (mosaicos.get(clave) !== mosaico) return soltar(malla) // la placa se reinició mientras se armaba
      mosaico.malla = malla
      grupo.add(malla)
    } catch {
      // sin este mosaico se sigue viendo la imagen entera; se reintenta más tarde
      setTimeout(() => { if (mosaicos.get(clave) === mosaico) mosaicos.delete(clave) }, 15_000)
    } finally {
      cargando--
    }
  }

  function soltar(malla) {
    grupo.remove(malla)
    malla.geometry.dispose()
    malla.material.uniforms.dia.value.dispose()
    malla.material.uniforms.noche.value.dispose()
    malla.material.dispose()
  }

  return {
    grupo, lista,
    /** La placa se reinició y perdió las fotos: se vuelven a pedir todas. */
    olvidar() {
      for (const { malla } of mosaicos.values()) if (malla) soltar(malla)
      mosaicos.clear()
      traerEnteras()
    },
    /** Trae los mosaicos que hacen falta desde donde está la cámara. */
    acercar(camara) {
      porSubir.shift()?.()
      const distancia = camara.length()
      comunes.detalle.value = THREE.MathUtils.clamp((2 - distancia) / .7, 0, 1)
      for (const { malla } of mosaicos.values()) {
        if (malla) malla.material.uniforms.aparece.value = Math.min(malla.material.uniforms.aparece.value + .05, 1)
      }
      for (const [clave, mosaico] of mosaicos) if (mosaico.malla && performance.now() - mosaico.usado > SIN_USAR_MS) { soltar(mosaico.malla); mosaicos.delete(clave) }
      if (distancia > 2.7) return
      const direccion = camara.clone().normalize()
      const horizonte = Math.acos(1 / distancia) + .16
      const visibles = centros.map((c, clave) => ({ ...c, clave, angulo: c.centro.angleTo(direccion) }))
        .filter(c => c.angulo < horizonte).sort((a, b) => a.angulo - b.angulo).slice(0, maximo)
      for (const c of visibles) {
        const mosaico = mosaicos.get(c.clave)
        if (mosaico) mosaico.usado = performance.now()
        else if (cargando < A_LA_VEZ && mosaicos.size < maximo) cargar(c, c.clave)
      }
    },
  }
}
