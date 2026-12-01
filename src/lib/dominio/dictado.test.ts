import assert from "node:assert/strict";
import test from "node:test";

import { mensajeDeErrorDictado, unirDictado } from "./dictado.ts";

test("lo primero que se dicta empieza con mayúscula", () => {
  assert.equal(unirDictado("", "mandar contrato a la maestra"), "Mandar contrato a la maestra");
  assert.equal(unirDictado("   ", " hola "), "Hola");
});

test("a mitad de una oración se pega con un espacio y sin mayúscula", () => {
  assert.equal(unirDictado("Mandar contrato", "a la maestra"), "Mandar contrato a la maestra");
  assert.equal(unirDictado("Mandar contrato ", "a la maestra"), "Mandar contrato a la maestra");
});

test("después de un punto o un salto de línea empieza oración nueva", () => {
  assert.equal(unirDictado("Primera idea.", "segunda idea"), "Primera idea. Segunda idea");
  assert.equal(unirDictado("Primera idea\n", "segunda idea"), "Primera idea\nSegunda idea");
  assert.equal(unirDictado("¿Y si abrimos otro grupo?", "sería buena idea"), "¿Y si abrimos otro grupo? Sería buena idea");
});

test("lo vacío no cambia nada y los espacios dobles se normalizan", () => {
  assert.equal(unirDictado("Hola", "   "), "Hola");
  assert.equal(unirDictado("Hola", "uno   dos\n tres"), "Hola uno dos tres");
});

test("mensajes de error: permiso, sin voz, sin micrófono, sin red; detenerlo uno mismo no es error", () => {
  assert.match(mensajeDeErrorDictado("not-allowed") ?? "", /permiso/);
  assert.match(mensajeDeErrorDictado("no-speech") ?? "", /No se escuchó/);
  assert.match(mensajeDeErrorDictado("audio-capture") ?? "", /micrófono/);
  assert.match(mensajeDeErrorDictado("network") ?? "", /internet/);
  assert.equal(mensajeDeErrorDictado("aborted"), null);
  assert.ok(mensajeDeErrorDictado("otra cosa"));
});
