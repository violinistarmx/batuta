"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { ciclos, configuracion } from "@/db/schema/index";
import { alcanceDe, exigirPermiso } from "@/lib/auth/permisos";
import { registrar } from "@/lib/bitacora";
import { sincronizarConGoogleCalendar } from "@/lib/datos/calendario";
import {
  clasePorId, conflictosDe, corregirClase, crearClase, posponerClase, registrarAsistencia,
  registrarReposicion, eliminarClaseProgramada,
} from "@/lib/datos/clases";
import { inscripcionPorId } from "@/lib/datos/inscripciones";
import { describirConflicto } from "@/lib/dominio/conflictos";
import { horaCivil, instanteEnMexico } from "@/lib/zona";

function parametros() {
  const cfg = Object.fromEntries(
    db.select().from(configuracion).all().map((c) => [c.clave, c.valor]),
  );
  return {
    horasAvisoPosposicion: Number(cfg.horas_aviso_posposicion ?? 24),
    maxPosposicionesPorCiclo: Number(cfg.max_posposiciones_por_ciclo ?? 2),
  };
}

/**
 * Sincroniza una clase con Google Calendar en background.
 *
 * No detiene el flujo si falla: la creacion de la clase es lo importante.
 * Se ejecuta de forma asincrónica para no bloquear la respuesta.
 */
async function syncronizarGoogleCalendarEnBackground(claseId: number): Promise<void> {
  await sincronizarConGoogleCalendar(claseId);
}

// ---------------------------------------------------------------- agendar ---

const Agendar = z.object({
  inscripcionId: z.coerce.number().int().positive(),
  cicloId: z.coerce.number().int().positive(),
  fecha: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha."),
  hora: z.string().trim().regex(/^\d{2}:\d{2}$/, "Elige la hora."),
  duracion: z.coerce.number().int().min(15, "Mínimo 15 minutos.").max(240, "Máximo 240 minutos."),
  aulaId: z.coerce.number().int().nonnegative(),
  modalidad: z.enum(["presencial", "en_linea"]),
});

export type EstadoAgendar = { error?: string; conflictos?: string[] };

export async function agendar(
  _previo: EstadoAgendar,
  datos: FormData,
): Promise<EstadoAgendar> {
  const sesion = await exigirPermiso("clases.crear");

  const parsed = Agendar.safeParse({
    inscripcionId: datos.get("inscripcionId"),
    cicloId: datos.get("cicloId"),
    fecha: datos.get("fecha"),
    hora: datos.get("hora"),
    duracion: datos.get("duracion"),
    aulaId: datos.get("aulaId") || "0",
    modalidad: datos.get("modalidad") ?? "presencial",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };

  const d = parsed.data;
  const insc = inscripcionPorId(d.inscripcionId, alcanceDe(sesion));
  if (!insc) return { error: "No se encontró la inscripción." };
  if (insc.estado === "suspendida") {
    return { error: "Esta inscripción está en receso académico: reincorpórala para agendar clases." };
  }

  const ciclo = db.select().from(ciclos).where(eq(ciclos.id, d.cicloId)).get();
  if (!ciclo || ciclo.inscripcionId !== d.inscripcionId) {
    return { error: "El período no corresponde a esta inscripción." };
  }

  const iniciaEn = instanteEnMexico(d.fecha, d.hora);
  const aulaId = d.modalidad === "en_linea" ? null : (d.aulaId || null);

  if (d.modalidad === "presencial" && !aulaId) {
    return { error: "Una clase presencial necesita cubículo." };
  }

  const choques = conflictosDe({
    inscripcionId: d.inscripcionId,
    alumnoId: insc.alumnoId,
    docenteId: insc.docenteId,
    aulaId,
    iniciaEn,
    minutos: d.duracion,
  });

  if (choques.length > 0) {
    return {
      error: "Hay un choque de horario.",
      conflictos: choques.map((c) => describirConflicto(c, horaCivil)),
    };
  }

  const claseId = crearClase({
    inscripcionId: d.inscripcionId,
    cicloId: ciclo.id,
    docenteId: insc.docenteId,
    aulaId,
    iniciaEn,
    minutos: d.duracion,
    modalidad: d.modalidad,
  });

  // Sincronizar con Google Calendar (diferida, no detiene el flujo si falla)
  syncronizarGoogleCalendarEnBackground(claseId).catch((e) => {
    console.error("Error sincronizando con Google Calendar:", e);
  });

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "clase.crear",
    entidad: "clases",
    entidadId: claseId,
    cambios: { inscripcionId: d.inscripcionId, iniciaEn: iniciaEn.toISOString(), modalidad: d.modalidad },
  });

  revalidatePath(`/inscripciones/${d.inscripcionId}`);
  revalidatePath("/agenda");
  return {};
}

