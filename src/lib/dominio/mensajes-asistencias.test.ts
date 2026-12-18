import { test } from "node:test";
import assert from "node:assert/strict";

import { mensajeAsistencias, primerNombre } from "./mensajes-asistencias.ts";

const base = { destinatario: "Mariana Ruiz Gómez", alumno: "Leonardo Pérez", periodo: 2, fechas: "26 oct – 25 nov 2026", delPeriodo: 4, reposiciones: 0, reprogramadas: 0 };

test("saluda por el primer nombre y resume el período", () => {
  const m = mensajeAsistencias(base);
  assert.match(m, /^Hola, Mariana 👋/);
  assert.match(m, /\*Leonardo Pérez\* del \*Período 2\* \(26 oct – 25 nov 2026\): 4 clases tomadas\./);
});

test("separa reposiciones y cuenta reprogramadas en singular y plural", () => {
  assert.match(mensajeAsistencias({ ...base, reposiciones: 2, reprogramadas: 1 }),
    /6 clases tomadas \(4 del período y 2 de reposición\) y 1 clase reprogramada\./);
  assert.match(mensajeAsistencias({ ...base, delPeriodo: 1, reprogramadas: 2 }), /1 clase tomada y 2 clases reprogramadas\./);
});

test("sin destinatario saluda genérico", () => {
  assert.match(mensajeAsistencias({ ...base, destinatario: "  " }), /^Hola 👋 Te compartimos/);
  assert.equal(primerNombre(null), null);
});
