import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { usuarios } from "./personas";

/**
 * Pizarra de dirección: la libreta privada de quien dirige la academia (objetivos, pendientes, ideas,
 * pensamientos, lluvia de ideas y aprendizajes). Cada nota pertenece a una cuenta y SOLO esa cuenta la ve.
 */
export const notasDireccion = sqliteTable("notas_direccion", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  usuarioId: integer("usuario_id").notNull().references(() => usuarios.id, { onDelete: "cascade" }),
  tipo: text("tipo", { enum: ["objetivo", "pendiente", "idea", "pensamiento", "lluvia", "aprendizaje"] }).notNull().default("idea"),
  titulo: text("titulo"),
  contenido: text("contenido").notNull(),
  fijada: integer("fijada", { mode: "boolean" }).notNull().default(false),
  /** Objetivos y pendientes: ya se cumplió. */
  hecha: integer("hecha", { mode: "boolean" }).notNull().default(false),
  creadoEn: integer("creado_en", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  actualizadoEn: integer("actualizado_en", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
}, (t) => [index("ix_notas_direccion_usuario").on(t.usuarioId, t.fijada, t.actualizadoEn)]);

/**
 * Seguimiento docente: cuándo vio la dirección por última vez lo que suben los maestros. Lo que
 * llegó después de esta fecha es «nuevo» en el aviso del tablero.
 */
export const seguimientoVisto = sqliteTable("seguimiento_visto", {
  usuarioId: integer("usuario_id").primaryKey().references(() => usuarios.id, { onDelete: "cascade" }),
  vistoEn: integer("visto_en", { mode: "timestamp" }).notNull(),
});
