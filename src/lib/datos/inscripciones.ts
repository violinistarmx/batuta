import "server-only";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  alumnos, alumnosTutores, aplicaciones, cargos, ciclos, creditosClase, docentes, inscripciones,
  instrumentos, preciosVigencia, programas, secuencias, tutores,
} from "@/db/schema/index";
import { movimientoDeCierre } from "@/lib/dominio/creditos";
import { recalcularFechasDelPeriodo } from "@/lib/datos/fechas-periodo";
import { periodoMensual, sumarDias } from "@/lib/dominio/ciclos";
import {
  cupoRestante, motivoParaRechazarCambioDePlan, motivoParaRechazarCobertura, motivoParaRechazarTitular,
  precioDelCicloCentavos,
} from "@/lib/dominio/familia";
import { esMenorDeEdad } from "@/lib/formato";
import { generarTokenQr } from "@/lib/qr";
import type { Alcance } from "@/lib/auth/permisos";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Abre un ciclo y emite sus créditos.
 *
 * La emisión y la apertura van juntas siempre: un ciclo sin créditos deja al
 * alumno con saldo cero el día que pagó, y unos créditos sin ciclo no se pueden
 * caducar.
 */
function abrirCiclo(
  tx: Tx,
  inscripcionId: number,
  numero: number,
  inicio: string,
  programa: { clasesPorCiclo: number; minutosPorClase: number },
  precioCentavos: number,
  usuarioId: number,
): number {
  const periodo = periodoMensual(inicio);

  const ciclo = tx.insert(ciclos).values({
    inscripcionId,
    numero,
    iniciaEl: periodo.iniciaEl,
    terminaEl: periodo.terminaEl,
    iniciaElPlan: periodo.iniciaEl,
    terminaElPlan: periodo.terminaEl,
    clasesContratadas: programa.clasesPorCiclo,
    minutosPorClase: programa.minutosPorClase,
    precioCentavos,
  }).returning({ id: ciclos.id }).get();

  if (!ciclo) throw new Error("No se pudo abrir el ciclo.");

  tx.insert(creditosClase).values({
    cicloId: ciclo.id,
    delta: programa.clasesPorCiclo,
    motivo: "emision_ciclo",
    nota: `Período ${periodo.iniciaEl} a ${periodo.terminaEl}`,
    creadoPor: usuarioId,
  }).run();

  return ciclo.id;
}

export type DatosInscripcion = {
  alumnoId: number;
  programaId: number;
  instrumentoId: number;
  docenteId: number;
  fechaInicio: string;
  notas: string | null;
  /** Plan familiar al que se suma. NULL si es individual o si es la titular. */
  cubiertaPorId?: number | null;
  /** Quien inscribe confirmó que son familia aunque no compartan tutor. Ver familia.ts. */
  familiaConfirmada?: boolean;
  /**
   * Al abrir un plan familiar con un alumno menor: el tutor (de este alumno) que paga y
   * queda como titular del plan. No se usa si el alumno es adulto (es su propio titular).
   */
  responsableTutorId?: number | null;
};

/** Siguiente folio de cuenta de pago: RP-0001. Va aparte del de alumnos (VS-). */
function siguienteCodigoResponsable(tx: Tx): string {
  tx.insert(secuencias).values({ clave: "responsable", valor: 0 }).onConflictDoNothing().run();
  const fila = tx.update(secuencias)
    .set({ valor: sql`${secuencias.valor} + 1` })
    .where(eq(secuencias.clave, "responsable"))
    .returning({ valor: secuencias.valor })
    .get();
  return `RP-${String(fila?.valor ?? 1).padStart(4, "0")}`;
}

/**
 * La cuenta de pago de un tutor: el registro donde se le cargan los planes que paga.
 * Se crea la primera vez y se reutiliza después (un tutor con dos planes, una cuenta).
 * No es un alumno: no se lista entre ellos ni tiene inscripciones (`solo_responsable`).
 */
export function cuentaDeTutor(tx: Tx, tutorId: number): number {
  const t = tx.select().from(tutores).where(eq(tutores.id, tutorId)).get();
  if (!t) throw new Error("El tutor no existe.");
  if (t.cuentaAlumnoId !== null) return t.cuentaAlumnoId;

  const cuenta = tx.insert(alumnos).values({
    codigo: siguienteCodigoResponsable(tx),
    qrToken: generarTokenQr(),
    nombre: t.nombre,
    telefono: t.whatsapp ?? t.telefono,
    email: t.email,
    direccion: t.direccion,
    fechaInscripcion: new Date().toISOString().slice(0, 10),
    soloResponsable: true,
  }).returning({ id: alumnos.id }).get();
  if (!cuenta) throw new Error("No se pudo crear la cuenta del responsable de pago.");

  tx.update(tutores).set({ cuentaAlumnoId: cuenta.id }).where(eq(tutores.id, tutorId)).run();
  return cuenta.id;
}

/**
 * Al abrir un plan familiar: de quién es la cuenta que paga. Un alumno adulto paga él
 * mismo (null). Uno menor necesita el tutor que paga; sin él, el plan no se abre.
 */
function cuentaDelTitular(tx: Tx, d: DatosInscripcion): number | null {
  const a = tx.select({ nacimiento: alumnos.fechaNacimiento }).from(alumnos)
    .where(eq(alumnos.id, d.alumnoId)).get();
  if (!a) throw new Error("El alumno no existe.");
  // Adulto solo si consta que tiene 18 o más; sin fecha se trata como menor (lo prudente).
  const esAdulto = a.nacimiento !== null && !esMenorDeEdad(a.nacimiento);

  const tutorId = d.responsableTutorId ?? null;
  const motivo = motivoParaRechazarTitular({
    alumnoEsAdulto: esAdulto,
    hayResponsableAdulto: tutorId !== null,
  });
  if (motivo) throw new Error(motivo);
  if (esAdulto || tutorId === null) return null;

  const vinculo = tx.select({ n: sql<number>`count(*)` }).from(alumnosTutores)
    .where(and(eq(alumnosTutores.alumnoId, d.alumnoId), eq(alumnosTutores.tutorId, tutorId))).get();
  if (!vinculo || vinculo.n === 0) throw new Error("Ese tutor no está vinculado a este alumno.");
  return cuentaDeTutor(tx, tutorId);
}