// ---------------------------------------------------------------- eliminar ---

export type EstadoEliminar = { error?: string };

/**
 * Elimina una clase programada por error (permiso `clases.eliminar`, solo dirección). Queda en
 * bitácora con la fecha y el horario que tenía. Al terminar regresa a la inscripción.
 */
export async function eliminarClase(_previo: EstadoEliminar, datos: FormData): Promise<EstadoEliminar> {
  const sesion = await exigirPermiso("clases.eliminar");
  const claseId = Number(datos.get("claseId"));
  if (!Number.isInteger(claseId) || claseId <= 0) return { error: "Clase inválida." };
  if (!clasePorId(claseId, alcanceDe(sesion))) return { error: "No se encontró la clase." };

  let r: Awaited<ReturnType<typeof eliminarClaseProgramada>>;
  try {
    r = eliminarClaseProgramada(claseId);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo eliminar la clase." };
  }

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "clase.eliminar",
    entidad: "clases",
    entidadId: claseId,
    cambios: { inscripcionId: r.inscripcionId, cicloId: r.cicloId, iniciaEn: r.iniciaEn.toISOString(), minutos: r.minutos, origen: r.origen },
  });

  revalidatePath(`/inscripciones/${r.inscripcionId}`);
  revalidatePath("/agenda");
  redirect(`/inscripciones/${r.inscripcionId}?eliminada=1`);
}

// ------------------------------------------------------------- reposición ---

const Reposicion = Agendar.extend({
  estado: z.enum(["asistio", "falta", "falta_justificada", "programada"]),
  observaciones: z.string().trim().max(500).transform((s) => (s === "" ? null : s)),
});

export type EstadoReposicion = { error?: string; conflictos?: string[]; ok?: string };

/**
 * Agrega una clase de reposición a un período (ver registrarReposicion). Si ya pasó, se anota
 * con su asistencia sin revisar choques: la clase ya ocurrió. Si es futura, se valida el horario
 * igual que al agendar.
 */
