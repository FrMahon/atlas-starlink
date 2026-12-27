// Qué es cada parte del satélite, en palabras simples, y qué se sabe de ella. Solo entra lo que está publicado, con su fuente; lo que no, se dice.
// Para sumar un dato hay que haber leído la fuente. La página de tecnología no nombra el modelo, pero lo que cuenta es el V2 Mini: dos paneles, argón y cinco antenas.

/** De dónde sale cada dato. estado: official, lo publicó SpaceX; filing, lo presentó a la FCC. Sin fuente es undisclosed. */
const FUENTES = {
  tecnologia: { nombre: 'Starlink, página de tecnología', url: 'https://starlink.com/technology', estado: 'official' },
  reentrada: { nombre: 'Starlink, cómo se queman al volver', url: 'https://starlink.com/public-files/Starlink_Approach_to_Satellite_Demisability.pdf', estado: 'official' },
  gen2: { nombre: 'Starlink, segunda generación', url: 'https://starlink.com/public-files/Gen2StarlinkSatellites.pdf', estado: 'official' },
  propulsor: { nombre: 'SpaceX en X, 2023', url: 'https://x.com/SpaceX/status/1629948869239873538', estado: 'official' },
  mensaje: { nombre: 'SpaceX, primer mensaje de texto', url: 'https://api.starlink.com/public-files/DIRECT_TO_CELL_FIRST_TEXT_UPDATE.pdf', estado: 'official' },
  inversores: { nombre: 'SpaceX, presentación a inversores de 2026', url: 'https://content.spacex.com/cms-assets/FINAL_Documents%20and%20Updates/SpaceX_IPO_Roadshow_Final.pdf', estado: 'official' },
  prensa: { nombre: 'SpaceX en 2019, contado por AmericaSpace', url: 'https://www.americaspace.com/2019/11/11/spacex-launches-falcon-9-on-record-setting-mission/', estado: 'official' },
  medidas: { nombre: 'Carta de SpaceX a la FCC, 2022', url: 'https://planet4589.org/astro/starsim/papers/StarGen2.pdf', estado: 'filing' },
  pedido: { nombre: 'Pedido de SpaceX y T-Mobile a la FCC, 2023', url: 'https://cdn.arstechnica.net/wp-content/uploads/2023/05/SpaceX-T-Mobile-Technical-Narrative.pdf', estado: 'filing' },
}
export const ESTADOS = { official: 'Publicado por SpaceX', filing: 'Presentado a la FCC', undisclosed: 'No publicado' }

const V1 = ['v1', 'v15'], V2 = ['v2', 'celular'], V3 = ['v3']
const CONECTOR = ['Conector y cables']

/**
 * En el orden en que se recorren.
 * sabido y callado: [texto, fuente, modelos]; sin modelos, vale para todos. piezas: [nombre, fuente, modelos]; con fuente, SpaceX dijo que esa pieza existe.
 */