/**
 * Comprueba dentro de la transacción que esta inscripción puede colgarse del plan.
 *
 * Validar en la pantalla no basta: el id del titular viaja en el formulario y quien
 * lo cambie a mano se colgaría del plan de otra familia sin pagar.
 */
function exigirCoberturaValida(
  tx: Tx,
  titularId: number,
  d: { alumnoId: number; programaId: number; familiaConfirmada?: boolean },
  alumnosIncluidos: number,
): void {
  const titular = tx.select({
    id: inscripciones.id,
    alumnoId: inscripciones.alumnoId,
    programaId: inscripciones.programaId,
    estado: inscripciones.estado,
    cubiertaPorId: inscripciones.cubiertaPorId,
  }).from(inscripciones).where(eq(inscripciones.id, titularId)).get();

  if (!titular) throw new Error("El plan familiar no existe.");

  const cubiertas = tx.select({ n: sql<number>`count(*)` })
    .from(inscripciones).where(eq(inscripciones.cubiertaPorId, titularId)).get()?.n ?? 0;

  const tutorEnComun = tx.select({ n: sql<number>`count(*)` })
    .from(alumnosTutores)
    .where(and(
      eq(alumnosTutores.alumnoId, d.alumnoId),
      sql`${alumnosTutores.tutorId} IN (
        SELECT at2.tutor_id FROM alumnos_tutores at2 WHERE at2.alumno_id = ${titular.alumnoId}
      )`,
    )).get()?.n ?? 0;

  const motivo = motivoParaRechazarCobertura({
    programaIdTitular: titular.programaId,
    programaIdNuevo: d.programaId,
    alumnosIncluidos,
    cubiertasActuales: cubiertas,
    titularYaEstaCubierto: titular.cubiertaPorId !== null,
    titularActivo: titular.estado === "activa",
    compartenTutor: tutorEnComun > 0,
    familiaConfirmada: d.familiaConfirmada === true,
    mismoAlumno: titular.alumnoId === d.alumnoId,
  });

  if (motivo) throw new Error(motivo);
}

export function crearInscripcion(d: DatosInscripcion, usuarioId: number): number {
  return db.transaction((tx) => {
    const programa = tx.select({
      clasesPorCiclo: programas.clasesPorCiclo,
      minutosPorClase: programas.minutosPorClase,
      alumnosIncluidos: programas.alumnosIncluidos,
    }).from(programas).where(eq(programas.id, d.programaId)).get();

    if (!programa) throw new Error("El programa no existe.");

    const cubiertaPorId = d.cubiertaPorId ?? null;
    if (cubiertaPorId !== null) {
      exigirCoberturaValida(tx, cubiertaPorId, d, programa.alumnosIncluidos);
    }
    // Quien abre un plan familiar es su titular: el adulto que paga. Si el alumno es menor,
    // el cargo irá a la cuenta de su tutor, no a la de un niño.
    const cuentaPagoId = cubiertaPorId === null && programa.alumnosIncluidos > 1
      ? cuentaDelTitular(tx, d)
      : null;

    // El precio se congela al abrir el ciclo. Un cambio de tarifa posterior no
    // reescribe contratos vigentes.
    const precio = tx.select({ v: preciosVigencia.precioCentavos })
      .from(preciosVigencia)
      .where(and(
        eq(preciosVigencia.programaId, d.programaId),
        isNull(preciosVigencia.vigenteHasta),
      )).get();

    if (!precio) throw new Error("El programa no tiene precio vigente.");

    const inscripcion = tx.insert(inscripciones).values({
      alumnoId: d.alumnoId,
      programaId: d.programaId,
      instrumentoId: d.instrumentoId,
      docenteId: d.docenteId,
      fechaInicio: d.fechaInicio,
      notas: d.notas,
      cubiertaPorId,
      cuentaPagoId,
    }).returning({ id: inscripciones.id }).get();

    if (!inscripcion) throw new Error("No se pudo crear la inscripción.");

    // La cubierta abre su ciclo en cero: su mensualidad ya viene en el cargo del
    // titular. Los créditos y las clases son suyos; solo el precio se comparte.
    abrirCiclo(
      tx, inscripcion.id, 1, d.fechaInicio, programa,
      precioDelCicloCentavos(precio.v, cubiertaPorId !== null), usuarioId,
    );
    return inscripcion.id;
  });
}

/**
 * Renueva: cierra el período vigente y abre el siguiente.
 *
 * Cláusula 4ª: lo que no se tomó no se acumula. El cierre emite un movimiento que
 * lleva el saldo a cero en vez de borrar filas, así que el tutor puede ver
 * exactamente cuántas clases expiraron y cuándo.
 */
