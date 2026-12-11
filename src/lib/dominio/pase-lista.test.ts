import assert from "node:assert/strict";
import test from "node:test";

import { etiquetaDeLlegada, faseDeRegistro, retardoDe, validarPase } from "./pase-lista.ts";

const MIN = 60_000;
const inicio = new Date("2026-12-11T22:00:00Z"); // 4:00 pm en México
const termina = new Date(inicio.getTime() + 60 * MIN);
const en = (min: number) => new Date(inicio.getTime() + min * MIN);
const base = { inicio, termina, tolerancia: 5, anticipo: 15 };

test("las fases del pase de lista", () => {
  const f = (m: number) => faseDeRegistro(en(m), inicio, termina, 5, 15).fase;
  assert.equal(f(-16), "aun_no");
  assert.equal(f(-15), "abierta");
  assert.equal(f(0), "abierta");
  assert.equal(f(5), "abierta");
  assert.equal(f(6), "tolerancia_vencida");
  assert.equal(f(60), "tolerancia_vencida");
  assert.equal(f(61), "terminada");
});

test("el retardo cuenta desde el inicio una vez pasada la tolerancia", () => {
  assert.equal(retardoDe(inicio, en(-3), 5), 0);
  assert.equal(retardoDe(inicio, en(5), 5), 0);
  assert.equal(retardoDe(inicio, en(6), 5), 6);
  assert.equal(retardoDe(inicio, en(20), 5), 20);
  assert.equal(etiquetaDeLlegada(0), "a tiempo");
  assert.equal(etiquetaDeLlegada(12), "retardo de 12 min");
});

test("«Asistió» dentro de la ventana guarda la hora actual como llegada, sin retardo", () => {
  const r = validarPase({ ...base, resultado: "asistio", ahora: en(3) });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.estado, "asistio"); assert.equal(r.llegadaEn?.getTime(), en(3).getTime()); assert.equal(r.retardoMinutos, 0); }
  assert.ok(validarPase({ ...base, resultado: "asistio", ahora: en(-10) }).ok);
});

test("«Asistió» pasada la tolerancia se rechaza y manda a «con retardo»", () => {
  const r = validarPase({ ...base, resultado: "asistio", ahora: en(8) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /con retardo/);
});

test("no se pasa lista con más anticipo del permitido", () => {
  const r = validarPase({ ...base, resultado: "asistio", ahora: en(-20) });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /15 minutos antes/);
});

test("«No asistió» solo después de la tolerancia", () => {
  const pronto = validarPase({ ...base, resultado: "falta", ahora: en(3) });
  assert.equal(pronto.ok, false);
  if (!pronto.ok) assert.match(pronto.error, /5 minutos de tolerancia/);
  const tarde = validarPase({ ...base, resultado: "falta", ahora: en(7) });
  assert.ok(tarde.ok);
  if (tarde.ok) { assert.equal(tarde.estado, "falta"); assert.equal(tarde.llegadaEn, null); }
});

test("«Con retardo» guarda la hora que dice el maestro y calcula el retardo", () => {
  const r = validarPase({ ...base, resultado: "retardo", ahora: en(25), llegada: en(18) });
  assert.ok(r.ok);
  if (r.ok) { assert.equal(r.estado, "asistio"); assert.equal(r.retardoMinutos, 18); assert.equal(r.llegadaEn?.getTime(), en(18).getTime()); }
});

test("«Con retardo» con una llegada dentro de la tolerancia queda como a tiempo", () => {
  const r = validarPase({ ...base, resultado: "retardo", ahora: en(10), llegada: en(4) });
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.retardoMinutos, 0);
});

test("«Con retardo» exige una hora de llegada razonable", () => {
  assert.equal(validarPase({ ...base, resultado: "retardo", ahora: en(25) }).ok, false);
  assert.equal(validarPase({ ...base, resultado: "retardo", ahora: en(10), llegada: en(30) }).ok, false); // futura
  assert.equal(validarPase({ ...base, resultado: "retardo", ahora: en(100), llegada: en(-40) }).ok, false); // muy temprano
  assert.equal(validarPase({ ...base, resultado: "retardo", ahora: en(100), llegada: en(70) }).ok, false); // tras el fin
});

test("una clase que ya terminó todavía se puede registrar (maestro que olvidó pasar lista)", () => {
  assert.ok(validarPase({ ...base, resultado: "falta", ahora: en(90) }).ok);
  assert.ok(validarPase({ ...base, resultado: "retardo", ahora: en(90), llegada: en(10) }).ok);
});