const PARTES = {
  cuerpo: {
    nombre: 'El cuerpo', texto: 'Adentro van las computadoras y las baterías. Es chato para viajar apilado con decenas iguales en el mismo cohete.',
    sabido: [
      ['Es un panel plano, pensado para apilarse en el Falcon 9.', 'tecnologia', V2],
      ['Mide 4,1 por 2,7 metros.', 'medidas', V2],
      ['Lleva una batería de alta capacidad.', 'tecnologia', V2],
      ['La batería, el módem y la computadora de vuelo están entre las piezas que nombra SpaceX.', 'inversores', [...V2, ...V3]],
      ['Lleva una película espejada y una pintura negra, hechas por SpaceX, para brillar menos en el cielo.', 'gen2', V2],
      ['Es un panel plano y compacto.', 'prensa', V1],
    ],
    callado: ['Qué aleaciones usa la estructura y en qué porcentajes.', 'La lista de piezas, los chips y cómo está armada la electrónica.', 'La química y la capacidad de la batería.'],
    piezas: {
      estructura: ['Estructura'], cubierta: ['Tapas de arriba'], pelicula: ['Película espejada', 'gen2', V2], bateria: ['Baterías', 'inversores'], computadora: ['Computadora de vuelo', 'inversores'],
      modem: ['Módem', 'inversores'], equipo: ['Equipos del lomo'], aislante: ['Aislante térmico'], sensor: ['Sensores de sol'], traba: ['Trabas para apilarlos'], conector: CONECTOR,
    },
  },
  panel: {
    nombre: 'Panel solar', texto: 'Viaja plegado y se abre en el espacio. Da toda la electricidad y carga las baterías, que lo mantienen andando cuando pasa por la sombra de la Tierra.',
    sabido: [
      ['Son dos, y el aire que queda a esa altura empuja parejo en los dos.', 'tecnologia', V2],
      ['Cada uno mide 12,8 por 4,1 metros.', 'medidas', V2],
      ['Las celdas son de silicio.', 'reentrada', V2],
      ['Es uno solo, de 8,1 por 2,8 metros en la versión más chica que declaró.', 'medidas', ['v15']],
    ],
    callado: ['Cuánta electricidad da y qué tipo exacto de celda usa.', 'Cómo son las bisagras y el mecanismo que lo abre.', ['Las medidas finales: las de 2022 eran de una versión anterior.', V3]],
    piezas: { celda: ['Celdas', 'reentrada', V2], dorso: ['Lámina de atrás'], marco: ['Marcos y largueros'], bisagra: ['Bisagras'], conector: CONECTOR },
  },
  brazo: {
    nombre: 'Brazos de los paneles', texto: 'Mantienen los paneles lejos del cuerpo y los giran para que miren al sol.',
    sabido: [['Los paneles giran con actuadores.', 'inversores', [...V2, ...V3]], ['Puede correr los paneles para reflejar menos luz hacia la Tierra.', 'gen2', V2]],
    callado: ['Cómo es el mecanismo por dentro y de qué material son los brazos.'],
    piezas: { actuador: ['Actuador que lo gira', 'inversores'], barra: ['Barras'], bisagra: ['Codos'], conector: CONECTOR },
  },
  antena: {
    nombre: 'Antenas planas', texto: 'Son las que dan internet a las casas. No se mueven: la electrónica apunta la señal a cada usuario mientras el satélite pasa.',
    sabido: [['Son cinco antenas de matriz en fase, en banda Ku.', 'tecnologia', V2], ['Son cuatro antenas de matriz en fase.', 'prensa', V1]],
    callado: ['Cuántos elementos tiene cada una y qué chips los manejan.', 'De qué material es la placa.', ['Cuántas lleva este modelo.', V3]],
    piezas: { cara: ['Cara con los elementos', 'tecnologia', V2], circuito: ['Placa de circuitos'], disipador: ['Disipador'], conector: CONECTOR },
  },
  celular: {
    nombre: 'Antena para celulares', texto: 'Es enorme para poder escuchar la señal débil de un teléfono común, en lugares donde no hay otra antena cerca.',
    sabido: [
      ['Mide 2,7 por 2,3 metros.', 'mensaje'],
      ['Lleva chips diseñados por SpaceX y un módem LTE que trabaja como una torre de celular.', 'mensaje'],
      ['Forma los haces con una matriz en fase y procesa la señal a bordo. Ganancia máxima: 38 dBi.', 'pedido'],
    ],
    callado: ['Cuántos elementos tiene y cómo son los chips.', 'Cómo se despliega y de qué está hecha.'],
    piezas: { cara: ['Cara con los elementos', 'mensaje'], circuito: ['Placa de circuitos', 'mensaje'], marco: ['Marco'], celosia: ['Celosía que la sostiene'], bisagra: ['Bisagras'], conector: CONECTOR },
  },
  plato: {
    nombre: 'Antenas de plato', texto: 'Hablan con estaciones en tierra que están conectadas a la red. Giran para no perderlas de vista.',
    sabido: [
      ['Son tres antenas de doble banda: Ka y E.', 'tecnologia', V2],
      ['El módem va en una caja con tapa de aluminio. Una de 2,5 kg llegó al suelo en Canadá en 2024.', 'reentrada', ['celular']],
      ['Lleva antenas para hablar con las estaciones.', 'inversores', V3],
    ],
    callado: ['El diámetro, el material del plato y cómo giran.'],
    piezas: { reflector: ['Plato'], foco: ['Foco'], giro: ['Motores de giro'], modem: ['Módem con tapa de aluminio', 'reentrada', ['celular']], soporte: ['Soporte'], conector: CONECTOR },
  },
  laser: {
    nombre: 'Láseres', texto: 'Pasan datos a otros satélites con luz. Así llega internet al medio del mar, donde no hay estaciones cerca.',
    sabido: [['Son tres por satélite, de hasta 200 Gbps.', 'tecnologia', V2], ['Lleva láseres para hablar con otros satélites.', 'inversores', V3]],
    callado: ['De qué son los espejos y qué potencia tiene el láser.', 'Cómo es la óptica por dentro y cómo larga el calor.', ['Cuántos lleva este modelo.', ['v15', ...V3]]],
    piezas: { carcasa: ['Caja de la electrónica'], telescopio: ['Telescopio'], lente: ['Lente'], parasol: ['Parasol'], giro: ['Base que lo apunta'], disipador: ['Disipador'], soporte: ['Soporte'], conector: CONECTOR },
  },
  motor: {
    nombre: 'Motor', texto: 'Empuja con {gas} y electricidad: muy suave, pero durante semanas. Lo sube hasta su órbita, esquiva otros objetos y al final lo hace bajar.',
    sabido: [
      ['Es un motor Hall de argón. Fue el primero de argón que voló al espacio.', 'tecnologia', V2],
      ['Empuja 170 milinewtons, usa 4,2 kW y pesa 2,1 kg. Su impulso específico es de 2.500 segundos.', 'propulsor', V2],
      ['El cátodo va en el centro.', 'propulsor', V2],
      ['Funciona con kriptón.', 'prensa', V1],
      ['Lleva propulsión iónica.', 'inversores', V3],
    ],
    callado: ['De qué son el canal y los imanes.', 'Cuánto gas lleva y cómo es el tanque.', 'Cuántos motores tiene.', ['Qué gas usa.', V3]],
    piezas: {
      canal: ['Canal por donde sale el gas'], catodo: ['Cátodo', 'propulsor', V2], anodo: ['Ánodo'], iman: ['Imanes'], carcasa: ['Carcasa'], aislante: ['Aislante térmico'], gas: ['Válvula y caño del gas'], tanque: ['Tanque de gas'], soporte: ['Soporte'],
    },
  },
  rastreador: {
    nombre: 'Cámaras de estrellas', texto: 'Miran el cielo y reconocen las estrellas. Con eso el satélite sabe para dónde está apuntando.',
    sabido: [['Las diseñó SpaceX. Le dicen al satélite dónde está, a qué altura y cómo está orientado.', 'tecnologia', V2], ['Las fabrica SpaceX.', 'prensa', V1]],
    callado: ['Cuántas lleva, qué sensor usan y qué precisión tienen.'],
    piezas: { optica: ['Lente'], parasol: ['Parasol'], carcasa: ['Sensor y electrónica'], disipador: ['Disipador'], soporte: ['Soporte'], conector: CONECTOR },
  },
  rueda: {
    nombre: 'Ruedas de giro', texto: 'Cuando una rueda gira para un lado, el satélite gira para el otro. Así se acomoda sin gastar gas.',
    sabido: [
      ['Son cuatro. Si una falla, las otras siguen: es un repuesto que ya está andando.', 'tecnologia', V2],
      ['El volante es de aluminio y se quema entero al volver a la Tierra.', 'tecnologia', V2],
      ['Lleva ruedas de reacción.', 'inversores', V3],
    ],
    callado: ['El peso, la velocidad y la aleación del volante.', 'Dónde van y con qué inclinación.', ['El dato del volante de aluminio es del satélite actual; de este modelo no lo confirmamos.', [...V1, ...V3]]],
    piezas: { volante: ['Volante', 'tecnologia', V2], eje: ['Eje y rodamientos'], bobina: ['Motor eléctrico'], carcasa: ['Carcasa'], soporte: ['Soporte inclinado'], conector: CONECTOR },
  },
  cobre: {
    nombre: 'Cilindros de cobre', texto: 'Se ven en las imágenes de SpaceX, pero no encontramos que haya contado para qué sirven.',
    sabido: [], callado: ['Qué son y para qué sirven.'], piezas: { cilindro: ['Cilindro'], soporte: ['Soporte'] },
  },
}
const GAS = { v1: 'gas kriptón', v15: 'gas kriptón', v2: 'gas argón', celular: 'gas argón' }

export const ORDEN = Object.keys(PARTES)

const vale = (modelos, modelo) => !modelos || modelos.includes(modelo)

/** Si SpaceX confirmó que ese modelo lleva esa pieza. No dice nada de la forma: los planos no están publicados. */
export function estadoDe(parte, pieza, modelo) {
  const [, fuente, modelos] = PARTES[parte].piezas[pieza]
  return fuente && vale(modelos, modelo) ? FUENTES[fuente].estado : 'undisclosed'
}

export function explicar(parte, modelo) {
  const { nombre, texto, sabido, callado } = PARTES[parte]
  return {
    nombre, texto: texto.replace('{gas}', GAS[modelo] ?? 'gas'),
    sabido: sabido.filter(([, , modelos]) => vale(modelos, modelo)).map(([dato, fuente]) => ({ dato, fuente: FUENTES[fuente].nombre, url: FUENTES[fuente].url, estado: FUENTES[fuente].estado })),
    callado: callado.map(c => [].concat(c)).filter(([, modelos]) => vale(modelos, modelo)).map(([dato]) => dato),
  }
}
export const nombrePieza = (parte, pieza) => PARTES[parte].piezas[pieza][0]