export function renovarCiclo(inscripcionId: number, usuarioId: number): number {
  return db.transaction((tx) => {
    const estadoActual = tx.select({ e: inscripciones.estado }).from(inscripciones)
      .where(eq(inscripciones.id, inscripcionId)).get()?.e;
    if (estadoActual === "suspendida") {
      throw new Error("Esta inscripción está en receso académico: reincorpórala antes de renovar.");
    }
    const vigente = tx.select().from(ciclos)
      .where(and(eq(ciclos.inscripcionId, inscripcionId), eq(ciclos.estado, "abierto")))
      .orderBy(desc(ciclos.numero)).get();

    if (!vigente) throw new Error("La inscripción no tiene un período abierto.");

    const saldo = tx.select({ s: sql<number>`coalesce(sum(${creditosClase.delta}), 0)` })
      .from(creditosClase).where(eq(creditosClase.cicloId, vigente.id)).get()?.s ?? 0;

    const cierre = movimientoDeCierre(saldo);
    if (cierre) {
      tx.insert(creditosClase).values({
        cicloId: vigente.id,
        delta: cierre.delta,
        motivo: cierre.motivo,
        nota: `${saldo} ${saldo === 1 ? "clase expiró" : "clases expiraron"} al cerrar el período`,
        creadoPor: usuarioId,
      }).run();
    }

    tx.update(ciclos).set({ estado: "cerrado", cerradoEn: new Date() })
      .where(eq(ciclos.id, vigente.id)).run();
    // Al cerrar, el período termina en su última clase tomada; el plan del nuevo arranca al día
    // siguiente y se corre a la fecha de su primera clase en cuanto se agende.
    recalcularFechasDelPeriodo(vigente.id, tx);
    const cierreReal = tx.select({ terminaEl: ciclos.terminaEl }).from(ciclos)
      .where(eq(ciclos.id, vigente.id)).get()?.terminaEl ?? vigente.terminaEl;

    const inscripcion = tx.select({
      programaId: inscripciones.programaId,
      cubiertaPorId: inscripciones.cubiertaPorId,
    }).from(inscripciones).where(eq(inscripciones.id, inscripcionId)).get();
    if (!inscripcion) throw new Error("La inscripción no existe.");

    const programa = tx.select({
      clasesPorCiclo: programas.clasesPorCiclo,
      minutosPorClase: programas.minutosPorClase,
    }).from(programas).where(eq(programas.id, inscripcion.programaId)).get();
    if (!programa) throw new Error("El programa no existe.");

    const precio = tx.select({ v: preciosVigencia.precioCentavos })
      .from(preciosVigencia)
      .where(and(
        eq(preciosVigencia.programaId, inscripcion.programaId),
        isNull(preciosVigencia.vigenteHasta),
      )).get();
    if (!precio) throw new Error("El programa no tiene precio vigente.");

    return abrirCiclo(
      tx, inscripcionId, vigente.numero + 1,
      sumarDias(cierreReal, 1), programa,
      precioDelCicloCentavos(precio.v, inscripcion.cubiertaPorId !== null), usuarioId,
    );
  });
}

function filtroAlcance(alcance: Alcance) {
  if (alcance.tipo === "todo") return undefined;
  if (alcance.docenteId === null) return sql`0 = 1`;
  return eq(inscripciones.docenteId, alcance.docenteId);
}

export type InscripcionResumen = {
  id: number;
  estado: "activa" | "suspendida" | "finalizada" | "cancelada";
  programa: string;
  instrumento: string;
  docente: string;
  fechaInicio: string;
  cicloId: number | null;
  cicloNumero: number | null;
  iniciaEl: string | null;
  terminaEl: string | null;
  contratadas: number | null;
  minutos: number | null;
  precio: number | null;
  saldo: number;
};

/** Inscripciones de un alumno con el saldo del período vigente ya calculado. */
export function inscripcionesDe(alumnoId: number, alcance: Alcance): InscripcionResumen[] {
  const filtro = filtroAlcance(alcance);

  return db
    .select({
      id: inscripciones.id,
      estado: inscripciones.estado,
      programa: programas.nombre,
      instrumento: instrumentos.nombre,
      docente: docentes.nombre,
      fechaInicio: inscripciones.fechaInicio,
      cicloId: ciclos.id,
      cicloNumero: ciclos.numero,
      iniciaEl: ciclos.iniciaEl,
      terminaEl: ciclos.terminaEl,
      contratadas: ciclos.clasesContratadas,
      minutos: ciclos.minutosPorClase,
      precio: ciclos.precioCentavos,
      // El saldo nunca se guarda: se suma. Ésta es la consulta auditable.
      //
      // Las tablas van calificadas a mano con un alias. Interpolar las columnas de
      // Drizzle aquí las renderiza SIN prefijo de tabla, y entonces `ciclo_id = id`
      // resuelve ambas contra creditos_clase: la subconsulta devuelve 0 en silencio
      // y el saldo que ve el director queda mal sin que nada falle.
      saldo: sql<number>`coalesce((
        SELECT sum(cc.delta) FROM creditos_clase cc
        WHERE cc.ciclo_id = ciclos.id
      ), 0)`,
    })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .innerJoin(docentes, eq(docentes.id, inscripciones.docenteId))
    .leftJoin(ciclos, and(eq(ciclos.inscripcionId, inscripciones.id), eq(ciclos.estado, "abierto")))
    .where(filtro ? and(eq(inscripciones.alumnoId, alumnoId), filtro) : eq(inscripciones.alumnoId, alumnoId))
    .orderBy(desc(inscripciones.creadoEn))
    .all();
}

export function inscripcionPorId(id: number, alcance: Alcance) {
  const filtro = filtroAlcance(alcance);
  return db
    .select({
      id: inscripciones.id,
      alumnoId: inscripciones.alumnoId,
      alumno: alumnos.nombre,
      alumnoCodigo: alumnos.codigo,
      estado: inscripciones.estado,
      programaId: inscripciones.programaId,
      programa: programas.nombre,
      instrumento: instrumentos.nombre,
      docenteId: inscripciones.docenteId,
      docente: docentes.nombre,
      fechaInicio: inscripciones.fechaInicio,
      fechaFin: inscripciones.fechaFin,
      notas: inscripciones.notas,
      recesoDesde: inscripciones.recesoDesde,
      recesoHasta: inscripciones.recesoHasta,
      recesoMotivo: inscripciones.recesoMotivo,
    })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(instrumentos, eq(instrumentos.id, inscripciones.instrumentoId))
    .innerJoin(docentes, eq(docentes.id, inscripciones.docenteId))
    .where(filtro ? and(eq(inscripciones.id, id), filtro) : eq(inscripciones.id, id))
    .get();
}

