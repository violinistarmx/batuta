import { test } from "node:test";
import assert from "node:assert/strict";

import { fechasRealesDelPeriodo } from "./ciclos.ts";

const plan = { iniciaEl: "2026-10-26", terminaEl: "2026-11-25" };
const c = (fecha: string, estado = "asistio", creditos = 2, reposicion = false) => ({ fecha, estado, creditos, reposicion });

test("sin clases conserva las fechas del plan", () => {
  assert.deepEqual(fechasRealesDelPeriodo({ plan, clases: [], contratadas: 8, cerrado: false }), plan);
});

test("cerrado: de la primera a la última clase tomada, ignorando canceladas y reprogramadas", () => {
  const r = fechasRealesDelPeriodo({
    plan, contratadas: 8, cerrado: true,
    clases: [c("2026-10-31"), c("2026-11-07", "cancelada"), c("2026-11-14", "falta"), c("2026-11-20"), c("2026-11-21", "reprogramada"), c("2026-12-05")],
  });
  assert.deepEqual(r, { iniciaEl: "2026-10-31", terminaEl: "2026-12-05" });
});

test("abierto y completo (todas sus clases agendadas): termina en la última", () => {
  const r = fechasRealesDelPeriodo({
    plan, contratadas: 8, cerrado: false,
    clases: [c("2026-11-28", "programada"), c("2026-12-05", "programada"), c("2026-12-12", "programada"), c("2026-12-19", "programada")],
  });
  assert.deepEqual(r, { iniciaEl: "2026-11-28", terminaEl: "2026-12-19" });
});

test("abierto e incompleto: estima un mes desde la primera clase, o la última si es más tarde", () => {
  assert.deepEqual(
    fechasRealesDelPeriodo({ plan, contratadas: 8, cerrado: false, clases: [c("2026-12-12")] }),
    { iniciaEl: "2026-12-12", terminaEl: "2027-01-11" },
  );
  assert.deepEqual(
    fechasRealesDelPeriodo({ plan, contratadas: 8, cerrado: false, clases: [c("2026-12-12"), c("2027-01-20", "programada")] }),
    { iniciaEl: "2026-12-12", terminaEl: "2027-01-20" },
  );
});

test("las reposiciones extienden las fechas pero no completan el período", () => {
  const r = fechasRealesDelPeriodo({
    plan, contratadas: 4, cerrado: false,
    clases: [c("2026-11-01", "asistio", 2), c("2026-11-08", "asistio", 1, true), c("2026-11-09", "asistio", 1, true)],
  });
  assert.deepEqual(r, { iniciaEl: "2026-11-01", terminaEl: "2026-11-30" });
});
