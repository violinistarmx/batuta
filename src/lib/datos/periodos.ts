import "server-only";

import { and, asc, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { aplicaciones, cargos, ciclos, inscripciones, pagos, recibos } from "@/db/schema/index";

export type ReciboDePeriodo = { id: number; folio: string; montoCentavos: number };

export type CobroDePeriodo = {
  cargoId: number;
  montoCentavos: number;
  aplicadoCentavos: number;
  /** "pagada" | "abono" | "sin_pago" */
  estado: "pagada" | "abono" | "sin_pago";
  recibos: ReciboDePeriodo[];
  /** true cuando la mensualidad vive en el plan del titular (alumno cubierto). */
  delTitular: boolean;
};

/**
 * La mensualidad de un período y los recibos con que se pagó. Si el alumno está cubierto por un
 * plan familiar, su período abre en $0 y la mensualidad está en el período del titular que
 * coincide en fechas.
 */
export function cobroDelPeriodo(
  cicloId: number,
  inscripcionId: number,
): CobroDePeriodo | null {
  const yo = db.select({ cubiertaPorId: inscripciones.cubiertaPorId })
    .from(inscripciones).where(eq(inscripciones.id, inscripcionId)).get();
  const c = db.select({ iniciaEl: ciclos.iniciaEl, terminaEl: ciclos.terminaEl })
    .from(ciclos).where(eq(ciclos.id, cicloId)).get();
  if (!yo || !c) return null;

  let cicloDelCargo = cicloId;
  const delTitular = yo.cubiertaPorId !== null;
  if (delTitular) {
    const t = db.select({ id: ciclos.id }).from(ciclos)
      .where(and(
        eq(ciclos.inscripcionId, yo.cubiertaPorId!),
        lte(ciclos.iniciaEl, c.terminaEl),
        gte(ciclos.terminaEl, c.iniciaEl),
      ))
      .orderBy(asc(sql`abs(julianday(${ciclos.iniciaEl}) - julianday(${c.iniciaEl}))`))
      .get();
    if (!t) return null;
    cicloDelCargo = t.id;
  }

  const cargo = db.select({
    id: cargos.id,
    monto: cargos.montoCentavos,
    aplicado: sql<number>`coalesce((
      SELECT sum(ap.monto_centavos) FROM aplicaciones ap WHERE ap.cargo_id = cargos.id
    ), 0)`,
  }).from(cargos)
    .where(and(
      eq(cargos.cicloId, cicloDelCargo),
      eq(cargos.concepto, "mensualidad"),
      eq(cargos.cancelado, false),
    ))
    .orderBy(asc(cargos.id)).get();
  if (!cargo) return null;

  const rs = db.select({ id: recibos.id, folio: recibos.folio, monto: aplicaciones.montoCentavos })
    .from(aplicaciones)
    .innerJoin(pagos, eq(pagos.id, aplicaciones.pagoId))
    .innerJoin(recibos, eq(recibos.pagoId, pagos.id))
    .where(eq(aplicaciones.cargoId, cargo.id))
    .orderBy(asc(recibos.id)).all();

  return {
    cargoId: cargo.id,
    montoCentavos: cargo.monto,
    aplicadoCentavos: cargo.aplicado,
    estado: cargo.aplicado >= cargo.monto ? "pagada" : cargo.aplicado > 0 ? "abono" : "sin_pago",
    recibos: rs.map((r) => ({ id: r.id, folio: r.folio, montoCentavos: r.monto })),
    delTitular,
  };
}