/** El período abierto de una inscripción, si lo hay. */
export function cicloAbiertoDe(inscripcionId: number) {
  return db.select({ id: ciclos.id }).from(ciclos)
    .where(and(eq(ciclos.inscripcionId, inscripcionId), eq(ciclos.estado, "abierto")))
    .orderBy(desc(ciclos.numero)).get();
}

export function ciclosDe(inscripcionId: number) {
  return db
    .select({
      id: ciclos.id,
      numero: ciclos.numero,
      iniciaEl: ciclos.iniciaEl,
      terminaEl: ciclos.terminaEl,
      contratadas: ciclos.clasesContratadas,
      minutos: ciclos.minutosPorClase,
      precio: ciclos.precioCentavos,
      posposicionesUsadas: ciclos.posposicionesUsadas,
      estado: ciclos.estado,
      saldo: sql<number>`coalesce((
        SELECT sum(cc.delta) FROM creditos_clase cc
        WHERE cc.ciclo_id = ciclos.id
      ), 0)`,
    })
    .from(ciclos)
    .where(eq(ciclos.inscripcionId, inscripcionId))
    .orderBy(desc(ciclos.numero))
    .all();
}

/** El libro mayor de un período, en orden cronológico. Esto es la auditoría. */
export function movimientosDe(cicloId: number) {
  return db
    .select({
      id: creditosClase.id,
      delta: creditosClase.delta,
      motivo: creditosClase.motivo,
      nota: creditosClase.nota,
      creadoEn: creditosClase.creadoEn,
    })
    .from(creditosClase)
    .where(eq(creditosClase.cicloId, cicloId))
    .orderBy(asc(creditosClase.id))
    .all();
}

export function docentesActivos() {
  return db.select({ id: docentes.id, nombre: docentes.nombre })
    .from(docentes).where(eq(docentes.activo, true)).orderBy(asc(docentes.nombre)).all();
}

export function catalogoParaInscribir() {
  return {
    programas: db.select({
      id: programas.id,
      nombre: programas.nombre,
      descripcion: programas.descripcion,
      clases: programas.clasesPorCiclo,
      minutos: programas.minutosPorClase,
      alumnosIncluidos: programas.alumnosIncluidos,
      precio: preciosVigencia.precioCentavos,
    })
      .from(programas)
      .innerJoin(preciosVigencia, and(
        eq(preciosVigencia.programaId, programas.id),
        isNull(preciosVigencia.vigenteHasta),
      ))
      .where(eq(programas.activo, true))
      .orderBy(asc(programas.orden)).all(),
    instrumentos: db.select({ id: instrumentos.id, nombre: instrumentos.nombre })
      .from(instrumentos).where(eq(instrumentos.activo, true))
      .orderBy(asc(instrumentos.orden)).all(),
    docentes: docentesActivos(),
  };
}

// ------------------------------------------------------- planes familiares ---

export type PlanFamiliarDisponible = {
  inscripcionId: number;
  titular: string;
  titularCodigo: string;
  programa: string;
  alumnosIncluidos: number;
  ocupados: number;
  restantes: number;
  precioCentavos: number;
  /** Comparte tutor con el titular: se suma sin más. Si no, hay que confirmar que son familia. */
  tutorEnComun: boolean;
};

/**
 * Planes familiares con lugar libre a los que ESTE alumno puede sumarse.
 *
 * Primero salen los que comparten tutor (no apellido: los apellidos se repiten en
 * Pachuca y el parentesco que la academia sí registró es el del tutor). Los demás
 * también salen, marcados `tutorEnComun: false`: se pueden elegir solo con la
 * confirmación expresa de quien inscribe (abuela adulta y nieta no comparten tutor).
 * Un plan lleno no aparece, de modo que la pantalla no ofrece algo que el servidor
 * va a rechazar.
 */
export function planesFamiliaresDisponibles(
  alumnoId: number,
  programaId: number,
): PlanFamiliarDisponible[] {
  const filas = db
    .select({
      inscripcionId: inscripciones.id,
      // Titular = quien paga: la cuenta del responsable si la hay, si no el propio alumno.
      titular: sql<string>`coalesce((SELECT c.nombre FROM alumnos c WHERE c.id = inscripciones.cuenta_pago_id), ${alumnos.nombre})`,
      titularCodigo: sql<string>`coalesce((SELECT c.codigo FROM alumnos c WHERE c.id = inscripciones.cuenta_pago_id), ${alumnos.codigo})`,
      programa: programas.nombre,
      alumnosIncluidos: programas.alumnosIncluidos,
      precioCentavos: preciosVigencia.precioCentavos,
      ocupados: sql<number>`(
        SELECT count(*) FROM inscripciones cub WHERE cub.cubierta_por_id = inscripciones.id
      )`,
      tutorEnComun: sql<number>`EXISTS (
        SELECT 1 FROM alumnos_tutores a
        JOIN alumnos_tutores b ON b.tutor_id = a.tutor_id
        WHERE a.alumno_id = inscripciones.alumno_id AND b.alumno_id = ${alumnoId}
      )`,
    })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(preciosVigencia, and(
      eq(preciosVigencia.programaId, programas.id),
      isNull(preciosVigencia.vigenteHasta),
    ))
    .where(and(
      eq(inscripciones.programaId, programaId),
      eq(inscripciones.estado, "activa"),
      isNull(inscripciones.cubiertaPorId),
      sql`${inscripciones.alumnoId} <> ${alumnoId}`,
    ))
    .orderBy(asc(alumnos.nombre))
    .all();

  return filas
    .map((f) => ({
      ...f,
      tutorEnComun: Boolean(f.tutorEnComun),
      restantes: cupoRestante(f.alumnosIncluidos, f.ocupados),
    }))
    .filter((f) => f.restantes > 0)
    .sort((a, b) => Number(b.tutorEnComun) - Number(a.tutorEnComun));
}

