import Link from "next/link";

import { Encabezado } from "@/components/encabezado";
import { SemanaNav } from "@/components/semana-nav";
import { exigirPermiso } from "@/lib/auth/permisos";
import { valorEntero } from "@/lib/datos/ajustes";
import {
  clasesParaSeguimiento, docentesParaSeguimiento, marcarSeguimientoVisto, novedadesDePlaneacion,
  seguimientoVistoEn,
} from "@/lib/datos/seguimiento";
import { estadoDePlaneacion, resumir, semanaDe } from "@/lib/dominio/seguimiento";
import { fechaLarga } from "@/lib/formato";
import { hoyEnMexico, instanteEnMexico } from "@/lib/zona";

export const dynamic = "force-dynamic";

/**
 * Seguimiento docente: lo que pasa con los maestros de la academia. Solo dirección.
 *
 * Por cada maestro y semana: cuántas planeaciones subió, cuántas faltan y cuántas ya están
 * atrasadas (la clase ya se dio sin planeación). Arriba, lo nuevo que subieron desde la última visita.
 */
export default async function Seguimiento({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const sesion = await exigirPermiso("seguimiento.docente");
  const { semana } = await searchParams;
  const ahora = new Date();
  const hoy = hoyEnMexico(ahora);
  const base = semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : hoy;
  const { lunes, siguienteLunes, domingo } = semanaDe(base);
  const hoyLunes = semanaDe(hoy).lunes;
  const anticipo = valorEntero("planeacion_anticipo_horas", 24);

  const filas = clasesParaSeguimiento(instanteEnMexico(lunes, "00:00"), instanteEnMexico(siguienteLunes, "00:00"));
  const estadoDe = (f: (typeof filas)[number]) =>
    estadoDePlaneacion({ estado: f.estado, iniciaEn: f.iniciaEn, tienePlaneacion: f.planeacion !== null }, ahora, anticipo);

  const docentes = docentesParaSeguimiento();
  const porDocente = docentes.map((d) => {
    const suyas = filas.filter((f) => f.docenteId === d.id);
    return { d, resumen: resumir(suyas.map(estadoDe)), clases: suyas.length };
  });
  const total = resumir(filas.map(estadoDe));

  // «Nuevo» es lo que llegó después de la última visita. Ver la semana actual cuenta como visita.
  const vistoEn = seguimientoVistoEn(sesion.usuarioId);
  const novedades = novedadesDePlaneacion(vistoEn, ahora);
  if (lunes === hoyLunes) marcarSeguimientoVisto(sesion.usuarioId, ahora);

  const detalle = (id: number) => `/seguimiento/${id}${lunes === hoyLunes ? "" : `?semana=${lunes}`}`;

  return (
    <>
      <Encabezado sesion={sesion} activo="seguimiento" />
      <main className="mx-auto max-w-5xl px-5 py-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Seguimiento docente</h1>
        <p className="mt-1 max-w-2xl text-sm text-vs-tinta-2">
          Las planeaciones que suben los maestros y las que faltan, semana por semana. Una planeación se
          espera con {anticipo} horas de anticipación; si la clase ya se dio y no está, queda <strong>atrasada</strong>.
          Solo dirección ve este apartado.
        </p>
        <SemanaNav base="/seguimiento" lunes={lunes} domingo={domingo} hoyLunes={hoyLunes} />

        <section className="mt-5 grid gap-3 sm:grid-cols-4" aria-label="Resumen de la semana">
          {[
            { t: "Subidas", v: total.subidas, c: "text-green-800" },
            { t: "Atrasadas", v: total.atrasadas, c: total.atrasadas > 0 ? "text-red-800" : "" },
            { t: "Por subir (24 h)", v: total.porSubir, c: total.porSubir > 0 ? "text-amber-900" : "" },
            { t: "Cumplimiento", v: total.cumplimiento === null ? "—" : `${total.cumplimiento} %`, c: "" },
          ].map((k) => (
            <div key={k.t} className="rounded-xl border border-vs-linea bg-white px-4 py-3">
              <p className="text-[11px] uppercase tracking-wider text-vs-tinta-3">{k.t}</p>
              <p className={`mt-1 font-display text-2xl font-semibold tabular-nums ${k.c}`}>{k.v}</p>
            </div>
          ))}
        </section>

        <section className="mt-7" aria-label="Novedades">
          <h2 className="font-display text-lg font-semibold">
            {vistoEn ? "Lo nuevo desde tu última visita" : "Lo que han subido en los últimos 14 días"}{" "}
            <span className="text-vs-tinta-3">({novedades.length})</span>
          </h2>
          {novedades.length === 0 ? (
            <p id="sin-novedades" className="mt-3 rounded-xl border border-dashed border-vs-linea bg-white p-5 text-center text-sm text-vs-tinta-3">
              Nada nuevo desde que entraste por última vez.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-vs-linea overflow-hidden rounded-xl border border-vs-linea bg-white text-sm">
              {novedades.map((n) => (
                <li key={n.planeacionId} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5">
                  <span>
                    <strong>{n.docente}</strong> {n.actualizada ? "actualizó" : "subió"} la planeación de{" "}
                    <Link href={`/clases/${n.claseId}`} className="font-medium no-underline hover:underline">{n.alumno}</Link>
                    <span className="text-vs-tinta-3"> · clase del {fechaLarga(n.claseEn)}</span>
                  </span>
                  <span className="text-xs tabular-nums text-vs-tinta-3">{fechaLarga(n.subidaEn)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8" aria-label="Maestros">
          <h2 className="font-display text-lg font-semibold">Por maestro</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-vs-linea bg-white">
            <table id="tabla-docentes" className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-vs-linea text-left text-[11px] uppercase tracking-wider text-vs-tinta-3">
                  <th className="px-4 py-2.5 font-medium">Maestro</th>
                  <th className="px-3 py-2.5 text-right font-medium">Clases</th>
                  <th className="px-3 py-2.5 text-right font-medium">Subidas</th>
                  <th className="px-3 py-2.5 text-right font-medium">Atrasadas</th>
                  <th className="px-3 py-2.5 text-right font-medium">Por subir</th>
                  <th className="px-3 py-2.5 font-medium">Cumplimiento</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {porDocente.map(({ d, resumen: r, clases }) => (
                  <tr key={d.id} className="border-b border-vs-linea last:border-0">
                    <td className="px-4 py-3 font-medium">
                      <Link href={detalle(d.id)} className="no-underline hover:underline">{d.nombre}</Link>
                    </td>
                    {clases === 0 ? (
                      <td colSpan={5} className="px-3 py-3 text-vs-tinta-3">Sin clases esta semana</td>
                    ) : (
                      <>
                        <td className="px-3 py-3 text-right tabular-nums">{r.total}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-green-800">{r.subidas}</td>
                        <td className={`px-3 py-3 text-right tabular-nums ${r.atrasadas > 0 ? "font-semibold text-red-800" : ""}`}>{r.atrasadas}</td>
                        <td className={`px-3 py-3 text-right tabular-nums ${r.porSubir > 0 ? "font-semibold text-amber-900" : ""}`}>{r.porSubir}</td>
                        <td className="px-3 py-3">
                          {r.cumplimiento === null ? <span className="text-vs-tinta-3">Aún no se exige</span> : (
                            <span className="flex items-center gap-2">
                              <span className="h-2 w-24 overflow-hidden rounded-full bg-vs-crema" aria-hidden="true">
                                <span className={`block h-full ${r.cumplimiento === 100 ? "bg-green-600" : r.cumplimiento >= 50 ? "bg-amber-500" : "bg-red-500"}`}
                                      style={{ width: `${r.cumplimiento}%` }} />
                              </span>
                              <span className="tabular-nums text-xs">{r.cumplimiento} %</span>
                            </span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-3 text-right">
                      <Link href={detalle(d.id)} className="text-xs font-semibold text-vs-naranja-700 no-underline hover:underline">
                        {r.atrasadas + r.porSubir > 0 ? "Ver y pedir →" : "Ver →"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );
}