export async function agregarReposicion(
  _previo: EstadoReposicion,
  datos: FormData,
): Promise<EstadoReposicion> {
  const sesion = await exigirPermiso("clases.crear");

  const parsed = Reposicion.safeParse({
    inscripcionId: datos.get("inscripcionId"),
    cicloId: datos.get("cicloId"),
    fecha: datos.get("fecha"),
    hora: datos.get("hora"),
    duracion: datos.get("duracion"),
    aulaId: datos.get("aulaId") || "0",
    modalidad: datos.get("modalidad") ?? "presencial",
    estado: datos.get("estado") ?? "asistio",
    observaciones: datos.get("observaciones") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };

  const d = parsed.data;
  const insc = inscripcionPorId(d.inscripcionId, alcanceDe(sesion));
  if (!insc) return { error: "No se encontró la inscripción." };

  const ciclo = db.select().from(ciclos).where(eq(ciclos.id, d.cicloId)).get();
  if (!ciclo || ciclo.inscripcionId !== d.inscripcionId) {
    return { error: "El período no corresponde a esta inscripción." };
  }

  const iniciaEn = instanteEnMexico(d.fecha, d.hora);
  const yaPaso = iniciaEn.getTime() <= Date.now();
  if (!yaPaso && d.estado !== "programada") {
    return { error: "Esa clase aún no ocurre: márcala como «Por impartir» o corrige la fecha." };
  }
  if (yaPaso && d.estado === "programada") {
    return { error: "Esa clase ya pasó: marca si asistió o faltó." };
  }

  const aulaId = d.modalidad === "en_linea" ? null : (d.aulaId || null);
  if (!yaPaso) {
    if (d.modalidad === "presencial" && !aulaId) return { error: "Una clase presencial necesita cubículo." };
    const choques = conflictosDe({
      inscripcionId: d.inscripcionId, alumnoId: insc.alumnoId, docenteId: insc.docenteId,
      aulaId, iniciaEn, minutos: d.duracion,
    });
    if (choques.length > 0) {
      return { error: "Hay un choque de horario.", conflictos: choques.map((c) => describirConflicto(c, horaCivil)) };
    }
  }

  const claseId = registrarReposicion({
    inscripcionId: d.inscripcionId, cicloId: ciclo.id, docenteId: insc.docenteId,
    aulaId, iniciaEn, minutos: d.duracion, modalidad: d.modalidad,
  }, d.estado, d.observaciones, sesion.usuarioId);

  if (!yaPaso) {
    syncronizarGoogleCalendarEnBackground(claseId).catch((e) => {
      console.error("Error sincronizando con Google Calendar:", e);
    });
  }

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "clase.reposicion",
    entidad: "clases",
    entidadId: claseId,
    cambios: { inscripcionId: d.inscripcionId, cicloId: ciclo.id, iniciaEn: iniciaEn.toISOString(), estado: d.estado },
  });

  revalidatePath(`/inscripciones/${d.inscripcionId}`);
  revalidatePath("/agenda");
  return { ok: "Reposición agregada al período." };
}

// ------------------------------------------------------------- asistencia ---

const Asistencia = z.object({
  claseId: z.coerce.number().int().positive(),
  estado: z.enum(["asistio", "falta", "falta_justificada", "cancelada"]),
  observaciones: z.string().trim().max(500).transform((s) => (s === "" ? null : s)),
});

export type EstadoAsistencia = { error?: string; ok?: string };

export async function marcarAsistencia(
  _previo: EstadoAsistencia,
  datos: FormData,
): Promise<EstadoAsistencia> {
  const sesion = await exigirPermiso("asistencia.registrar");

  const parsed = Asistencia.safeParse({
    claseId: datos.get("claseId"),
    estado: datos.get("estado"),
    observaciones: datos.get("observaciones") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };

  const d = parsed.data;
  const clase = clasePorId(d.claseId, alcanceDe(sesion));
  if (!clase) return { error: "No se encontró la clase." };

  let resultado: { anterior: string; movimiento: number };
  try {
    resultado = registrarAsistencia(d.claseId, d.estado, sesion.usuarioId, d.observaciones);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo registrar." };
  }

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "clase.asistencia",
    entidad: "clases",
    entidadId: d.claseId,
    cambios: { estado: [resultado.anterior, d.estado], movimientoCreditos: resultado.movimiento },
  });

  revalidatePath(`/clases/${d.claseId}`);
  revalidatePath(`/inscripciones/${clase.inscripcionId}`);
  revalidatePath("/agenda");

  return {
    ok: resultado.movimiento === 0
      ? "Registrado. El saldo de clases no cambió."
      : `Registrado. El saldo se movió en ${resultado.movimiento > 0 ? "+" : ""}${resultado.movimiento}.`,
  };
}

// ------------------------------------------------------------- posponer ---