export type Familia = {
  titularInscripcionId: number;
  titularAlumnoId: number;
  titular: string;
  programa: string;
  alumnosIncluidos: number;
  precioCentavos: number;
  /**
   * Quien paga el plan: la cuenta del responsable (la mamá), o el propio alumno titular si es
   * adulto (la abuela). Un menor nunca es el responsable.
   */
  responsable: { alumnoId: number; nombre: string; esCuenta: boolean };
  /** El titular NO aparece aquí: son las que él cubre. */
  cubiertos: { inscripcionId: number; alumnoId: number; alumno: string }[];
};

/**
 * La familia a la que pertenece una inscripción, vista desde cualquiera de sus
 * miembros. Devuelve null cuando la inscripción es individual.
 */
export function familiaDe(inscripcionId: number): Familia | null {
  const yo = db.select({
    id: inscripciones.id,
    cubiertaPorId: inscripciones.cubiertaPorId,
    alumnosIncluidos: programas.alumnosIncluidos,
  })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .where(eq(inscripciones.id, inscripcionId)).get();

  if (!yo || yo.alumnosIncluidos <= 1) return null;

  const titularId = yo.cubiertaPorId ?? yo.id;

  const t = db.select({
    inscripcionId: inscripciones.id,
    alumnoId: alumnos.id,
    alumno: alumnos.nombre,
    programa: programas.nombre,
    alumnosIncluidos: programas.alumnosIncluidos,
    precioCentavos: ciclos.precioCentavos,
    cuentaPagoId: inscripciones.cuentaPagoId,
  })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .leftJoin(ciclos, and(eq(ciclos.inscripcionId, inscripciones.id), eq(ciclos.estado, "abierto")))
    .where(eq(inscripciones.id, titularId)).get();

  if (!t) return null;

  const cuenta = t.cuentaPagoId !== null
    ? db.select({ id: alumnos.id, nombre: alumnos.nombre }).from(alumnos)
        .where(eq(alumnos.id, t.cuentaPagoId)).get()
    : undefined;

  const cubiertos = db.select({
    inscripcionId: inscripciones.id,
    alumnoId: alumnos.id,
    alumno: alumnos.nombre,
  })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .where(eq(inscripciones.cubiertaPorId, titularId))
    .orderBy(asc(alumnos.nombre))
    .all();

  return {
    titularInscripcionId: t.inscripcionId,
    titularAlumnoId: t.alumnoId,
    titular: t.alumno,
    programa: t.programa,
    alumnosIncluidos: t.alumnosIncluidos,
    precioCentavos: t.precioCentavos ?? 0,
    responsable: cuenta
      ? { alumnoId: cuenta.id, nombre: cuenta.nombre, esCuenta: true }
      : { alumnoId: t.alumnoId, nombre: t.alumno, esCuenta: false },
    cubiertos,
  };
}


export type PlanPagado = {
  titularInscripcionId: number;
  programa: string;
  /** Alumno de la inscripción que lleva el cargo; los demás del plan se ven en la inscripción. */
  alumno: string;
};

/** Los planes familiares que paga una cuenta de responsable (la mamá), para su expediente. */
export function planesQuePaga(cuentaId: number): PlanPagado[] {
  return db.select({
    titularInscripcionId: inscripciones.id,
    programa: programas.nombre,
    alumno: alumnos.nombre,
  })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .where(and(eq(inscripciones.cuentaPagoId, cuentaId), eq(inscripciones.estado, "activa")))
    .orderBy(asc(inscripciones.id))
    .all();
}


/**
 * Pasa el plan familiar de un titular menor a su tutor responsable de pago.
 *
 * Para los planes que se abrieron antes de que el titular fuera el adulto que paga (dos
 * hermanos, uno de ellos como titular). Solo mira hacia adelante y no toca dinero ya
 * cobrado: el plan, sus cargos futuros y la mensualidad vigente SIN pagos aplicados pasan a
 * la cuenta del tutor; lo que ya tiene un abono o un pago se queda donde está, para que
 * los saldos y los recibos ya emitidos no cambien.
 */
