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
};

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

  const alumno = alumnoPorId(insc.alumnoId, alcance);
  const esAdulto = !!alumno?.fechaNacimiento && !esMenorDeEdad(alumno.fechaNacimiento);
  const tutor = esAdulto ? null : (tutoresDe(insc.alumnoId).find((t) => t.esResponsablePago)
    ?? tutoresDe(insc.alumnoId)[0] ?? null);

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
    };
  });
  const regulares = deP.filter((c) => c.origen !== "extra");
  const cuenta = (...e: string[]) => regulares.filter((c) => e.includes(c.estado)).length;

  const cfg = Object.fromEntries(db.select().from(configuracion).all().map((c) => [c.clave, c.valor]));
  const cobro = conPagos ? cobroDelPeriodo(periodo.id, insc.id) : null;

  return {
    insc, periodo, clases, cfg,
    alumnoNombre: insc.alumno,
    tutor: tutor?.nombre ?? null,
    resumen: {
      contratadas: periodo.contratadas,
      asistio: cuenta("asistio"),
      faltas: cuenta("falta", "falta_justificada"),
      canceladas: cuenta("cancelada", "reprogramada"),
      porImpartir: cuenta("programada"),
      reposiciones: deP.length - regulares.length,
      reposicionesAsistidas: deP.filter((c) => c.origen === "extra" && c.estado === "asistio").length,
    },
    cobro,
    emisionIso: fechaCivil(new Date()),
    instagram: cfg.academia_instagram ? `@${cfg.academia_instagram.replace(/^@/, "")}` : "",
  };
}

export type ComprobanteAsistencias = NonNullable<ReturnType<typeof armarComprobanteAsistencias>>;
