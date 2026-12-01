"use server";

import { redirect } from "next/navigation";

import { exigirPermiso } from "@/lib/auth/permisos";
import { registrar } from "@/lib/bitacora";
import { crearNota, editarNota, eliminarNota, fijarNota, marcarHecha } from "@/lib/datos/notas";
import { validarNota } from "@/lib/dominio/notas";

export type EstadoNota = { error?: string };

/**
 * Pizarra privada de dirección. En la bitácora queda que se apuntó, editó o borró una nota, nunca
 * lo que decía: es una libreta personal y la bitácora la ven otras cuentas.
 */
const RUTA = "/comunicacion/notas";

export async function guardarNota(_previo: EstadoNota, datos: FormData): Promise<EstadoNota> {
  const sesion = await exigirPermiso("notas.gestionar");
  const v = validarNota({
    tipo: datos.get("tipo"), titulo: datos.get("titulo"), contenido: datos.get("contenido"),
  });
  if (!v.ok) return { error: v.error };
  const id = crearNota(sesion.usuarioId, v.datos);
  registrar({ usuarioId: sesion.usuarioId, accion: "nota.crear", entidad: "notas_direccion", entidadId: id });
  // Se vuelve a la pizarra completa (no filtrada) con la nota nueva resaltada.
  redirect(`${RUTA}?nueva=${id}`);
}

export async function actualizarNota(_previo: EstadoNota, datos: FormData): Promise<EstadoNota> {
  const sesion = await exigirPermiso("notas.gestionar");
  const id = Number(datos.get("id"));
  if (!Number.isInteger(id)) return { error: "Nota inválida." };
  const v = validarNota({
    tipo: datos.get("tipo"), titulo: datos.get("titulo"), contenido: datos.get("contenido"),
  });
  if (!v.ok) return { error: v.error };
  if (!editarNota(sesion.usuarioId, id, v.datos)) return { error: "No se encontró la nota." };
  registrar({ usuarioId: sesion.usuarioId, accion: "nota.editar", entidad: "notas_direccion", entidadId: id });
  redirect(RUTA);
}

export async function fijarNotaAccion(datos: FormData): Promise<void> {
  const sesion = await exigirPermiso("notas.gestionar");
  const id = Number(datos.get("id"));
  if (Number.isInteger(id)) fijarNota(sesion.usuarioId, id, datos.get("fijada") === "1");
  redirect(RUTA);
}

export async function hechaNotaAccion(datos: FormData): Promise<void> {
  const sesion = await exigirPermiso("notas.gestionar");
  const id = Number(datos.get("id"));
  if (Number.isInteger(id)) marcarHecha(sesion.usuarioId, id, datos.get("hecha") === "1");
  redirect(RUTA);
}

export async function eliminarNotaAccion(datos: FormData): Promise<void> {
  const sesion = await exigirPermiso("notas.gestionar");
  const id = Number(datos.get("id"));
  if (Number.isInteger(id) && eliminarNota(sesion.usuarioId, id)) {
    registrar({ usuarioId: sesion.usuarioId, accion: "nota.eliminar", entidad: "notas_direccion", entidadId: id });
  }
  redirect(RUTA);
}
