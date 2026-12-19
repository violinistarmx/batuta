import "server-only";

import { and, asc, eq, gte, lt, lte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  alumnos, aulas, ciclos, clases, creditosClase, docentes, documentos, inscripciones,
  instrumentos, nominaPartidas, posposiciones, programas,
} from "@/db/schema/index";
import { movimientoPorCambio } from "@/lib/dominio/asistencia";
import { recalcularFechasDelPeriodo } from "@/lib/datos/fechas-periodo";
import { lineaDeClase } from "@/lib/dominio/comprobante";
import { buscarConflictos, type ClaseAgendada, type Conflicto } from "@/lib/dominio/conflictos";
import { evaluarPosposicion, horasDeAnticipacion, type EstadoClase } from "@/lib/dominio/creditos";
import type { Alcance } from "@/lib/auth/permisos";
import { fechaCivil, finDelDiaEnMexico, horaCivil, inicioDelDiaEnMexico } from "@/lib/zona";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Clases que ocupan horario en una ventana de tiempo.
 *
 * Se traen todas las del rango y el traslape se decide en memoria con la función
 * pura. Con dos cubículos y una veintena de alumnos son unas decenas de filas, y
 * a cambio la regla queda probada sin base de datos.
 */
function agendadasEntre(desde: Date, hasta: Date): ClaseAgendada[] {
  return db
    .select({
      id: clases.id,
      alumnoId: inscripciones.alumnoId,
      docenteId: clases.docenteId,
      aulaId: clases.aulaId,
      estado: clases.estado,
      iniciaEn: clases.iniciaEn,
      terminaEn: clases.terminaEn,
    })
    .from(clases)
    .innerJoin(inscripciones, eq(inscripciones.id, clases.inscripcionId))
    .where(and(lt(clases.iniciaEn, hasta), gte(clases.terminaEn, desde)))
    .all();
}

export type Candidata = {
  inscripcionId: number;
  alumnoId: number;
  docenteId: number;
  aulaId: number | null;
  iniciaEn: Date;
  minutos: number;
  excluirClaseId?: number;
};

export function conflictosDe(c: Candidata): Conflicto[] {
  const terminaEn = new Date(c.iniciaEn.getTime() + c.minutos * 60_000);
  // Se abre la ventana un día a cada lado: basta para cubrir clases de 2 h que
  // empiecen antes o terminen después del instante buscado.
  const margen = 24 * 60 * 60_000;
  return buscarConflictos(
    { ...c, terminaEn },
    agendadasEntre(new Date(c.iniciaEn.getTime() - margen), new Date(terminaEn.getTime() + margen)),
  );
}

export type DatosClase = {
  inscripcionId: number;
  cicloId: number;
  docenteId: number;
  aulaId: number | null;
  iniciaEn: Date;
  minutos: number;
  modalidad: "presencial" | "en_linea";
  origen?: "regular" | "recuperacion" | "extra" | "cortesia";
  claseOriginalId?: number | null;
};

export function crearClase(d: DatosClase, tx?: Tx): number {
  const ejecutor = tx ?? db;
  const fila = ejecutor.insert(clases).values({
    inscripcionId: d.inscripcionId,
    cicloId: d.cicloId,
    docenteId: d.docenteId,
    // Una clase en línea no ocupa cubículo: se guarda sin aula a propósito.
    aulaId: d.modalidad === "en_linea" ? null : d.aulaId,
    iniciaEn: d.iniciaEn,
    terminaEn: new Date(d.iniciaEn.getTime() + d.minutos * 60_000),
    minutos: d.minutos,
    modalidad: d.modalidad,
    origen: d.origen ?? "regular",
    claseOriginalId: d.claseOriginalId ?? null,
  }).returning({ id: clases.id }).get();

  if (!fila) throw new Error("No se pudo crear la clase.");
  // Las fechas del período siguen a sus clases (primera a última, con recuperaciones).
  recalcularFechasDelPeriodo(d.cicloId, tx);
  return fila.id;
}