export function asignarResponsableDelPlan(
  titularInscripcionId: number,
  tutorId: number,
): { cargosMovidos: number; cuentaId: number } {
  return db.transaction((tx) => {
    const t = tx.select({
      id: inscripciones.id,
      alumnoId: inscripciones.alumnoId,
      cubiertaPorId: inscripciones.cubiertaPorId,
      cuentaPagoId: inscripciones.cuentaPagoId,
      alumnosIncluidos: programas.alumnosIncluidos,
      nacimiento: alumnos.fechaNacimiento,
    })
      .from(inscripciones)
      .innerJoin(programas, eq(programas.id, inscripciones.programaId))
      .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
      .where(eq(inscripciones.id, titularInscripcionId)).get();

    if (!t) throw new Error("La inscripción no existe.");
    if (t.alumnosIncluidos <= 1 || t.cubiertaPorId !== null) {
      throw new Error("Solo el titular de un plan familiar tiene responsable de pago.");
    }
    if (t.nacimiento !== null && !esMenorDeEdad(t.nacimiento)) {
      throw new Error("El titular es adulto: él mismo es el responsable de pago.");
    }

    const vinculo = tx.select({ n: sql<number>`count(*)` }).from(alumnosTutores)
      .where(and(eq(alumnosTutores.alumnoId, t.alumnoId), eq(alumnosTutores.tutorId, tutorId))).get();
    if (!vinculo || vinculo.n === 0) throw new Error("Ese tutor no está vinculado al alumno titular.");

    const cuentaId = cuentaDeTutor(tx, tutorId);
    tx.update(inscripciones).set({ cuentaPagoId: cuentaId })
      .where(eq(inscripciones.id, titularInscripcionId)).run();

    // Solo los cargos del plan sin ningún pago aplicado: mover uno con abonos separaría el
    // pago de su cargo y descuadraría el saldo del alumno y el de la cuenta.
    const sinPagos = tx.select({ id: cargos.id }).from(cargos)
      .where(and(
        eq(cargos.inscripcionId, titularInscripcionId),
        eq(cargos.concepto, "mensualidad"),
        eq(cargos.cancelado, false),
        sql`NOT EXISTS (SELECT 1 FROM aplicaciones ap WHERE ap.cargo_id = cargos.id)`,
      )).all();
    for (const c of sinPagos) {
      tx.update(cargos).set({ alumnoId: cuentaId }).where(eq(cargos.id, c.id)).run();
    }
    return { cargosMovidos: sinPagos.length, cuentaId };
  });
}


export type OpcionCambioDePlan = { id: number; nombre: string; alumnosIncluidos: number; precioCentavos: number };

/**
 * A qué programas familiares se puede pasar un plan sin rehacer nada: los que dan las mismas
 * clases por alumno y cubren al menos a los que ya están. El caso típico: de Duet de 2 a Duet de 3.
 */
export function opcionesParaCambiarPlan(titularInscripcionId: number): OpcionCambioDePlan[] {
  const t = db.select({
    programaId: inscripciones.programaId,
    cubiertaPorId: inscripciones.cubiertaPorId,
    clases: programas.clasesPorCiclo,
    minutos: programas.minutosPorClase,
    incluidos: programas.alumnosIncluidos,
  })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .where(eq(inscripciones.id, titularInscripcionId)).get();
  if (!t || t.cubiertaPorId !== null || t.incluidos <= 1) return [];

  const cubiertas = db.select({ n: sql<number>`count(*)` }).from(inscripciones)
    .where(and(eq(inscripciones.cubiertaPorId, titularInscripcionId), eq(inscripciones.estado, "activa"))).get()?.n ?? 0;
  const miembros = cubiertas + 1;

  return db.select({
    id: programas.id, nombre: programas.nombre, alumnosIncluidos: programas.alumnosIncluidos,
    precioCentavos: preciosVigencia.precioCentavos,
  })
    .from(programas)
    .innerJoin(preciosVigencia, and(eq(preciosVigencia.programaId, programas.id), isNull(preciosVigencia.vigenteHasta)))
    .where(and(
      eq(programas.activo, true),
      eq(programas.clasesPorCiclo, t.clases),
      eq(programas.minutosPorClase, t.minutos),
      sql`${programas.alumnosIncluidos} > 1`,
      sql`${programas.alumnosIncluidos} >= ${miembros}`,
      sql`${programas.id} <> ${t.programaId}`,
    ))
    .orderBy(asc(programas.alumnosIncluidos), asc(programas.orden))
    .all();
}

/**
 * Cambia un plan familiar a otro programa (típicamente de Duet de 2 a Duet de 3 cuando la
 * familia suma un integrante). Todo en una transacción:
 *
 * - el titular y todos los alumnos que cubre pasan al programa nuevo (el plan exige el mismo
 *   programa para todos);
 * - el período vigente del titular y su cargo toman el precio vigente del programa nuevo;
 * - se rechaza si ese cargo ya tiene pagos aplicados: el dinero cobrado no puede quedar contra
 *   un precio distinto. La salida es anular el pago y cambiar el plan.
 *
 * Los períodos ya cerrados, sus cargos y las clases no se tocan. Los créditos tampoco: el
 * programa nuevo debe dar las mismas clases por alumno.
 */
