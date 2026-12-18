/**
 * El mensaje de WhatsApp que acompaña la imagen del comprobante de asistencias. Puro: se prueba
 * sin base de datos. Se saluda por el primer nombre de quien recibe (el tutor si el alumno es
 * menor) y se resume el período en una línea.
 */

export type DatosMensajeAsistencias = {
  destinatario: string | null;
  alumno: string;
  periodo: number;
  /** «26 oct – 25 nov 2026». */
  fechas: string;
  /** Asistencias del período (sin reposiciones). */
  delPeriodo: number;
  reposiciones: number;
  reprogramadas: number;
};

const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;

export function primerNombre(nombre: string | null | undefined): string | null {
  const limpio = (nombre ?? "").trim();
  return limpio ? limpio.split(/\s+/)[0]! : null;
}

export function mensajeAsistencias(d: DatosMensajeAsistencias): string {
  const saludo = primerNombre(d.destinatario) ? `Hola, ${primerNombre(d.destinatario)} 👋` : "Hola 👋";
  const tomadas = d.delPeriodo + d.reposiciones;
  let detalle = n(tomadas, "clase tomada", "clases tomadas");
  if (d.reposiciones > 0) {
    detalle += ` (${d.delPeriodo} del período y ${d.reposiciones} de reposición)`;
  }
  if (d.reprogramadas > 0) detalle += ` y ${n(d.reprogramadas, "clase reprogramada", "clases reprogramadas")}`;
  return `${saludo} Te compartimos el registro de asistencias de *${d.alumno}* del *Período ${d.periodo}* `
    + `(${d.fechas}): ${detalle}.\n\n¡Gracias por tu confianza! 🎻\n— Academia de Música VioliniStar`;
}
