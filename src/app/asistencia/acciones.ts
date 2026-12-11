"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { alcanceDe, exigirPermiso } from "@/lib/auth/permisos";
import { registrar } from "@/lib/bitacora";
import { clasePorId, registrarAsistencia } from "@/lib/datos/clases";
import { valorEntero } from "@/lib/datos/ajustes";
import { horaParaRecordatorio } from "@/lib/dominio/recordatorios";
import { etiquetaDeLlegada, validarPase } from "@/lib/dominio/pase-lista";
import { fechaCivil, horaCivil, instanteEnMexico } from "@/lib/zona";

export type EstadoPase = { error?: string; ok?: string };

const Pase = z.object({
  claseId: z.coerce.number().int().positive(),
  resultado: z.enum(["asistio", "retardo", "falta"]),
  llegada: z.string().trim().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
});

/**
 * Pase de lista del maestro: lo primero que hace al llegar a su aula. Registra si el alumno
 * asistió (con la hora a la que llegó), si asistió con retardo, o si no asistió. Las reglas de la
 * ventana de 5 minutos y del retardo viven en dominio/pase-lista.ts.
 *
 * Solo sobre clases del propio maestro (el alcance lo impone `clasePorId`) y mientras la clase
 * sigue «programada»: una clase ya registrada se corrige desde su pantalla, con rastro en bitácora.
 */
export async function pasarLista(_previo: EstadoPase, datos: FormData): Promise<EstadoPase> {
  const sesion = await exigirPermiso("asistencia.registrar");

  const parsed = Pase.safeParse({
    claseId: datos.get("claseId"),
    resultado: datos.get("resultado"),
    llegada: datos.get("llegada") ?? "",
  });
  if (!parsed.success) return { error: "Revisa los datos del registro." };
  const d = parsed.data;

  const clase = clasePorId(d.claseId, alcanceDe(sesion));
  if (!clase) return { error: "No se encontró la clase." };
  if (clase.estado !== "programada") return { error: "Esta clase ya tiene su asistencia registrada." };

  const llegada = d.resultado === "retardo" && d.llegada
    ? instanteEnMexico(fechaCivil(clase.iniciaEn), d.llegada)
    : null;

  const v = validarPase({
    resultado: d.resultado,
    ahora: new Date(),
    inicio: clase.iniciaEn,
    termina: clase.terminaEn,
    tolerancia: valorEntero("asistencia_tolerancia_minutos", 5),
    anticipo: valorEntero("asistencia_anticipo_minutos", 15),
    llegada,
  });
  if (!v.ok) return { error: v.error };

  let r: { anterior: string; movimiento: number };
  try {
    r = registrarAsistencia(
      clase.id, v.estado, sesion.usuarioId, clase.observaciones,
      { llegadaEn: v.llegadaEn, retardoMinutos: v.retardoMinutos },
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo registrar." };
  }

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "clase.asistencia",
    entidad: "clases",
    entidadId: clase.id,
    cambios: {
      estado: [r.anterior, v.estado],
      movimientoCreditos: r.movimiento,
      via: "pase_de_lista",
      ...(v.llegadaEn ? { llegadaEn: v.llegadaEn.toISOString(), retardoMinutos: v.retardoMinutos } : {}),
    },
  });

  revalidatePath("/asistencia");
  revalidatePath("/");
  revalidatePath("/agenda");
  revalidatePath(`/clases/${clase.id}`);
  revalidatePath(`/inscripciones/${clase.inscripcionId}`);

  if (v.estado === "falta") return { ok: `Registrado: ${clase.alumno} no asistió.` };
  const hora = v.llegadaEn ? horaParaRecordatorio(horaCivil(v.llegadaEn)) : "";
  return { ok: `Asistencia de ${clase.alumno} registrada: llegó a las ${hora} (${etiquetaDeLlegada(v.retardoMinutos)}).` };
}