export function cambiarProgramaDelPlan(
  titularInscripcionId: number,
  programaNuevoId: number,
): { de: string; a: string; precioAntesCentavos: number; precioDespuesCentavos: number; miembros: number } {
  return db.transaction((tx) => {
    const t = tx.select({
      id: inscripciones.id,
      estado: inscripciones.estado,
      cubiertaPorId: inscripciones.cubiertaPorId,
      programaId: inscripciones.programaId,
      nombre: programas.nombre,
      clases: programas.clasesPorCiclo,
      minutos: programas.minutosPorClase,
      incluidos: programas.alumnosIncluidos,
    })
      .from(inscripciones)
      .innerJoin(programas, eq(programas.id, inscripciones.programaId))
      .where(eq(inscripciones.id, titularInscripcionId)).get();
    if (!t) throw new Error("La inscripción no existe.");

    const nuevo = tx.select({
      id: programas.id, nombre: programas.nombre, clases: programas.clasesPorCiclo,
      minutos: programas.minutosPorClase, incluidos: programas.alumnosIncluidos, activo: programas.activo,
    }).from(programas).where(eq(programas.id, programaNuevoId)).get();
    if (!nuevo) throw new Error("El programa no existe.");

    const cubiertas = tx.select({ id: inscripciones.id }).from(inscripciones)
      .where(and(eq(inscripciones.cubiertaPorId, titularInscripcionId), eq(inscripciones.estado, "activa"))).all();

    // El cargo del período vigente y si ya recibió pagos.
    const ciclo = tx.select({ id: ciclos.id, precio: ciclos.precioCentavos }).from(ciclos)
      .where(and(eq(ciclos.inscripcionId, titularInscripcionId), eq(ciclos.estado, "abierto"))).get();
    const cargo = ciclo
      ? tx.select({ id: cargos.id }).from(cargos)
          .where(and(eq(cargos.cicloId, ciclo.id), eq(cargos.concepto, "mensualidad"), eq(cargos.cancelado, false))).get()
      : undefined;
    const pagado = cargo
      ? tx.select({ n: sql<number>`count(*)` }).from(aplicaciones).where(eq(aplicaciones.cargoId, cargo.id)).get()?.n ?? 0
      : 0;

    const motivo = motivoParaRechazarCambioDePlan({
      esTitular: t.cubiertaPorId === null,
      titularActivo: t.estado === "activa",
      miembros: cubiertas.length + 1,
      actual: { programaId: t.programaId, clases: t.clases, minutos: t.minutos, alumnosIncluidos: t.incluidos },
      nuevo: {
        programaId: nuevo.id, clases: nuevo.clases, minutos: nuevo.minutos,
        alumnosIncluidos: nuevo.incluidos, activo: nuevo.activo,
      },
      pagosAplicados: pagado > 0,
    });
    if (motivo) throw new Error(motivo);

    const precio = tx.select({ v: preciosVigencia.precioCentavos }).from(preciosVigencia)
      .where(and(eq(preciosVigencia.programaId, nuevo.id), isNull(preciosVigencia.vigenteHasta))).get();
    if (!precio) throw new Error("El programa nuevo no tiene precio vigente.");

    // El plan exige un solo programa para todos sus integrantes.
    const ids = [titularInscripcionId, ...cubiertas.map((c) => c.id)];
    for (const id of ids) {
      tx.update(inscripciones).set({ programaId: nuevo.id }).where(eq(inscripciones.id, id)).run();
    }
    if (ciclo) {
      tx.update(ciclos).set({ precioCentavos: precio.v }).where(eq(ciclos.id, ciclo.id)).run();
      if (cargo) tx.update(cargos).set({ montoCentavos: precio.v }).where(eq(cargos.id, cargo.id)).run();
    }

    return {
      de: t.nombre, a: nuevo.nombre, precioAntesCentavos: ciclo?.precio ?? 0,
      precioDespuesCentavos: precio.v, miembros: ids.length,
    };
  });
}


export type PlanDestino = {
  inscripcionId: number;
  /** Quien paga el plan: la cuenta del responsable o el propio alumno titular. */
  titular: string;
  titularCodigo: string;
  programa: string;
  restantes: number;
  tutorEnComun: boolean;
};

/**
 * Planes familiares a los que se puede mover una inscripción que hoy es titular de su propio
 * plan: de cualquier familia, con lugar libre y que den las mismas clases por alumno. Salen
 * primero los que comparten tutor; para los demás hay que confirmar que son familia.
 */
export function planesParaMoverse(inscripcionId: number): PlanDestino[] {
  const yo = db.select({
    alumnoId: inscripciones.alumnoId,
    clases: programas.clasesPorCiclo,
    minutos: programas.minutosPorClase,
  })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .where(eq(inscripciones.id, inscripcionId)).get();
  if (!yo) return [];

  const filas = db.select({
    inscripcionId: inscripciones.id,
    titular: sql<string>`coalesce((SELECT c.nombre FROM alumnos c WHERE c.id = inscripciones.cuenta_pago_id), ${alumnos.nombre})`,
    titularCodigo: sql<string>`coalesce((SELECT c.codigo FROM alumnos c WHERE c.id = inscripciones.cuenta_pago_id), ${alumnos.codigo})`,
    programa: programas.nombre,
    incluidos: programas.alumnosIncluidos,
    ocupados: sql<number>`(SELECT count(*) FROM inscripciones cub WHERE cub.cubierta_por_id = inscripciones.id)`,
    tutorEnComun: sql<number>`EXISTS (
      SELECT 1 FROM alumnos_tutores a JOIN alumnos_tutores b ON b.tutor_id = a.tutor_id
      WHERE a.alumno_id = inscripciones.alumno_id AND b.alumno_id = ${yo.alumnoId}
    )`,
  })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .where(and(
      eq(inscripciones.estado, "activa"),
      isNull(inscripciones.cubiertaPorId),
      sql`${inscripciones.id} <> ${inscripcionId}`,
      sql`${inscripciones.alumnoId} <> ${yo.alumnoId}`,
      sql`${programas.alumnosIncluidos} > 1`,
      eq(programas.clasesPorCiclo, yo.clases),
      eq(programas.minutosPorClase, yo.minutos),
    ))
    .orderBy(asc(alumnos.nombre))
    .all();

  return filas
    .map((f) => ({
      inscripcionId: f.inscripcionId, titular: f.titular, titularCodigo: f.titularCodigo,
      programa: f.programa, tutorEnComun: Boolean(f.tutorEnComun),
      restantes: cupoRestante(f.incluidos, f.ocupados),
    }))
    .filter((f) => f.restantes > 0)
    .sort((a, b) => Number(b.tutorEnComun) - Number(a.tutorEnComun));
}

/**
 * Mueve la inscripción de un alumno que abrió su propio plan familiar al plan de otro titular.
 * El caso: se inscribió a Gael «abriendo un plan nuevo» y la familia ya tenía un plan con lugar.
 *
 * Solo procede si el plan de origen está recién abierto: un solo período, sin otros integrantes y
 * sin pagos aplicados a su cargo. Entonces, en una transacción: el alumno pasa al programa del plan
 * destino y queda cubierto por él (su período abre en $0) y la mensualidad que se le había cargado
 * se cancela, porque el precio del grupo ya lo paga el titular destino. Sus clases y créditos se
 * conservan. Las mismas reglas de cupo, programa y tutor (o confirmación de familia) que al
 * sumarse desde cero.
 */
