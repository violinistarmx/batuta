import assert from "node:assert/strict";
import test from "node:test";

import { motivoParaRechazarReceso, motivoParaRechazarReincorporacion, validarReceso } from "./receso.ts";

const base = { estado: "activa", titularConIntegrantes: false, clasesFuturas: 0, cancelarClases: false };

test("una inscripción activa sin clases pendientes pasa a receso", () => {
  assert.equal(motivoParaRechazarReceso(base), null);
});

test("con clases agendadas hay que decidir qué hacer con ellas", () => {
  assert.match(motivoParaRechazarReceso({ ...base, clasesFuturas: 3 }) ?? "", /3 clases agendadas/);
  assert.match(motivoParaRechazarReceso({ ...base, clasesFuturas: 1 }) ?? "", /1 clase agendada\./);
  assert.equal(motivoParaRechazarReceso({ ...base, clasesFuturas: 3, cancelarClases: true }), null);
});

test("no se pone en receso al titular de un plan familiar con integrantes", () => {
  assert.match(motivoParaRechazarReceso({ ...base, titularConIntegrantes: true }) ?? "", /titular de un plan familiar/);
});

test("solo una inscripción activa; una que ya está en receso o dada de baja no", () => {
  assert.match(motivoParaRechazarReceso({ ...base, estado: "suspendida" }) ?? "", /Ya está en receso/);
  assert.match(motivoParaRechazarReceso({ ...base, estado: "finalizada" }) ?? "", /activa/);
});

test("reincorporar: solo desde receso y no si el titular de su plan sigue en receso", () => {
  assert.equal(motivoParaRechazarReincorporacion({ estado: "suspendida", titularEnReceso: false }), null);
  assert.match(motivoParaRechazarReincorporacion({ estado: "activa", titularEnReceso: false }) ?? "", /no está en receso/);
  assert.match(motivoParaRechazarReincorporacion({ estado: "suspendida", titularEnReceso: true }) ?? "", /titular/);
});

test("validar el receso: motivo y fechas", () => {
  assert.equal(validarReceso({ desde: "2026-12-11", motivo: " " }).ok, false);
  assert.equal(validarReceso({ desde: "", motivo: "Sin espacio" }).ok, false);
  assert.equal(validarReceso({ desde: "2026-12-11", hasta: "2026-12-01", motivo: "Sin espacio" }).ok, false);
  assert.equal(validarReceso({ desde: "2026-12-11", hasta: "mañana", motivo: "Sin espacio" }).ok, false);
  const r = validarReceso({ desde: "2026-12-11", hasta: "", motivo: " Sin espacio en la sede " });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.datos, { desde: "2026-12-11", hasta: null, motivo: "Sin espacio en la sede" });
});
