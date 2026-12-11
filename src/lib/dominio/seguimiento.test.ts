import assert from "node:assert/strict";
import test from "node:test";

import { MENSAJES_PLANEACION, armarMensajePlaneacion, lineaDePendiente, varianteSugerida } from "./mensajes-planeacion.ts";
import { estadoDePlaneacion, esReclamable, resumir, semanaDe, sumarDias } from "./seguimiento.ts";

const ahora = new Date("2026-12-14T20:00:00Z");
const h = (horas: number) => new Date(ahora.getTime() + horas * 3_600_000);

test("estado de la planeación de una clase", () => {
  const e = (estado: string, inicia: Date, tiene: boolean) => estadoDePlaneacion({ estado, iniciaEn: inicia, tienePlaneacion: tiene }, ahora, 24);
  assert.equal(e("programada", h(2), true), "subida");
  assert.equal(e("asistio", h(-5), true), "subida");
  assert.equal(e("asistio", h(-5), false), "atrasada");
  assert.equal(e("programada", h(-1), false), "atrasada");
  assert.equal(e("programada", h(10), false), "por_subir");
  assert.equal(e("programada", h(24), false), "por_subir");
  assert.equal(e("programada", h(25), false), "futura");
  assert.equal(e("cancelada", h(-5), false), "no_aplica");
  assert.equal(e("reprogramada", h(5), false), "no_aplica");
});

test("resumen: el cumplimiento cuenta solo lo que ya se exige", () => {
  const r = resumir(["subida", "subida", "atrasada", "por_subir", "futura", "no_aplica"]);
  assert.deepEqual([r.total, r.subidas, r.atrasadas, r.porSubir, r.futuras, r.cumplimiento], [5, 2, 1, 1, 1, 50]);
  assert.equal(resumir(["futura", "futura"]).cumplimiento, null);
  assert.equal(resumir([]).cumplimiento, null);
  assert.equal(resumir(["subida"]).cumplimiento, 100);
  assert.ok(esReclamable("atrasada") && esReclamable("por_subir") && !esReclamable("futura") && !esReclamable("subida"));
});

test("la semana va de lunes a domingo", () => {
  assert.deepEqual(semanaDe("2026-12-14"), { lunes: "2026-12-14", siguienteLunes: "2026-12-21", domingo: "2026-12-20" });
  assert.equal(semanaDe("2026-12-20").lunes, "2026-12-14");
  assert.equal(semanaDe("2026-12-17").lunes, "2026-12-14");
  assert.equal(semanaDe("2026-12-28").lunes, "2026-12-28");
  assert.equal(sumarDias("2026-12-31", 1), "2027-01-01");
});

const clases = [
  { fecha: "2026-12-14", hora: "4:00 p. m.", alumno: "Ana Pérez", numero: 3, de: 4 },
  { fecha: "2026-12-16", hora: "5:30 p. m.", alumno: "Beto Ruiz", numero: 1, de: 8 },
];

test("la línea de cada clase trae día, hora, alumno y número de clase", () => {
  assert.equal(lineaDePendiente(clases[0]!), "• Lunes 14 de diciembre · 4:00 p. m. · Ana Pérez · clase 3 de 4");
});

test("hay ocho mensajes distintos y todos traen lo necesario", () => {
  assert.equal(MENSAJES_PLANEACION.length, 8);
  const textos = MENSAJES_PLANEACION.map((m) => armarMensajePlaneacion(m.id, "Mariana López", clases));
  assert.equal(new Set(textos).size, 8);
  for (const t of textos) {
    assert.match(t, /Mariana/);
    assert.match(t, /Lunes 14 de diciembre · 4:00 p\. m\. · Ana Pérez · clase 3 de 4/);
    assert.match(t, /Miércoles 16 de diciembre · 5:30 p\. m\. · Beto Ruiz · clase 1 de 8/);
    assert.match(t, /padres y tutores/);
    assert.match(t, /avance/);
    assert.match(t, /progreso/);
    assert.match(t, /Agradezco mucho/);
  }
});

test("el plural y el singular concuerdan en todos los mensajes", () => {
  for (const m of MENSAJES_PLANEACION) {
    const varias = armarMensajePlaneacion(m.id, "Mariana", clases);
    const una = armarMensajePlaneacion(m.id, "Mariana", [clases[0]!]);
    assert.doesNotMatch(varias, /subirla\b|\bla subas|la siguiente clase/, `mensaje ${m.id} en plural`);
    assert.doesNotMatch(una, /subirlas|las subas|las siguientes clases/, `mensaje ${m.id} en singular`);
  }
});

test("con una sola clase el texto va en singular", () => {
  for (const m of MENSAJES_PLANEACION) {
    const t = armarMensajePlaneacion(m.id, "Mariana", [clases[0]!]);
    assert.doesNotMatch(t, /las siguientes clases|clases que ya se impartieron|las subas/);
  }
  assert.match(armarMensajePlaneacion(1, "Mariana", [clases[0]!]), /la siguiente clase/);
});

test("la variante sugerida cambia con el maestro y la fecha y siempre es válida", () => {
  const vistas = new Set<number>();
  for (let d = 0; d < 8; d++) vistas.add(varianteSugerida(3, sumarDias("2026-12-14", d)));
  assert.equal(vistas.size, 8);
  for (const v of vistas) assert.ok(v >= 1 && v <= 8);
  assert.notEqual(varianteSugerida(1, "2026-12-14"), varianteSugerida(2, "2026-12-14"));
});
