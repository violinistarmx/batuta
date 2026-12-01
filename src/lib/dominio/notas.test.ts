import assert from "node:assert/strict";
import test from "node:test";

import { MAX_CONTENIDO, MAX_TITULO, nombreDeTipo, resumenDeNota, seCumple, tipoValido, validarNota } from "./notas.ts";

test("solo el contenido es obligatorio", () => {
  assert.equal(validarNota({ contenido: "   " }).ok, false);
  const r = validarNota({ contenido: " Clases de ensamble los sábados " });
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.datos, { tipo: "idea", titulo: null, contenido: "Clases de ensamble los sábados" });
});

test("el tipo desconocido cae en «idea»", () => {
  assert.equal(tipoValido("lluvia"), "lluvia");
  assert.equal(tipoValido("otra cosa"), "idea");
  assert.equal(nombreDeTipo("aprendizaje"), "Aprendizaje");
});

test("rechaza lo demasiado largo", () => {
  assert.equal(validarNota({ contenido: "x".repeat(MAX_CONTENIDO + 1) }).ok, false);
  assert.equal(validarNota({ contenido: "x", titulo: "t".repeat(MAX_TITULO + 1) }).ok, false);
  assert.ok(validarNota({ contenido: "x".repeat(MAX_CONTENIDO) }).ok);
});

test("el título vacío es null y los saltos de línea se normalizan", () => {
  const r = validarNota({ contenido: "a\r\nb", titulo: "  " });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.datos.titulo, null); assert.equal(r.datos.contenido, "a\nb"); }
});

test("resumenDeNota usa la primera línea con texto, recortada", () => {
  assert.equal(resumenDeNota("\n\n  Primera idea \nsegunda"), "Primera idea");
  assert.equal(resumenDeNota("x".repeat(100), 10), "xxxxxxxxx…");
});

test("objetivos y pendientes se pueden marcar como cumplidos; lo demás no", () => {
  assert.equal(seCumple("objetivo"), true);
  assert.equal(seCumple("pendiente"), true);
  assert.equal(seCumple("idea"), false);
  assert.equal(tipoValido("objetivo"), "objetivo");
});