/**
 * Registra o corrige la asistencia.
 *
 * El movimiento en el libro mayor lo decide una función pura a partir del estado
 * anterior y el nuevo: un primer registro consume, una corrección compensa, y si
 * el saldo no cambia no se escribe nada.
 */
export function registrarAsistencia(
  claseId: number,
  nuevo: EstadoClase,
  usuarioId: number,
  observaciones: string | null,
  /**
   * Pase de lista del maestro: hora de llegada y retardo. Sin este argumento (el formulario de
   * dirección) la llegada ya registrada se conserva si la clase sigue como «asistió» y se borra
   * si pasa a cualquier otro estado.
   */
  llegada?: { llegadaEn: Date | null; retardoMinutos: number },
): { anterior: EstadoClase; movimiento: number } {
  return db.transaction((tx) => {
    const clase = tx.select({
      id: clases.id, cicloId: clases.cicloId, estado: clases.estado, minutos: clases.minutos,
      origen: clases.origen, minutosPerCredito: programas.minutosPerCredito,
    }).from(clases)
      .innerJoin(inscripciones, eq(inscripciones.id, clases.inscripcionId))
      .innerJoin(programas, eq(programas.id, inscripciones.programaId))
      .where(eq(clases.id, claseId)).get();

    if (!clase) throw new Error("La clase no existe.");

    const anterior = clase.estado as EstadoClase;
    // créditos = round(minutos / minutosPerCredito), mínimo 1.
    // Ejemplos: Dibujo (minutosPerCredito=90): sesión 90 min → 1 crédito.
    //           Allegro (minutosPerCredito=60): sesión 120 min → 2 créditos.
    const creditosAConsumir = Math.max(1, Math.round(clase.minutos / clase.minutosPerCredito));
    // Una reposición (origen «extra») salda clases que se le debían al alumno de períodos ya
    // pagados: se registra su asistencia, pero no toca los créditos del período donde se anota.
    const mov = clase.origen === "extra" ? null : movimientoPorCambio(anterior, nuevo, creditosAConsumir);

    tx.update(clases).set({
      estado: nuevo,
      observaciones,
      registradoPor: usuarioId,
      registradoEn: new Date(),
      ...(llegada !== undefined
        ? { llegadaEn: llegada.llegadaEn, retardoMinutos: llegada.retardoMinutos }
        : nuevo === "asistio" ? {} : { llegadaEn: null, retardoMinutos: 0 }),
    }).where(eq(clases.id, claseId)).run();

    if (mov) {
      tx.insert(creditosClase).values({
        cicloId: clase.cicloId,
        claseId,
        delta: mov.delta,
        motivo: mov.motivo,
        nota: mov.nota,
        creadoPor: usuarioId,
      }).run();
    }

    // Cancelar o «descancelar» una clase puede mover la primera o la última fecha del período.
    recalcularFechasDelPeriodo(clase.cicloId, tx);
    return { anterior, movimiento: mov?.delta ?? 0 };
  });
}

/**
 * Anota una clase de reposición en un período: una sesión que se le debía al alumno (porque se
 * fue reprogramando) y que ya estaba pagada. Queda como clase de origen «extra», con su
 * asistencia, sin consumir créditos y fuera de la numeración «n de M» del período.
 */
export function registrarReposicion(
  d: Omit<DatosClase, "origen" | "claseOriginalId">,
  estado: "asistio" | "falta" | "falta_justificada" | "programada",
  observaciones: string | null,
  usuarioId: number,
): number {
  return db.transaction((tx) => {
    const id = crearClase({ ...d, origen: "extra" }, tx);
    tx.update(clases).set({
      estado,
      observaciones,
      ...(estado === "programada" ? {} : { registradoPor: usuarioId, registradoEn: new Date() }),
    }).where(eq(clases.id, id)).run();
    return id;
  });
}

