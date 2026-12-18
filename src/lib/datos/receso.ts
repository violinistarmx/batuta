import "server-only";

import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { recalcularPeriodosDeInscripcion } from "@/lib/datos/fechas-periodo";
import { clases, inscripciones, instrumentos, programas, docentes } from "@/db/schema/index";
import {
  motivoParaRechazarReceso, motivoParaRechazarReincorporacion, type DatosReceso,
} from "@/lib/dominio/receso";

export type InscripcionParaReceso = {
  id: number;
  programa: string;
  instrumento: string;
  docente: string;
  estado: "activa" | "suspendida" | "finalizada" | "cancelada";
  recesoDesde: string | null;
  recesoHasta: string | null;
  recesoMotivo: string | null;
  clasesFuturas: number;
  titularConIntegrantes: boolean;
};

/** Las inscripciones de un alumno que están activas o en receso, con lo que importa para decidir. */
export function inscripcionesParaReceso(alumnoId: number, ahora = new Date()): InscripcionParaReceso[] {
  return db.select({
    id: inscripciones.id,
    programa: programas.nombre,
    instrumento: instrumentos.nombre,
    docente: docentes.nombre,
    estado: inscripciones.estado,
    recesoDesde: inscripciones.recesoDesde,
    recesoHasta: inscripciones.recesoHasta,
    recesoMotivo: inscripciones.recesoMotivo,
    clasesFuturas: sql<number>`(
      SELECT count(*) FROM clases c WHERE c.inscripcion_id = inscripciones.id
        AND c.estado = 'programada' AND c.inicia_en >= ${Math.floor(ahora.getTime() / 1000)}
    )`,
    titularConIntegrantes: sql<number>`EXISTS (
      SELECT 1 FROM inscripciones cub WHERE cub.cubierta_por_id = inscripciones.id AND cub.estado = 'activa'
    )`,
  })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .innerJoin(docentes, eq(docentes.id, inscripciones.docenteId))
    .where(and(eq(inscripciones.alumnoId, alumnoId), inArray(inscripciones.estado, ["activa", "suspendida"])))
    .orderBy(asc(programas.orden), asc(inscripciones.id))
    .all()
    .map((f) => ({ ...f, titularConIntegrantes: Boolean(f.titularConIntegrantes) }));
}

/**
 * Pone en receso académico las inscripciones elegidas de un alumno. Todo o nada.
 *
 * El alumno no se da de baja: su expediente, sus pagos y sus créditos se conservan. Lo que cambia es
 * que su inscripción deja de estar «activa», y por eso desaparece de «Por renovar» y no se le generan
 * cargos nuevos. Las clases agendadas a partir de ahora se cancelan (sin consumir créditos ni pagar al
 * maestro) solo si quien lo hace lo pide expresamente.
 */
export function ponerEnReceso(
  alumnoId: number, inscripcionIds: number[], d: DatosReceso, cancelarClases: boolean, ahora = new Date(),
): { inscripciones: number; clasesCanceladas: number } {
  return db.transaction((tx) => {
    let canceladas = 0;
    for (const id of inscripcionIds) {
      const i = tx.select({ id: inscripciones.id, estado: inscripciones.estado, alumnoId: inscripciones.alumnoId })
        .from(inscripciones).where(eq(inscripciones.id, id)).get();
      if (!i || i.alumnoId !== alumnoId) throw new Error("Una de las inscripciones no es de este alumno.");

      const futuras = tx.select({ id: clases.id }).from(clases)
        .where(and(eq(clases.inscripcionId, id), eq(clases.estado, "programada"), gte(clases.iniciaEn, ahora))).all();
      const conIntegrantes = (tx.select({ n: sql<number>`count(*)` }).from(inscripciones)
        .where(and(eq(inscripciones.cubiertaPorId, id), eq(inscripciones.estado, "activa"))).get()?.n ?? 0) > 0;

      const motivo = motivoParaRechazarReceso({
        estado: i.estado, titularConIntegrantes: conIntegrantes, clasesFuturas: futuras.length, cancelarClases,
      });
      if (motivo) throw new Error(motivo);

      // programada → cancelada no mueve créditos: el libro mayor no se toca.
      for (const c of futuras) {
        tx.update(clases).set({
          estado: "cancelada", observaciones: `Receso académico: ${d.motivo}`, registradoEn: new Date(),
        }).where(eq(clases.id, c.id)).run();
        canceladas++;
      }
      if (futuras.length > 0) recalcularPeriodosDeInscripcion(id, tx);
      tx.update(inscripciones).set({
        estado: "suspendida", recesoDesde: d.desde, recesoHasta: d.hasta, recesoMotivo: d.motivo,
      }).where(eq(inscripciones.id, id)).run();
    }
    return { inscripciones: inscripcionIds.length, clasesCanceladas: canceladas };
  });
}

/** Regresa una inscripción de receso a activa. Su período y sus créditos siguen donde estaban. */
export function reincorporar(alumnoId: number, inscripcionId: number): void {
  db.transaction((tx) => {
    const i = tx.select({
      estado: inscripciones.estado, alumnoId: inscripciones.alumnoId, cubiertaPorId: inscripciones.cubiertaPorId,
    }).from(inscripciones).where(eq(inscripciones.id, inscripcionId)).get();
    if (!i || i.alumnoId !== alumnoId) throw new Error("La inscripción no es de este alumno.");

    const titular = i.cubiertaPorId === null ? null
      : tx.select({ estado: inscripciones.estado }).from(inscripciones)
          .where(eq(inscripciones.id, i.cubiertaPorId)).get();

    const motivo = motivoParaRechazarReincorporacion({
      estado: i.estado, titularEnReceso: titular?.estado === "suspendida",
    });
    if (motivo) throw new Error(motivo);

    tx.update(inscripciones).set({
      estado: "activa", recesoDesde: null, recesoHasta: null, recesoMotivo: null,
    }).where(eq(inscripciones.id, inscripcionId)).run();
  });
}