export function moverInscripcionAPlan(
  inscripcionId: number,
  titularDestinoId: number,
  familiaConfirmada: boolean,
): { destino: string; programa: string; cargosCancelados: number } {
  return db.transaction((tx) => {
    const o = tx.select({
      id: inscripciones.id,
      alumnoId: inscripciones.alumnoId,
      programaId: inscripciones.programaId,
      estado: inscripciones.estado,
      cubiertaPorId: inscripciones.cubiertaPorId,
      clases: programas.clasesPorCiclo,
      minutos: programas.minutosPorClase,
      incluidos: programas.alumnosIncluidos,
    })
      .from(inscripciones)
      .innerJoin(programas, eq(programas.id, inscripciones.programaId))
      .where(eq(inscripciones.id, inscripcionId)).get();
    if (!o) throw new Error("La inscripción no existe.");
    if (o.estado !== "activa") throw new Error("La inscripción ya no está activa.");
    if (o.cubiertaPorId !== null) throw new Error("Esa inscripción ya está en el plan de otro titular.");
    if (o.incluidos <= 1) throw new Error("Solo un plan familiar se puede mover a otro plan familiar.");

    const propias = tx.select({ n: sql<number>`count(*)` }).from(inscripciones)
      .where(eq(inscripciones.cubiertaPorId, inscripcionId)).get()?.n ?? 0;
    if (propias > 0) {
      throw new Error("Su plan ya tiene otros integrantes: usa «Cambiar el plan» en lugar de moverlo.");
    }

    const d = tx.select({
      id: inscripciones.id,
      programaId: inscripciones.programaId,
      programa: programas.nombre,
      clases: programas.clasesPorCiclo,
      minutos: programas.minutosPorClase,
      incluidos: programas.alumnosIncluidos,
      cubiertaPorId: inscripciones.cubiertaPorId,
    })
      .from(inscripciones)
      .innerJoin(programas, eq(programas.id, inscripciones.programaId))
      .where(eq(inscripciones.id, titularDestinoId)).get();
    if (!d) throw new Error("El plan al que lo quieres mover no existe.");
    if (d.clases !== o.clases || d.minutos !== o.minutos) {
      throw new Error("Ese plan da otras clases por alumno: no se puede mover a mitad de período.");
    }

    // Solo un plan recién abierto: un período, y su cargo sin pagos aplicados.
    const periodos = tx.select({ id: ciclos.id }).from(ciclos).where(eq(ciclos.inscripcionId, inscripcionId)).all();
    if (periodos.length !== 1) {
      throw new Error("Su plan ya tiene renovaciones: solo se mueve un plan recién abierto.");
    }
    const susCargos = tx.select({ id: cargos.id }).from(cargos)
      .where(and(eq(cargos.cicloId, periodos[0]!.id), eq(cargos.cancelado, false))).all();
    for (const c of susCargos) {
      const pagado = tx.select({ n: sql<number>`count(*)` }).from(aplicaciones).where(eq(aplicaciones.cargoId, c.id)).get()?.n ?? 0;
      if (pagado > 0) {
        throw new Error("Su cargo ya tiene pagos aplicados. Anula ese pago primero y vuelve a intentarlo.");
      }
    }

    // Mismas reglas que al sumarse desde cero: mismo programa, cupo, plan activo y tutor/confirmación.
    exigirCoberturaValida(
      tx, titularDestinoId,
      { alumnoId: o.alumnoId, programaId: d.programaId, familiaConfirmada },
      d.incluidos,
    );

    tx.update(inscripciones)
      .set({ programaId: d.programaId, cubiertaPorId: titularDestinoId, cuentaPagoId: null })
      .where(eq(inscripciones.id, inscripcionId)).run();
    // Cubierta: su período abre en cero, la mensualidad ya viene en el cargo del titular destino.
    tx.update(ciclos).set({ precioCentavos: 0 }).where(eq(ciclos.id, periodos[0]!.id)).run();
    for (const c of susCargos) {
      tx.update(cargos).set({
        cancelado: true,
        motivoCancelacion: "El alumno se sumó a otro plan familiar: el precio lo cubre el titular de ese plan.",
      }).where(eq(cargos.id, c.id)).run();
    }
    return { destino: d.programa, programa: d.programa, cargosCancelados: susCargos.length };
  });
}


export type IntegrantePlan = { inscripcionId: number; alumno: string };

/**
 * Los alumnos con inscripción activa en el plan familiar de esta inscripción (el titular y los que
 * cubre), en un orden estable. null si la inscripción no es de un plan familiar. El comprobante
 * pide las fechas y horarios de las clases de cada uno por separado.
 */
export function integrantesDelPlan(inscripcionId: number): IntegrantePlan[] | null {
  const yo = db.select({
    id: inscripciones.id, cubiertaPorId: inscripciones.cubiertaPorId, incluidos: programas.alumnosIncluidos,
  })
    .from(inscripciones)
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .where(eq(inscripciones.id, inscripcionId)).get();
  if (!yo || yo.incluidos <= 1) return null;
  const titularId = yo.cubiertaPorId ?? yo.id;

  return db.select({ inscripcionId: inscripciones.id, alumno: alumnos.nombre })
    .from(inscripciones)
    .innerJoin(alumnos, eq(alumnos.id, inscripciones.alumnoId))
    .where(and(
      eq(inscripciones.estado, "activa"),
      sql`(${inscripciones.id} = ${titularId} OR ${inscripciones.cubiertaPorId} = ${titularId})`,
    ))
    .orderBy(sql`${inscripciones.id} <> ${titularId}`, asc(inscripciones.id))
    .all();
}