export type ClaseEliminada = {
  inscripcionId: number; cicloId: number; iniciaEn: Date; minutos: number; origen: string;
};

/**
 * Elimina una clase agendada por error. Solo una clase que sigue PROGRAMADA: no tiene asistencia,
 * ni movimientos en el libro mayor, ni pago al maestro, así que borrarla no altera créditos ni
 * nómina. Lo ya registrado se corrige con la asistencia (p. ej. «Canceló la academia»), no se borra.
 *
 * Una recuperación nacida de una posposición no se elimina aquí: está atada a la clase original
 * y al conteo de posposiciones; se corrige su horario o se cancela.
 */
export function eliminarClaseProgramada(claseId: number): ClaseEliminada {
  return db.transaction((tx) => {
    const c = tx.select({
      id: clases.id, inscripcionId: clases.inscripcionId, cicloId: clases.cicloId,
      iniciaEn: clases.iniciaEn, minutos: clases.minutos, estado: clases.estado, origen: clases.origen,
    }).from(clases).where(eq(clases.id, claseId)).get();
    if (!c) throw new Error("La clase no existe.");
    if (c.estado !== "programada") {
      throw new Error("Solo se puede eliminar una clase que sigue programada. Si ya tiene asistencia, corrígela.");
    }
    const esRecuperacion = tx.select({ id: posposiciones.id }).from(posposiciones)
      .where(eq(posposiciones.claseRecuperacionId, claseId)).get();
    if (esRecuperacion) {
      throw new Error("Es la recuperación de una clase pospuesta: corrige su horario o márcala como cancelada.");
    }
    const conMovimientos = tx.select({ id: creditosClase.id }).from(creditosClase)
      .where(eq(creditosClase.claseId, claseId)).get();
    const conNomina = tx.select({ id: nominaPartidas.id }).from(nominaPartidas)
      .where(eq(nominaPartidas.claseId, claseId)).get();
    if (conMovimientos || conNomina) {
      throw new Error("La clase ya tiene movimientos de créditos o de nómina: corrígela en vez de eliminarla.");
    }

    // Lo que cuelga de la clase: los documentos se conservan sin clase; las referencias de traza
    // (clase original) se sueltan. Planeaciones se van con ella (cascada); tareas y avances
    // quedan sin clase (set null).
    tx.update(documentos).set({ claseId: null }).where(eq(documentos.claseId, claseId)).run();
    tx.update(clases).set({ claseOriginalId: null }).where(eq(clases.claseOriginalId, claseId)).run();
    tx.delete(clases).where(eq(clases.id, claseId)).run();

    recalcularFechasDelPeriodo(c.cicloId, tx);
    return { inscripcionId: c.inscripcionId, cicloId: c.cicloId, iniciaEn: c.iniciaEn, minutos: c.minutos, origen: c.origen };
  });
}

export type ResultadoPosposicion =
  | { ok: true; claseRecuperacionId: number }
  | { ok: false; razon: string; requiereAutorizacion?: boolean };

/**
 * Pospone una clase y crea su recuperación.
 *
 * Cláusula 4ª: hacen falta 24 h de aviso y quedan 2 posposiciones por período.
 * El aviso se fecha con la hora en que el tutor avisó, no con la hora en que el
 * personal lo capturó — es lo único que determina si se cumplió el umbral.
 */
