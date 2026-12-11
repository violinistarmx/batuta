import "server-only";

import { and, asc, desc, eq, gte, lt, notInArray, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  alumnos, ciclos, clases, docentes, inscripciones, instrumentos, planeaciones, programas, seguimientoVisto,
} from "@/db/schema/index";

/**
 * Seguimiento docente (solo dirección): qué planeaciones hay y cuáles faltan, por maestro, y cómo
 * van los alumnos de cada uno. Todo lee; solo `marcarSeguimientoVisto` escribe.
 */

export type FilaSeguimiento = {
  claseId: number;
  docenteId: number;
  docente: string;
  iniciaEn: Date;
  terminaEn: Date;
  estado: string;
  alumnoId: number;
  alumno: string;
  instrumento: string;
  programa: string;
  /** Posición de esta clase en su período y total contratado: «clase 3 de 4». */
  numero: number;
  de: number;
  planeacion: {
    id: number; objetivos: string | null; temas: string | null; evaluacion: string | null;
    documentoId: number | null; creadoEn: Date; actualizadoEn: Date | null;
  } | null;
};

/**
 * Las clases de la academia entre dos instantes con su planeación (o sin ella). No incluye las
 * canceladas ni las reprogramadas: no exigen nada.
 */
export function clasesParaSeguimiento(desde: Date, hasta: Date): FilaSeguimiento[] {
  const filas = db.select({
    claseId: clases.id,
    docenteId: clases.docenteId,
    docente: docentes.nombre,
    iniciaEn: clases.iniciaEn,
    terminaEn: clases.terminaEn,
    estado: clases.estado,
    alumnoId: alumnos.id,
    alumno: alumnos.nombre,
    instrumento: instrumentos.nombre,
    programa: programas.nombre,
    de: ciclos.clasesContratadas,
    // Posición entre las clases del período que cuentan (sin canceladas ni reprogramadas).
    numero: sql<number>`(
      SELECT count(*) FROM clases c2
      WHERE c2.ciclo_id = clases.ciclo_id
        AND c2.estado NOT IN ('cancelada', 'reprogramada')
        AND (c2.inicia_en < clases.inicia_en OR (c2.inicia_en = clases.inicia_en AND c2.id <= clases.id))
    )`,
    pId: planeaciones.id,
    pObjetivos: planeaciones.objetivos,
    pTemas: planeaciones.temas,
    pEvaluacion: planeaciones.evaluacion,
    pDocumento: planeaciones.documentoId,
    pCreada: planeaciones.creadoEn,
    pActualizada: planeaciones.actualizadoEn,
  })
    .from(clases)
    .innerJoin(inscripciones, eq(inscripciones.id, clases.inscripcionId))
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(docentes, eq(docentes.id, clases.docenteId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .innerJoin(ciclos, eq(ciclos.id, clases.cicloId))
    .leftJoin(planeaciones, eq(planeaciones.claseId, clases.id))
    .where(and(
      gte(clases.iniciaEn, desde), lt(clases.iniciaEn, hasta),
      notInArray(clases.estado, ["cancelada", "reprogramada"]),
    ))
    .orderBy(asc(clases.iniciaEn), asc(clases.id))
    .all();

  return filas.map((f) => ({
    claseId: f.claseId, docenteId: f.docenteId, docente: f.docente, iniciaEn: f.iniciaEn, terminaEn: f.terminaEn,
    estado: f.estado, alumnoId: f.alumnoId, alumno: f.alumno, instrumento: f.instrumento, programa: f.programa,
    numero: f.numero, de: f.de,
    planeacion: f.pId === null ? null : {
      id: f.pId, objetivos: f.pObjetivos, temas: f.pTemas, evaluacion: f.pEvaluacion,
      documentoId: f.pDocumento, creadoEn: f.pCreada!, actualizadoEn: f.pActualizada,
    },
  }));
}

/** Los maestros activos, con el teléfono al que se les escribe por WhatsApp. */
export function docentesParaSeguimiento() {
  return db.select({ id: docentes.id, nombre: docentes.nombre, telefono: docentes.telefono })
    .from(docentes).where(eq(docentes.activo, true)).orderBy(asc(docentes.nombre)).all();
}

export function docentePorId(id: number) {
  return db.select({ id: docentes.id, nombre: docentes.nombre, telefono: docentes.telefono })
    .from(docentes).where(eq(docentes.id, id)).get();
}

export type Novedad = {
  planeacionId: number; claseId: number; docente: string; alumno: string; claseEn: Date; subidaEn: Date; actualizada: boolean;
};

/** Planeaciones subidas o actualizadas después de `desde`; sin fecha, las de los últimos 14 días. */
export function novedadesDePlaneacion(desde: Date | null, ahora: Date): Novedad[] {
  const piso = desde ?? new Date(ahora.getTime() - 14 * 86_400_000);
  return db.select({
    planeacionId: planeaciones.id, claseId: clases.id, docente: docentes.nombre, alumno: alumnos.nombre,
    claseEn: clases.iniciaEn, creadoEn: planeaciones.creadoEn, actualizadoEn: planeaciones.actualizadoEn,
  })
    .from(planeaciones)
    .innerJoin(clases, eq(clases.id, planeaciones.claseId))
    .innerJoin(inscripciones, eq(inscripciones.id, clases.inscripcionId))
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(docentes, eq(docentes.id, planeaciones.docenteId))
    .where(or(gte(planeaciones.creadoEn, piso), gte(planeaciones.actualizadoEn, piso)))
    .orderBy(desc(sql`coalesce(${planeaciones.actualizadoEn}, ${planeaciones.creadoEn})`))
    .limit(40)
    .all()
    .map((f) => ({
      planeacionId: f.planeacionId, claseId: f.claseId, docente: f.docente, alumno: f.alumno, claseEn: f.claseEn,
      subidaEn: f.actualizadoEn ?? f.creadoEn, actualizada: f.actualizadoEn !== null && f.actualizadoEn > f.creadoEn,
    }));
}

export function seguimientoVistoEn(usuarioId: number): Date | null {
  return db.select({ v: seguimientoVisto.vistoEn }).from(seguimientoVisto)
    .where(eq(seguimientoVisto.usuarioId, usuarioId)).get()?.v ?? null;
}

export function marcarSeguimientoVisto(usuarioId: number, ahora: Date): void {
  db.insert(seguimientoVisto).values({ usuarioId, vistoEn: ahora })
    .onConflictDoUpdate({ target: seguimientoVisto.usuarioId, set: { vistoEn: ahora } }).run();
}

export type AvanceDeAlumno = {
  inscripcionId: number; alumnoId: number; alumno: string; programa: string; instrumento: string;
  ultimoEn: string | null; valoracion: string | null; notas: string | null; registros30Dias: number;
};

/** Cómo van los alumnos de un maestro: su último avance registrado y cuántos hay en el último mes. */
export function avancesDeDocente(docenteId: number, hoy: string): AvanceDeAlumno[] {
  const hace30 = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1, Number(hoy.slice(8, 10)) - 30))
    .toISOString().slice(0, 10);
  return db.select({
    inscripcionId: inscripciones.id, alumnoId: alumnos.id, alumno: alumnos.nombre, programa: programas.nombre,
    instrumento: instrumentos.nombre,
    ultimoEn: sql<string | null>`(SELECT p.fecha FROM progreso p WHERE p.inscripcion_id = inscripciones.id ORDER BY p.fecha DESC, p.id DESC LIMIT 1)`,
    valoracion: sql<string | null>`(SELECT p.valoracion FROM progreso p WHERE p.inscripcion_id = inscripciones.id ORDER BY p.fecha DESC, p.id DESC LIMIT 1)`,
    notas: sql<string | null>`(SELECT p.notas FROM progreso p WHERE p.inscripcion_id = inscripciones.id ORDER BY p.fecha DESC, p.id DESC LIMIT 1)`,
    registros30Dias: sql<number>`(SELECT count(*) FROM progreso p WHERE p.inscripcion_id = inscripciones.id AND p.fecha >= ${hace30})`,
  })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .where(and(eq(inscripciones.docenteId, docenteId), eq(inscripciones.estado, "activa")))
    .orderBy(asc(alumnos.nombre))
    .all();
}
