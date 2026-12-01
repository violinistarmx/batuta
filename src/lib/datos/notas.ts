import "server-only";

import { and, asc, desc, eq, like, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { notasDireccion } from "@/db/schema/index";
import type { DatosNota, TipoNota } from "@/lib/dominio/notas";

/**
 * Notas de dirección. TODA consulta lleva el `usuarioId` de quien pregunta: una nota solo existe
 * para su dueño, así que conocer el id de otra no sirve para leerla, editarla ni borrarla.
 */

export type NotaDeDireccion = {
  id: number;
  tipo: TipoNota;
  titulo: string | null;
  contenido: string;
  fijada: boolean;
  hecha: boolean;
  creadoEn: Date;
  actualizadoEn: Date;
};

const COLUMNAS = {
  id: notasDireccion.id,
  tipo: notasDireccion.tipo,
  titulo: notasDireccion.titulo,
  contenido: notasDireccion.contenido,
  fijada: notasDireccion.fijada,
  hecha: notasDireccion.hecha,
  creadoEn: notasDireccion.creadoEn,
  actualizadoEn: notasDireccion.actualizadoEn,
};

/** Las fijadas primero, lo pendiente antes que lo cumplido, y dentro de cada grupo lo último que se tocó. */
export function listarNotas(usuarioId: number, filtro: { tipo?: TipoNota; busqueda?: string } = {}): NotaDeDireccion[] {
  const condiciones = [eq(notasDireccion.usuarioId, usuarioId)];
  if (filtro.tipo) condiciones.push(eq(notasDireccion.tipo, filtro.tipo));
  const texto = filtro.busqueda?.trim();
  if (texto) {
    // Se normalizan los dos lados: buscar «planeacion» encuentra «planeación».
    const q = `%${texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}%`;
    condiciones.push(or(
      like(sql`sin_acentos(${notasDireccion.contenido})`, q),
      like(sql`sin_acentos(coalesce(${notasDireccion.titulo}, ''))`, q),
    )!);
  }
  return db.select(COLUMNAS).from(notasDireccion)
    .where(and(...condiciones))
    .orderBy(desc(notasDireccion.fijada), asc(notasDireccion.hecha), desc(notasDireccion.actualizadoEn), desc(notasDireccion.id))
    .limit(500)
    .all();
}

/** Cuántas notas hay de cada tipo (sin filtros), para los contadores de las pestañas. */
export function contarNotas(usuarioId: number): Record<TipoNota | "todas", number> {
  const filas = db.select({ tipo: notasDireccion.tipo, n: sql<number>`count(*)` })
    .from(notasDireccion).where(eq(notasDireccion.usuarioId, usuarioId))
    .groupBy(notasDireccion.tipo).all();
  const cuenta: Record<TipoNota | "todas", number> = {
    todas: 0, objetivo: 0, pendiente: 0, idea: 0, pensamiento: 0, lluvia: 0, aprendizaje: 0,
  };
  for (const f of filas) { cuenta[f.tipo] = f.n; cuenta.todas += f.n; }
  return cuenta;
}

export function crearNota(usuarioId: number, d: DatosNota): number {
  const fila = db.insert(notasDireccion).values({
    usuarioId, tipo: d.tipo, titulo: d.titulo, contenido: d.contenido,
  }).returning({ id: notasDireccion.id }).get();
  if (!fila) throw new Error("No se pudo guardar la nota.");
  return fila.id;
}

/** false si la nota no existe o no es de ese usuario. */
export function editarNota(usuarioId: number, id: number, d: DatosNota): boolean {
  const r = db.update(notasDireccion)
    .set({ tipo: d.tipo, titulo: d.titulo, contenido: d.contenido, actualizadoEn: new Date() })
    .where(and(eq(notasDireccion.id, id), eq(notasDireccion.usuarioId, usuarioId))).run();
  return r.changes > 0;
}

/** Fijar no cuenta como editar: no cambia la fecha de la última modificación. */
export function fijarNota(usuarioId: number, id: number, fijada: boolean): boolean {
  const r = db.update(notasDireccion).set({ fijada })
    .where(and(eq(notasDireccion.id, id), eq(notasDireccion.usuarioId, usuarioId))).run();
  return r.changes > 0;
}

export function eliminarNota(usuarioId: number, id: number): boolean {
  const r = db.delete(notasDireccion)
    .where(and(eq(notasDireccion.id, id), eq(notasDireccion.usuarioId, usuarioId))).run();
  return r.changes > 0;
}

/** Marcar como cumplido no cuenta como editar: no cambia la fecha de la última modificación. */
export function marcarHecha(usuarioId: number, id: number, hecha: boolean): boolean {
  const r = db.update(notasDireccion).set({ hecha })
    .where(and(eq(notasDireccion.id, id), eq(notasDireccion.usuarioId, usuarioId))).run();
  return r.changes > 0;
}