export function posponerClase(
  claseId: number,
  avisoEn: Date,
  nuevaFecha: Date,
  usuarioId: number,
  opciones: { autorizar?: boolean; motivoExcepcion?: string; canal?: "whatsapp" | "telefono" | "presencial" | "correo" | "otro" },
  parametros: { horasAvisoPosposicion: number; maxPosposicionesPorCiclo: number },
): ResultadoPosposicion {
  return db.transaction((tx) => {
    const clase = tx.select({
      id: clases.id, inscripcionId: clases.inscripcionId, cicloId: clases.cicloId,
      docenteId: clases.docenteId, aulaId: clases.aulaId, minutos: clases.minutos,
      modalidad: clases.modalidad, iniciaEn: clases.iniciaEn, estado: clases.estado,
      origen: clases.origen,
    }).from(clases).where(eq(clases.id, claseId)).get();

    if (!clase) return { ok: false as const, razon: "La clase no existe." };
    if (clase.estado !== "programada") {
      return { ok: false as const, razon: "Solo se puede posponer una clase que sigue programada." };
    }
    if (clase.origen === "recuperacion") {
      // Evita el diferimiento indefinido: una recuperación ya es la segunda
      // oportunidad de esa clase.
      return { ok: false as const, razon: "Una clase de recuperación no se puede volver a posponer." };
    }

    const ciclo = tx.select({
      id: ciclos.id, terminaEl: ciclos.terminaEl, posposicionesUsadas: ciclos.posposicionesUsadas,
    }).from(ciclos).where(eq(ciclos.id, clase.cicloId)).get();
    if (!ciclo) return { ok: false as const, razon: "El período no existe." };

    const horas = horasDeAnticipacion(avisoEn, clase.iniciaEn);
    const veredicto = evaluarPosposicion(horas, ciclo.posposicionesUsadas, parametros);

    if (!veredicto.permitido) {
      return { ok: false as const, razon: veredicto.razon };
    }
    if (veredicto.requiereAutorizacion && !opciones.autorizar) {
      return { ok: false as const, razon: veredicto.razon, requiereAutorizacion: true };
    }

    // La recuperación se queda en el mismo período aunque caiga después de su fecha estimada de
    // cierre: las fechas del período siguen a sus clases (fechasRealesDelPeriodo), así que el
    // período se alarga hasta la recuperación y el comprobante lo refleja.

    tx.update(clases).set({
      estado: "reprogramada",
      registradoPor: usuarioId,
      registradoEn: new Date(),
    }).where(eq(clases.id, claseId)).run();

    const recuperacionId = crearClase({
      inscripcionId: clase.inscripcionId,
      cicloId: clase.cicloId,
      docenteId: clase.docenteId,
      aulaId: clase.aulaId,
      iniciaEn: nuevaFecha,
      minutos: clase.minutos,
      modalidad: clase.modalidad,
      origen: "recuperacion",
      claseOriginalId: clase.id,
    }, tx);

    tx.insert(posposiciones).values({
      claseOriginalId: clase.id,
      claseRecuperacionId: recuperacionId,
      avisoEn,
      horasAnticipacion: horas,
      canal: opciones.canal ?? "whatsapp",
      cumplioUmbral: !veredicto.requiereAutorizacion,
      autorizadaPor: veredicto.requiereAutorizacion ? usuarioId : null,
      motivoExcepcion: opciones.motivoExcepcion ?? null,
    }).run();

    tx.update(ciclos)
      .set({ posposicionesUsadas: sql`${ciclos.posposicionesUsadas} + 1` })
      .where(eq(ciclos.id, ciclo.id)).run();

    return { ok: true as const, claseRecuperacionId: recuperacionId };
  });
}

function filtroAlcance(alcance: Alcance) {
  if (alcance.tipo === "todo") return undefined;
  if (alcance.docenteId === null) return sql`0 = 1`;
  return eq(clases.docenteId, alcance.docenteId);
}

export type ClaseEnAgenda = {
  id: number;
  iniciaEn: Date;
  terminaEn: Date;
  minutos: number;
  estado: string;
  origen: string;
  modalidad: string;
  alumnoId: number;
  alumno: string;
  alumnoCodigo: string;
  docente: string;
  aula: string | null;
  programa: string;
  instrumento: string;
  inscripcionId: number;
  llegadaEn: Date | null;
  retardoMinutos: number;
  docenteId: number;
};

