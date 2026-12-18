/**
 * Mantiene las fechas REALES de cada período (ver fechasRealesDelPeriodo) y el texto de período de
 * su mensualidad, que es lo que imprime el comprobante de pago.
 *
 * Sin "server-only" y con rutas relativas a propósito: `db:migrate` lo usa al desplegar para
 * recalcular todos los períodos (es idempotente: recalcular dos veces da lo mismo).
 */

import { and, eq } from "drizzle-orm";

import { db } from "../../db/index";
import { cargos, ciclos, clases, inscripciones, programas } from "../../db/schema/index";
import { fechasRealesDelPeriodo } from "../dominio/ciclos";
import { fechaCivil } from "../zona";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Texto de período que el sistema escribe en un cargo; uno editado a mano no se toca. */
const AUTOMATICO = /^\d{4}-\d{2}-\d{2} al \d{4}-\d{2}-\d{2}$/;

/**
 * Recalcula las fechas de un período a partir de sus clases y, si cambiaron, las guarda junto con
 * el período y el vencimiento de su mensualidad (cláusula 3ª: se paga al inicio de la primera
 * clase). Devuelve true si algo cambió.
 */
export function recalcularFechasDelPeriodo(cicloId: number, tx?: Tx): boolean {
  const e = tx ?? db;
  const ciclo = e.select({
    iniciaEl: ciclos.iniciaEl, terminaEl: ciclos.terminaEl,
    iniciaElPlan: ciclos.iniciaElPlan, terminaElPlan: ciclos.terminaElPlan,
    contratadas: ciclos.clasesContratadas, estado: ciclos.estado,
    minutosPerCredito: programas.minutosPerCredito,
  }).from(ciclos)
    .innerJoin(inscripciones, eq(inscripciones.id, ciclos.inscripcionId))
    .innerJoin(programas, eq(programas.id, inscripciones.programaId))
    .where(eq(ciclos.id, cicloId)).get();
  if (!ciclo) return false;

  const plan = {
    iniciaEl: ciclo.iniciaElPlan ?? ciclo.iniciaEl,
    terminaEl: ciclo.terminaElPlan ?? ciclo.terminaEl,
  };
  const filas = e.select({
    iniciaEn: clases.iniciaEn, minutos: clases.minutos, estado: clases.estado, origen: clases.origen,
  }).from(clases).where(eq(clases.cicloId, cicloId)).all();

  const real = fechasRealesDelPeriodo({
    plan,
    contratadas: ciclo.contratadas,
    cerrado: ciclo.estado === "cerrado",
    clases: filas.map((f) => ({
      fecha: fechaCivil(f.iniciaEn),
      estado: f.estado,
      creditos: Math.max(1, Math.round(f.minutos / ciclo.minutosPerCredito)),
      reposicion: f.origen === "extra",
    })),
  });

  const cambio = real.iniciaEl !== ciclo.iniciaEl || real.terminaEl !== ciclo.terminaEl;
  if (cambio || ciclo.iniciaElPlan === null) {
    e.update(ciclos).set({
      iniciaEl: real.iniciaEl, terminaEl: real.terminaEl,
      iniciaElPlan: plan.iniciaEl, terminaElPlan: plan.terminaEl,
    }).where(eq(ciclos.id, cicloId)).run();
  }

  // La mensualidad del período dice las fechas reales (es lo que sale en el comprobante de pago).
  const textoNuevo = `${real.iniciaEl} al ${real.terminaEl}`;
  const cargosDelPeriodo = e.select({ id: cargos.id, periodo: cargos.periodo, venceEl: cargos.venceEl })
    .from(cargos)
    .where(and(eq(cargos.cicloId, cicloId), eq(cargos.concepto, "mensualidad"))).all();
  for (const k of cargosDelPeriodo) {
    const auto = k.periodo === null || AUTOMATICO.test(k.periodo);
    if (!auto || k.periodo === textoNuevo) continue;
    const venceAuto = k.venceEl === ciclo.iniciaEl || k.venceEl === plan.iniciaEl;
    e.update(cargos).set({
      periodo: textoNuevo,
      ...(venceAuto ? { venceEl: real.iniciaEl } : {}),
    }).where(eq(cargos.id, k.id)).run();
  }
  return cambio;
}

/** Recalcula los períodos abiertos de una inscripción (tras cancelar clases en bloque). */
export function recalcularPeriodosDeInscripcion(inscripcionId: number, tx?: Tx): void {
  const e = tx ?? db;
  const ids = e.select({ id: ciclos.id }).from(ciclos)
    .where(and(eq(ciclos.inscripcionId, inscripcionId), eq(ciclos.estado, "abierto"))).all();
  for (const { id } of ids) recalcularFechasDelPeriodo(id, tx);
}

/** Recalcula todos los períodos. Lo corre `db:migrate` en cada despliegue. */
export function recalcularTodosLosPeriodos(): number {
  const ids = db.select({ id: ciclos.id }).from(ciclos).all();
  let cambiados = 0;
  db.transaction((tx) => {
    for (const { id } of ids) if (recalcularFechasDelPeriodo(id, tx)) cambiados += 1;
  });
  return cambiados;
}
