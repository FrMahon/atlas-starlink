// Qué es cada pieza del satélite, en palabras simples. Solo lo que está publicado; lo que no se sabe, se dice.
const GAS = { v1: 'gas kriptón', v15: 'gas kriptón', v2: 'gas argón', celular: 'gas argón' }

/** En el orden en que se recorren. */
const PARTES = {
  cuerpo: ['El cuerpo', 'Adentro van las computadoras y las baterías. Es chato para viajar apilado con decenas iguales en el mismo cohete.'],
  panel: ['Panel solar', 'Viaja plegado y se abre en el espacio. Da toda la electricidad y carga las baterías, que lo mantienen andando cuando pasa por la sombra de la Tierra.'],
  brazo: ['Brazos de los paneles', 'Mantienen los paneles lejos del cuerpo y los giran para que miren al sol.'],
  antena: ['Antenas planas', 'Son las que dan internet a las casas. No se mueven: la electrónica apunta la señal a cada usuario mientras el satélite pasa.'],
  celular: ['Antena para celulares', 'Es enorme para poder escuchar la señal débil de un teléfono común, en lugares donde no hay otra antena cerca.'],
  plato: ['Antenas de plato', 'Hablan con estaciones en tierra que están conectadas a la red. Giran para no perderlas de vista.'],
  laser: ['Láseres', 'Pasan datos a otros satélites con luz. Así llega internet al medio del mar, donde no hay estaciones cerca.'],
  motor: ['Motor', 'Empuja con {gas} y electricidad: muy suave, pero durante semanas. Lo sube hasta su órbita, esquiva otros objetos y al final lo hace bajar.'],
  rastreador: ['Cámaras de estrellas', 'Miran el cielo y reconocen las estrellas. Con eso el satélite sabe para dónde está apuntando.'],
  rueda: ['Ruedas de giro', 'Cuando una rueda gira para un lado, el satélite gira para el otro. Así se acomoda sin gastar gas.'],
  cobre: ['Cilindros de cobre', 'Se ven en las imágenes de SpaceX, pero no encontramos que haya contado para qué sirven.'],
}

export const ORDEN = Object.keys(PARTES)

export function explicar(parte, modelo) {
  const [nombre, texto] = PARTES[parte]
  return { nombre, texto: texto.replace('{gas}', GAS[modelo] ?? 'gas') }
}