export function agendaEntre(desde: Date, hasta: Date, alcance: Alcance): ClaseEnAgenda[] {
  const filtro = filtroAlcance(alcance);
  const rango = and(gte(clases.iniciaEn, desde), lt(clases.iniciaEn, hasta));

  return db
    .select({
      id: clases.id,
      iniciaEn: clases.iniciaEn,
      terminaEn: clases.terminaEn,
      minutos: clases.minutos,
      estado: clases.estado,
      origen: clases.origen,
      modalidad: clases.modalidad,
      alumnoId: alumnos.id,
      alumno: alumnos.nombre,
      alumnoCodigo: alumnos.codigo,
      docente: docentes.nombre,
      aula: aulas.nombre,
      programa: programas.nombre,
      instrumento: instrumentos.nombre,
      inscripcionId: clases.inscripcionId,
      llegadaEn: clases.llegadaEn,
      retardoMinutos: clases.retardoMinutos,
      docenteId: clases.docenteId,
    })
    .from(clases)
    .innerJoin(inscripciones, eq(inscripciones.id, clases.inscripcionId))
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(docentes, eq(docentes.id, clases.docenteId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .leftJoin(aulas, eq(aulas.id, clases.aulaId))
    .where(filtro ? and(rango, filtro) : rango)
    .orderBy(asc(clases.iniciaEn))
    .all();
}

export function clasesDeInscripcion(inscripcionId: number) {
  return db
    .select({
      id: clases.id,
      iniciaEn: clases.iniciaEn,
      terminaEn: clases.terminaEn,
      minutos: clases.minutos,
      estado: clases.estado,
      origen: clases.origen,
      modalidad: clases.modalidad,
      aula: aulas.nombre,
      observaciones: clases.observaciones,
      cicloNumero: ciclos.numero,
      cicloId: clases.cicloId,
      llegadaEn: clases.llegadaEn,
      retardoMinutos: clases.retardoMinutos,
    })
    .from(clases)
    .innerJoin(ciclos, eq(ciclos.id, clases.cicloId))
    .leftJoin(aulas, eq(aulas.id, clases.aulaId))
    .where(eq(clases.inscripcionId, inscripcionId))
    .orderBy(asc(clases.iniciaEn))
    .all();
}

export function clasePorId(id: number, alcance: Alcance) {
  const filtro = filtroAlcance(alcance);
  return db
    .select({
      id: clases.id,
      inscripcionId: clases.inscripcionId,
      cicloId: clases.cicloId,
      iniciaEn: clases.iniciaEn,
      terminaEn: clases.terminaEn,
      minutos: clases.minutos,
      estado: clases.estado,
      origen: clases.origen,
      modalidad: clases.modalidad,
      observaciones: clases.observaciones,
      llegadaEn: clases.llegadaEn,
      retardoMinutos: clases.retardoMinutos,
      alumnoId: alumnos.id,
      alumno: alumnos.nombre,
      docenteId: clases.docenteId,
      docente: docentes.nombre,
      aulaId: clases.aulaId,
      aula: aulas.nombre,
      programa: programas.nombre,
      instrumento: instrumentos.nombre,
      cicloTerminaEl: ciclos.terminaEl,
      posposicionesUsadas: ciclos.posposicionesUsadas,
    })
    .from(clases)
    .innerJoin(inscripciones, eq(inscripciones.id, clases.inscripcionId))
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(docentes, eq(docentes.id, clases.docenteId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .innerJoin(ciclos, eq(ciclos.id, clases.cicloId))
    .leftJoin(aulas, eq(aulas.id, clases.aulaId))
    .where(filtro ? and(eq(clases.id, id), filtro) : eq(clases.id, id))
    .get();
}

export function aulasActivas() {
  return db.select({ id: aulas.id, nombre: aulas.nombre })
    .from(aulas).where(eq(aulas.activo, true)).orderBy(asc(aulas.nombre)).all();
}

export type CorreccionClase = {
  iniciaEn: Date;
  /** Duración en minutos: se puede corregir si se capturó mal al agendar. */
  minutos: number;
  aulaId: number | null;
  modalidad: "presencial" | "en_linea";
};

/**
 * Corrección administrativa del horario de una clase ya programada.
 *
 * Deliberadamente NO toca posposiciones, créditos ni crea una recuperación: esto
 * no es posponer. Posponer es un derecho del alumno regulado por la cláusula 4ª y
 * se contabiliza; esto repara un error de captura y no debe gastarle nada a nadie.
 *
 * También se puede corregir la duración (se capturó 60 minutos y eran 120): el fin se
 * recalcula con el inicio y los minutos nuevos. La clase sigue valiendo un solo crédito
 * y, como aún no se imparte, no hay ninguna partida de nómina que recalcular.
 */
export function corregirClase(claseId: number, d: CorreccionClase): void {
  const actual = db
    .select({ id: clases.id, cicloId: clases.cicloId })
    .from(clases)
    .where(eq(clases.id, claseId))
    .get();
  if (!actual) throw new Error("No se encontró la clase.");

  db.update(clases)
    .set({
      iniciaEn: d.iniciaEn,
      minutos: d.minutos,
      terminaEn: new Date(d.iniciaEn.getTime() + d.minutos * 60_000),
      // Una clase en línea no ocupa cubículo, igual que al agendarla.
      aulaId: d.modalidad === "en_linea" ? null : d.aulaId,
      modalidad: d.modalidad,
    })
    .where(eq(clases.id, claseId))
    .run();
  // Cambiar el día de una clase puede mover las fechas del período.
  recalcularFechasDelPeriodo(actual.cicloId);
}

/**
 * Las clases pendientes de UNA inscripción dentro del período de un ciclo, ya escritas como las pide
 * el comprobante («Sábado 21 de noviembre 11:00 am a 1:00 pm»). Es solo una sugerencia: quien cobra
 * la corrige o la completa. En un plan familiar el período es el del titular y se consulta una vez
 * por alumno, para que cada uno lleve sus propias clases.
 */
export function clasesSugeridasDeInscripcion(inscripcionId: number, cicloIdDelPeriodo: number | null): string[] {
  if (cicloIdDelPeriodo === null) return [];
  const ciclo = db.select({ ini: ciclos.iniciaEl, fin: ciclos.terminaEl }).from(ciclos)
    .where(eq(ciclos.id, cicloIdDelPeriodo)).get();
  if (!ciclo) return [];

  return db.select({ iniciaEn: clases.iniciaEn, terminaEn: clases.terminaEn })
    .from(clases)
    .where(and(
      eq(clases.estado, "programada"),
      eq(clases.inscripcionId, inscripcionId),
      gte(clases.iniciaEn, inicioDelDiaEnMexico(ciclo.ini)),
      lte(clases.iniciaEn, finDelDiaEnMexico(ciclo.fin)),
    ))
    .orderBy(asc(clases.iniciaEn))
    .all()
    .map((f) => lineaDeClase(fechaCivil(f.iniciaEn), horaCivil(f.iniciaEn), horaCivil(f.terminaEn)));
}

/**
 * Las clases de un docente que están por pasar lista: programadas, ya en su ventana de registro
 * (empieza `anticipoMinutos` antes de la clase) y de los últimos `diasAtras` días. Lo que ya está
 * confirmado no entra, y lo más viejo tampoco: el pase de lista arranca ahora, no desde el pasado.
 */
export function pendientesDePaseDeLista(
  docenteId: number, ahora: Date, anticipoMinutos: number, diasAtras = 7,
): { id: number; iniciaEn: Date }[] {
  return db.select({ id: clases.id, iniciaEn: clases.iniciaEn })
    .from(clases)
    .where(and(
      eq(clases.docenteId, docenteId),
      eq(clases.estado, "programada"),
      gte(clases.iniciaEn, new Date(ahora.getTime() - diasAtras * 86_400_000)),
      lte(clases.iniciaEn, new Date(ahora.getTime() + anticipoMinutos * 60_000)),
    ))
    .orderBy(asc(clases.iniciaEn))
    .all();
}