const Posponer = z.object({
  claseId: z.coerce.number().int().positive(),
  avisoFecha: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Indica cuándo avisó el tutor."),
  avisoHora: z.string().trim().regex(/^\d{2}:\d{2}$/, "Indica la hora del aviso."),
  nuevaFecha: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la nueva fecha."),
  nuevaHora: z.string().trim().regex(/^\d{2}:\d{2}$/, "Elige la nueva hora."),
  canal: z.enum(["whatsapp", "telefono", "presencial", "correo", "otro"]),
  autorizar: z.boolean(),
  motivoExcepcion: z.string().trim().max(300).transform((s) => (s === "" ? null : s)),
});

export type EstadoPosponer = { error?: string; requiereAutorizacion?: boolean; conflictos?: string[] };

export async function posponer(
  _previo: EstadoPosponer,
  datos: FormData,
): Promise<EstadoPosponer> {
  const sesion = await exigirPermiso("clases.reprogramar");

  const parsed = Posponer.safeParse({
    claseId: datos.get("claseId"),
    avisoFecha: datos.get("avisoFecha"),
    avisoHora: datos.get("avisoHora"),
    nuevaFecha: datos.get("nuevaFecha"),
    nuevaHora: datos.get("nuevaHora"),
    canal: datos.get("canal") ?? "whatsapp",
    autorizar: datos.get("autorizar") === "on",
    motivoExcepcion: datos.get("motivoExcepcion") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };

  const d = parsed.data;
  const clase = clasePorId(d.claseId, alcanceDe(sesion));
  if (!clase) return { error: "No se encontró la clase." };

  // Autorizar la excepción es facultad del director: un docente o un asistente
  // no pueden saltarse el umbral de la cláusula 4ª por su cuenta.
  if (d.autorizar) {
    await exigirPermiso("clases.autorizar_excepcion");
    if (!d.motivoExcepcion) {
      return { error: "Para autorizar fuera de plazo hace falta escribir el motivo." };
    }
  }

  const avisoEn = instanteEnMexico(d.avisoFecha, d.avisoHora);
  const nueva = instanteEnMexico(d.nuevaFecha, d.nuevaHora);

  const choques = conflictosDe({
    inscripcionId: clase.inscripcionId,
    alumnoId: clase.alumnoId,
    docenteId: clase.docenteId,
    aulaId: clase.modalidad === "en_linea" ? null : clase.aulaId,
    iniciaEn: nueva,
    minutos: clase.minutos,
    excluirClaseId: clase.id,
  });
  if (choques.length > 0) {
    return {
      error: "La nueva fecha choca con otra clase.",
      conflictos: choques.map((c) => describirConflicto(c, horaCivil)),
    };
  }

  const r = posponerClase(
    d.claseId, avisoEn, nueva, sesion.usuarioId,
    { autorizar: d.autorizar, motivoExcepcion: d.motivoExcepcion ?? undefined, canal: d.canal },
    parametros(),
  );

  if (!r.ok) {
    return { error: r.razon, requiereAutorizacion: r.requiereAutorizacion };
  }

  // Sincronizar cambios con Google Calendar (la clase se pospone)
  syncronizarGoogleCalendarEnBackground(d.claseId).catch((e) => {
    console.error("Error sincronizando cambios de clase pospuesta con Google Calendar:", e);
  });

  // Sincronizar la clase de recuperacion si se creo
  if (r.claseRecuperacionId) {
    syncronizarGoogleCalendarEnBackground(r.claseRecuperacionId).catch((e) => {
      console.error("Error sincronizando clase de recuperacion con Google Calendar:", e);
    });
  }

  registrar({
    usuarioId: sesion.usuarioId,
    accion: d.autorizar ? "clase.autorizar_excepcion" : "clase.reprogramar",
    entidad: "clases",
    entidadId: d.claseId,
    cambios: {
      recuperacionId: r.claseRecuperacionId,
      avisoEn: avisoEn.toISOString(),
      nuevaFecha: nueva.toISOString(),
      canal: d.canal,
      motivoExcepcion: d.motivoExcepcion,
    },
  });

  revalidatePath(`/clases/${d.claseId}`);
  revalidatePath(`/inscripciones/${clase.inscripcionId}`);
  revalidatePath("/agenda");
  return {};
}

// -------------------------------------------------------------- corrección ---

const Corregir = z.object({
  claseId: z.coerce.number().int().positive(),
  fecha: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha."),
  hora: z.string().trim().regex(/^\d{2}:\d{2}$/, "Elige la hora."),
  // Los mismos límites que al agendar.
  minutos: z.coerce.number().int().min(15, "Mínimo 15 minutos.").max(240, "Máximo 240 minutos."),
  aulaId: z.coerce.number().int().nonnegative(),
  modalidad: z.enum(["presencial", "en_linea"]),
});

/**
 * Corrige el horario de una clase ya programada. Solo dirección.
 *
 * No es posponer. Posponer consume una de las posposiciones del período, exige
 * 24 horas de aviso y deja una recuperación ligada a la original, porque es un
 * derecho del alumno con reglas. Esto repara un error de captura y no debe
 * gastarle nada a nadie — pero sí queda en bitácora con el antes y el después:
 * mover clases sin rastro es precisamente lo que la cláusula 4ª evita.
 *
 * El choque de horarios se valida igual que al agendar, excluyendo la propia
 * clase de la comparación para que no se detecte a sí misma.
 */
export async function corregirHorario(
  _previo: EstadoAgendar,
  datos: FormData,
): Promise<EstadoAgendar> {
  const sesion = await exigirPermiso("clases.corregir");

  const parsed = Corregir.safeParse({
    claseId: datos.get("claseId"),
    fecha: datos.get("fecha"),
    hora: datos.get("hora"),
    minutos: datos.get("minutos"),
    aulaId: datos.get("aulaId") || "0",
    modalidad: datos.get("modalidad") ?? "presencial",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisa los datos." };

  const d = parsed.data;
  const clase = clasePorId(d.claseId, alcanceDe(sesion));
  if (!clase) return { error: "No se encontró la clase." };

  // Una clase ya tomada, faltada o cancelada es un hecho ocurrido: corregirle el
  // horario falsearía el historial de asistencia.
  if (clase.estado !== "programada") {
    return { error: "Solo se corrige una clase que sigue programada." };
  }

  const iniciaEn = instanteEnMexico(d.fecha, d.hora);
  const aulaId = d.modalidad === "en_linea" ? null : (d.aulaId || null);

  if (d.modalidad === "presencial" && !aulaId) {
    return { error: "Una clase presencial necesita cubículo." };
  }

  const choques = conflictosDe({
    inscripcionId: clase.inscripcionId,
    alumnoId: clase.alumnoId,
    docenteId: clase.docenteId,
    aulaId,
    iniciaEn,
    // Con la duración nueva: una clase más larga puede chocar con la que sigue.
    minutos: d.minutos,
    excluirClaseId: clase.id,
  });

  if (choques.length > 0) {
    return {
      error: "Hay un choque de horario.",
      conflictos: choques.map((c) => describirConflicto(c, horaCivil)),
    };
  }

  try {
    corregirClase(clase.id, { iniciaEn, minutos: d.minutos, aulaId, modalidad: d.modalidad });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo corregir." };
  }

  // Sincronizar cambios con Google Calendar (horario, modalidad, etc.)
  syncronizarGoogleCalendarEnBackground(clase.id).catch((e) => {
    console.error("Error sincronizando cambios de clase corregida con Google Calendar:", e);
  });

  registrar({
    usuarioId: sesion.usuarioId,
    accion: "clase.corregir",
    entidad: "clases",
    entidadId: clase.id,
    cambios: {
      iniciaEn: [clase.iniciaEn.toISOString(), iniciaEn.toISOString()],
      minutos: [clase.minutos, d.minutos],
      aulaId: [clase.aulaId, aulaId],
      modalidad: [clase.modalidad, d.modalidad],
    },
  });

  revalidatePath(`/clases/${clase.id}`);
  revalidatePath(`/inscripciones/${clase.inscripcionId}`);
  revalidatePath("/agenda");
  return {};
}
