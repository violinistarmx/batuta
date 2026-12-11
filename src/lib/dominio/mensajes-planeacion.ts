/**
 * Mensajes de WhatsApp que dirección le manda a un maestro para pedirle las planeaciones que faltan.
 * Son ocho, con el mismo fondo y distinto tono, para no mandar siempre el mismo texto.
 *
 * Todos llevan lo que el maestro necesita para ubicar la clase —el día y la hora, el alumno y el
 * número de clase del período— y terminan agradeciendo la información, que sirve para coordinarla
 * con los padres y tutores y que puedan ver el avance y el progreso de sus hijos.
 */

import { fechaConDia } from "./comprobante.ts";

export type ClasePendiente = {
  /** Fecha civil de la clase, «2026-12-14». */
  fecha: string;
  /** Hora ya formateada: «4:00 p. m.». */
  hora: string;
  alumno: string;
  /** Número de clase dentro del período y total del período: «clase 3 de 4». */
  numero: number;
  de: number;
};

/** «• Lunes 14 de diciembre · 4:00 p. m. · Ana Pérez · clase 3 de 4» */
export function lineaDePendiente(c: ClasePendiente): string {
  return `• ${fechaConDia(c.fecha)} · ${c.hora} · ${c.alumno} · clase ${c.numero} de ${c.de}`;
}

type Datos = { nombre: string; lista: string; varias: boolean };

const GRACIAS = "Agradezco mucho que me puedas hacer llegar esa información para poder coordinarla con los padres y tutores, y que ellos puedan visualizar el avance y el progreso de sus hijos.";

const clase = (v: boolean) => (v ? "las siguientes clases" : "la siguiente clase");

export const MENSAJES_PLANEACION: { id: number; nombre: string; construir: (d: Datos) => string }[] = [
  {
    id: 1, nombre: "Cordial",
    construir: (d) => [
      `Hola, ${d.nombre} 😊 ¡Espero que estés muy bien!`,
      `Te escribo para pedirte que subas al sistema la planeación de ${clase(d.varias)}:`,
      "", d.lista, "",
      `${GRACIAS} 🎶 ¡Muchas gracias!`,
    ].join("\n"),
  },
  {
    id: 2, nombre: "Breve",
    construir: (d) => [
      `Hola, ${d.nombre}. Falta en el sistema la planeación de ${clase(d.varias)}:`,
      "", d.lista, "",
      `¿Me ayudas a ${d.varias ? "subirlas" : "subirla"}? ${GRACIAS} ¡Gracias!`,
    ].join("\n"),
  },
  {
    id: 3, nombre: "Recordatorio amable",
    construir: (d) => [
      `¡Hola, ${d.nombre}! Un recordatorio amistoso: todavía no aparece en el sistema la planeación de ${clase(d.varias)}:`,
      "", d.lista, "",
      `Cuando tengas un momento, ¿podrías ${d.varias ? "subirlas" : "subirla"}? ${GRACIAS} 🙏🏻`,
    ].join("\n"),
  },
  {
    id: 4, nombre: "Pensando en los padres",
    construir: (d) => [
      `Hola, ${d.nombre}, buen día. Los padres y tutores nos preguntan con frecuencia por el avance de sus hijos, y la planeación es lo que nos permite mostrárselos.`,
      `Aún no tenemos la de ${clase(d.varias)}:`,
      "", d.lista, "",
      `${GRACIAS} ¡Mil gracias por tu apoyo! 🎻`,
    ].join("\n"),
  },
  {
    id: 5, nombre: "Cierre de semana",
    construir: (d) => [
      `Hola, ${d.nombre} 👋 Estamos cerrando la semana y quiero dejar al día las planeaciones. Nos hace falta la de ${clase(d.varias)}:`,
      "", d.lista, "",
      `${GRACIAS} ¡Que tengas una excelente semana! ✨`,
    ].join("\n"),
  },
  {
    id: 6, nombre: "Clases ya impartidas",
    construir: (d) => [
      `Hola, ${d.nombre}. Te escribo porque ${d.varias ? "hay clases que ya se impartieron y su planeación aún no está" : "hay una clase que ya se impartió y su planeación aún no está"} en el sistema:`,
      "", d.lista, "",
      `Te pido por favor que ${d.varias ? "las subas" : "la subas"} lo antes posible. ${GRACIAS} 🙏🏻`,
    ].join("\n"),
  },
  {
    id: 7, nombre: "Agradecimiento primero",
    construir: (d) => [
      `Hola, ${d.nombre} 😊 Gracias por todo tu trabajo y tu entrega con nuestros alumnos.`,
      `Para completar su seguimiento nos falta la planeación de ${clase(d.varias)}:`,
      "", d.lista, "",
      `${GRACIAS} ¡Eres parte fundamental de este proceso! 🎶`,
    ].join("\n"),
  },
  {
    id: 8, nombre: "Formal",
    construir: (d) => [
      `Hola, ${d.nombre}:`,
      `De acuerdo con el seguimiento académico de la academia, está pendiente de registro la planeación de ${clase(d.varias)}:`,
      "", d.lista, "",
      `${GRACIAS} Quedo atento a tu respuesta. Saludos cordiales.`,
    ].join("\n"),
  },
];

/** Arma el mensaje de la variante elegida (1 a 8) para un maestro y sus clases pendientes. */
export function armarMensajePlaneacion(variante: number, docente: string, clases: readonly ClasePendiente[]): string {
  const m = MENSAJES_PLANEACION.find((x) => x.id === variante) ?? MENSAJES_PLANEACION[0]!;
  return m.construir({
    nombre: docente.trim().split(/\s+/)[0] ?? docente,
    lista: clases.map(lineaDePendiente).join("\n"),
    varias: clases.length > 1,
  });
}

/**
 * Una variante para empezar, que cambia con el maestro y con la fecha: así no se manda siempre el
 * mismo texto aunque no se elija. La dirección puede cambiarla antes de enviar.
 */
export function varianteSugerida(docenteId: number, fecha: string): number {
  const dias = Math.floor(Date.UTC(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)) - 1, Number(fecha.slice(8, 10))) / 86_400_000);
  return ((docenteId + dias) % MENSAJES_PLANEACION.length) + 1;
}
