import Link from "next/link";
import { notFound } from "next/navigation";

import { Encabezado } from "@/components/encabezado";
import { SemanaNav } from "@/components/semana-nav";
import { exigirPermiso } from "@/lib/auth/permisos";
import { valorEntero } from "@/lib/datos/ajustes";
import { avancesDeDocente, clasesParaSeguimiento, docentePorId } from "@/lib/datos/seguimiento";
import { fechaConDia } from "@/lib/dominio/comprobante";
import { varianteSugerida } from "@/lib/dominio/mensajes-planeacion";
import { horaParaRecordatorio } from "@/lib/dominio/recordatorios";
import { esReclamable, estadoDePlaneacion, resumir, semanaDe, type EstadoPlaneacion } from "@/lib/dominio/seguimiento";
import { fechaCivil, hoyEnMexico, horaCivil, instanteEnMexico } from "@/lib/zona";
import { PedirPlaneaciones, type PendienteVista } from "./pedir";

export const dynamic = "force-dynamic";

const ETIQUETA: Record<EstadoPlaneacion, { texto: string; clase: string }> = {
  subida: { texto: "Planeación subida", clase: "bg-green-100 text-green-900" },
  atrasada: { texto: "Atrasada", clase: "bg-red-100 text-red-900" },
  por_subir: { texto: "Por subir", clase: "bg-amber-100 text-amber-900" },
  futura: { texto: "Aún no se exige", clase: "bg-vs-crema text-vs-tinta-3" },
  no_aplica: { texto: "—", clase: "bg-vs-crema text-vs-tinta-3" },
};

const VALORACION: Record<string, { texto: string; clase: string }> = {
  requiere_apoyo: { texto: "Requiere apoyo", clase: "bg-red-100 text-red-900" },
  en_desarrollo: { texto: "En desarrollo", clase: "bg-amber-100 text-amber-900" },
  consolidado: { texto: "Consolidado", clase: "bg-green-100 text-green-900" },
  destacado: { texto: "Destacado", clase: "bg-sky-100 text-sky-900" },
};

const hora = (d: Date) => horaParaRecordatorio(horaCivil(d));

/**
 * Detalle de un maestro: sus clases de la semana con el estado de cada planeación (y la planeación
 * misma, para leerla), el botón para pedirle por WhatsApp lo que falta, y cómo van sus alumnos.
 */
