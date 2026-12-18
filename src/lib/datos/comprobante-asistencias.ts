import "server-only";

import { db } from "@/db";
import { configuracion } from "@/db/schema/index";
import type { Alcance } from "@/lib/auth/permisos";
import { alumnoPorId, tutoresDe } from "@/lib/datos/alumnos";
import { clasesDeInscripcion } from "@/lib/datos/clases";
import { ciclosDe, inscripcionPorId } from "@/lib/datos/inscripciones";
import { cobroDelPeriodo } from "@/lib/datos/periodos";
import { esMenorDeEdad, fechaLarga } from "@/lib/formato";
import { fechaCivil, horaCivil } from "@/lib/zona";

export type ClaseDelComprobante = {
  /** «3 de 8»; null en las canceladas y reprogramadas, que no cuentan. */
  numero: string | null;
  fecha: string;
  horario: string;
  estado: string;
  retardoMinutos: number;
  /** Sesión adeudada que se repuso en este período: no consume clases del período. */
  reposicion: boolean;
  observaciones: string | null;
  /** «Clase 3» o «Reposición». Una reprogramada lleva el número que toma la clase que la repone. */
  etiqueta: string;
  /** «24 oct» (para la tarjeta de la imagen). */
  fechaBreve: string;
};

/**
 * A quién se le manda el comprobante: el tutor responsable de pago si el alumno es menor (sin
 * fecha de nacimiento se trata como menor); si es adulto, el propio alumno.
 */
export function destinatarioDeAsistencias(alumnoId: number, alcance: Alcance) {
  const alumno = alumnoPorId(alumnoId, alcance);
  const esAdulto = !!alumno?.fechaNacimiento && !esMenorDeEdad(alumno.fechaNacimiento);
  const tutores = esAdulto ? [] : tutoresDe(alumnoId);
  const tutor = tutores.find((t) => t.esResponsablePago) ?? tutores[0] ?? null;
  return {
    tutor: tutor?.nombre ?? null,
    nombre: tutor?.nombre ?? alumno?.nombre ?? null,
    telefono: tutor?.whatsapp ?? tutor?.telefono ?? alumno?.telefono ?? null,
  };
}

/**
 * Todo lo que lleva el comprobante de asistencias de un período (una mensualidad del programa):
 * las clases con su asistencia, el resumen y, si quien lo pide puede ver cobros, el estado de la
 * mensualidad. Respeta el alcance: una inscripción fuera de alcance devuelve null (404).
 */
export function armarComprobanteAsistencias(
  inscripcionId: number, cicloId: number, alcance: Alcance, conPagos: boolean,
) {
  const insc = inscripcionPorId(inscripcionId, alcance);
  if (!insc) return null;
  const periodo = ciclosDe(insc.id).find((c) => c.id === cicloId);
  if (!periodo) return null;

  const dest = destinatarioDeAsistencias(insc.alumnoId, alcance);

  const deP = clasesDeInscripcion(insc.id).filter((c) => c.cicloId === periodo.id);
  let n = 0;
  const clases: ClaseDelComprobante[] = deP.map((c) => {
    const reposicion = c.origen === "extra";
    const cuenta = !reposicion && c.estado !== "cancelada" && c.estado !== "reprogramada";
    if (cuenta) n += 1;
    return {
      numero: cuenta ? `${n} de ${periodo.contratadas}` : null,
      fecha: fechaLarga(c.iniciaEn),
      horario: `${horaCivil(c.iniciaEn)}–${horaCivil(c.terminaEn)}`,
      estado: c.estado,
      retardoMinutos: c.retardoMinutos,
      reposicion,
      observaciones: c.observaciones,
      etiqueta: reposicion ? "Reposición" : `Clase ${cuenta ? n : n + 1}`,
      fechaBreve: fechaBreve(fechaCivil(c.iniciaEn)),
    };
  });
  const regulares = deP.filter((c) => c.origen !== "extra");
  const cuenta = (...e: string[]) => regulares.filter((c) => e.includes(c.estado)).length;

  const cfg = Object.fromEntries(db.select().from(configuracion).all().map((c) => [c.clave, c.valor]));
  const cobro = conPagos ? cobroDelPeriodo(periodo.id, insc.id) : null;

  return {
    insc, periodo, clases, cfg,
    alumnoNombre: insc.alumno,
    tutor: dest.tutor,
    telefono: dest.telefono,
    resumen: {
      contratadas: periodo.contratadas,
      asistio: cuenta("asistio"),
      faltas: cuenta("falta", "falta_justificada"),
      canceladas: cuenta("cancelada"),
      porImpartir: cuenta("programada"),
      reprogramadas: cuenta("reprogramada"),
      reposiciones: deP.length - regulares.length,
      reposicionesAsistidas: deP.filter((c) => c.origen === "extra" && c.estado === "asistio").length,
    },
    cobro,
    emisionIso: fechaCivil(new Date()),
    fechaBreveInicio: fechaBreve(periodo.iniciaEl),
    fechaBreveFin: `${fechaBreve(periodo.terminaEl)} ${periodo.terminaEl.slice(0, 4)}`,
    instagram: cfg.academia_instagram ? `@${cfg.academia_instagram.replace(/^@/, "")}` : "",
  };
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «2026-10-24» → «24 oct». */
export function fechaBreve(iso: string): string {
  const [, m = 1, d = 1] = iso.split("-").map(Number);
  return `${d} ${MESES_CORTOS[m - 1]}`;
}

export type ComprobanteAsistencias = NonNullable<ReturnType<typeof armarComprobanteAsistencias>>;
