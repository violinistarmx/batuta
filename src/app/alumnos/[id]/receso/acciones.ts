"use server";

import { redirect } from "next/navigation";

import { alcanceDe, exigirPermiso } from "@/lib/auth/permisos";
import { registrar } from "@/lib/bitacora";
import { alumnoPorId } from "@/lib/datos/alumnos";
import { ponerEnReceso, reincorporar } from "@/lib/datos/receso";
import { validarReceso } from "@/lib/dominio/receso";

export type EstadoReceso = { error?: string };

/**
 * Pone en receso académico los programas elegidos de un alumno. Requiere el mismo permiso que
 * inscribir o renovar (`inscripciones.crear`): es una decisión administrativa, no una baja.
 */
export async function iniciarReceso(_previo: EstadoReceso, datos: FormData): Promise<EstadoReceso> {
  const sesion = await exigirPermiso("inscripciones.crear");
  const alumnoId = Number(datos.get("alumnoId"));
  if (!Number.isInteger(alumnoId) || !alumnoPorId(alumnoId, alcanceDe(sesion))) {
    return { error: "No se encontró el alumno." };
  }
  const ids = datos.getAll("inscripcionId").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return { error: "Elige al menos un programa." };

  const v = validarReceso({ desde: datos.get("desde"), hasta: datos.get("hasta"), motivo: datos.get("motivo") });
  if (!v.ok) return { error: v.error };

  let r: ReturnType<typeof ponerEnReceso>;
  try {
    r = ponerEnReceso(alumnoId, ids, v.datos, datos.get("cancelarClases") === "1");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo poner en receso." };
  }

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "inscripcion.receso",
    entidad: "alumnos",
    entidadId: alumnoId,
    cambios: {
      inscripciones: ids, desde: v.datos.desde, hasta: v.datos.hasta, motivo: v.datos.motivo,
      clasesCanceladas: r.clasesCanceladas,
    },
  });
  redirect(`/alumnos/${alumnoId}?aviso=${encodeURIComponent("Receso académico registrado.")}`);
}

export async function reincorporarAccion(datos: FormData): Promise<void> {
  const sesion = await exigirPermiso("inscripciones.crear");
  const alumnoId = Number(datos.get("alumnoId"));
  const inscripcionId = Number(datos.get("inscripcionId"));
  if (!Number.isInteger(alumnoId) || !Number.isInteger(inscripcionId) || !alumnoPorId(alumnoId, alcanceDe(sesion))) {
    redirect("/alumnos");
  }
  let error: string | null = null;
  try {
    reincorporar(alumnoId, inscripcionId);
  } catch (e) {
    error = e instanceof Error ? e.message : "No se pudo reincorporar.";
  }
  if (error) redirect(`/alumnos/${alumnoId}/receso?error=${encodeURIComponent(error)}`);
  registrar({
    usuarioId: sesion.usuarioId, accion: "inscripcion.reincorporar", entidad: "inscripciones", entidadId: inscripcionId,
    cambios: { alumnoId },
  });
  redirect(`/alumnos/${alumnoId}?aviso=${encodeURIComponent("Alumno reincorporado al programa.")}`);
}