export default async function SeguimientoDeDocente({
  params, searchParams,
}: { params: Promise<{ docenteId: string }>; searchParams: Promise<{ semana?: string }> }) {
  const sesion = await exigirPermiso("seguimiento.docente");
  const { docenteId } = await params;
  const { semana } = await searchParams;
  const id = Number(docenteId);
  if (!Number.isInteger(id)) notFound();
  const docente = docentePorId(id);
  if (!docente) notFound();

  const ahora = new Date();
  const hoy = hoyEnMexico(ahora);
  const base = semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : hoy;
  const { lunes, siguienteLunes, domingo } = semanaDe(base);
  const anticipo = valorEntero("planeacion_anticipo_horas", 24);

  const clases = clasesParaSeguimiento(instanteEnMexico(lunes, "00:00"), instanteEnMexico(siguienteLunes, "00:00"))
    .filter((f) => f.docenteId === id)
    .map((f) => ({
      f, estado: estadoDePlaneacion({ estado: f.estado, iniciaEn: f.iniciaEn, tienePlaneacion: f.planeacion !== null }, ahora, anticipo),
    }));
  const resumen = resumir(clases.map((c) => c.estado));

  const pendientes: PendienteVista[] = clases.filter((c) => esReclamable(c.estado)).map(({ f, estado }) => ({
    claseId: f.claseId, fecha: fechaCivil(f.iniciaEn), hora: hora(f.iniciaEn), alumno: f.alumno,
    numero: f.numero, de: f.de, atrasada: estado === "atrasada",
  }));

  const porDia = new Map<string, typeof clases>();
  for (const c of clases) {
    const dia = fechaCivil(c.f.iniciaEn);
    porDia.set(dia, [...(porDia.get(dia) ?? []), c]);
  }
  const avances = avancesDeDocente(id, hoy);

  return (
    <>
      <Encabezado sesion={sesion} activo="seguimiento" />
      <main className="mx-auto max-w-4xl px-5 py-8">
        <Link href="/seguimiento" className="text-xs text-vs-tinta-3 no-underline hover:underline">← Seguimiento docente</Link>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">{docente.nombre}</h1>
        <p className="mt-1 text-sm text-vs-tinta-2">
          {resumen.subidas} de {resumen.subidas + resumen.atrasadas + resumen.porSubir} planeaciones exigibles subidas
          {resumen.cumplimiento !== null && <> · {resumen.cumplimiento} % de cumplimiento</>}
          {resumen.atrasadas > 0 && <> · <strong className="text-red-800">{resumen.atrasadas} atrasada{resumen.atrasadas === 1 ? "" : "s"}</strong></>}
        </p>
        <SemanaNav base={`/seguimiento/${id}`} lunes={lunes} domingo={domingo} hoyLunes={semanaDe(hoy).lunes} />

        {pendientes.length > 0 && (
          <div className="mt-6">
            <PedirPlaneaciones
              docente={docente.nombre} telefono={docente.telefono} pendientes={pendientes}
              varianteInicial={varianteSugerida(id, hoy)}
            />
          </div>
        )}

        <section className="mt-8" aria-label="Clases de la semana">
          <h2 className="font-display text-lg font-semibold">Clases de la semana</h2>
          {clases.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-vs-linea bg-white p-6 text-center text-sm text-vs-tinta-3">
              Sin clases esta semana.
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-5">
              {[...porDia.entries()].map(([dia, lista]) => (
                <div key={dia}>
                  <h3 className={`mb-2 text-sm font-medium ${dia === hoy ? "text-vs-naranja-700" : "text-vs-tinta-3"}`}>
                    {fechaConDia(dia)}{dia === hoy && " · hoy"}
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {lista.map(({ f, estado }) => (
                      <li key={f.claseId} className="rounded-xl border border-vs-linea bg-white px-4 py-3">
                        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          <span className="font-mono text-sm tabular-nums">{hora(f.iniciaEn)}</span>
                          <Link href={`/clases/${f.claseId}`} className="font-medium no-underline hover:underline">{f.alumno}</Link>
                          <span className="text-xs text-vs-tinta-3">{f.instrumento} · clase {f.numero} de {f.de}</span>
                          <span className={`ml-auto rounded px-2 py-0.5 text-[11px] font-semibold ${ETIQUETA[estado].clase}`}>
                            {ETIQUETA[estado].texto}
                          </span>
                        </div>
                        {f.planeacion && (
                          <details className="mt-2 text-sm">
                            <summary className="cursor-pointer select-none text-xs font-semibold text-vs-naranja-700">Ver la planeación</summary>
                            <dl className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-[auto_1fr]">
                              {([["Objetivos", f.planeacion.objetivos], ["Temas", f.planeacion.temas], ["Evaluación", f.planeacion.evaluacion]] as const).map(([k, v]) => (
                                <div key={k} className="contents">
                                  <dt className="text-xs uppercase tracking-wider text-vs-tinta-3">{k}</dt>
                                  <dd className="whitespace-pre-wrap text-vs-tinta-2">{v?.trim() || "—"}</dd>
                                </div>
                              ))}
                            </dl>
                            {f.planeacion.documentoId !== null && (
                              <a href={`/api/documentos/${f.planeacion.documentoId}`} className="mt-2 inline-block text-xs font-semibold text-vs-naranja-700 hover:underline">
                                Descargar el archivo adjunto
                              </a>
                            )}
                            <p className="mt-1 text-[11px] text-vs-tinta-3">
                              Subida el {fechaConDia(fechaCivil(f.planeacion.creadoEn))} a las {hora(f.planeacion.creadoEn)}
                            </p>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-9" aria-label="Avance de los alumnos">
          <h2 className="font-display text-lg font-semibold">Cómo van sus alumnos</h2>
          {avances.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-vs-linea bg-white p-6 text-center text-sm text-vs-tinta-3">
              Este maestro no tiene alumnos activos.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-vs-linea overflow-hidden rounded-xl border border-vs-linea bg-white text-sm">
              {avances.map((a) => (
                <li key={a.inscripcionId} className="px-4 py-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <Link href={`/alumnos/${a.alumnoId}`} className="font-medium no-underline hover:underline">{a.alumno}</Link>
                    <span className="text-xs text-vs-tinta-3">{a.programa} · {a.instrumento}</span>
                    {a.valoracion && VALORACION[a.valoracion] && (
                      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${VALORACION[a.valoracion]!.clase}`}>{VALORACION[a.valoracion]!.texto}</span>
                    )}
                    <span className="ml-auto text-xs tabular-nums text-vs-tinta-3">
                      {a.ultimoEn ? `último avance ${a.ultimoEn.split("-").reverse().join("/")}` : "Sin avances registrados"}
                      {a.registros30Dias > 0 && ` · ${a.registros30Dias} en 30 días`}
                    </span>
                  </div>
                  {a.notas && <p className="mt-1 whitespace-pre-wrap text-vs-tinta-2">{a.notas}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
