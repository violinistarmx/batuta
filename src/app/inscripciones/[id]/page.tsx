import Link from "next/link";
import { notFound } from "next/navigation";

import { Encabezado } from "@/components/encabezado";
import { alcanceDe, exigirPermiso, tienePermiso } from "@/lib/auth/permisos";
import { alumnoPorId, tutoresDe } from "@/lib/datos/alumnos";
import { aulasActivas, clasesDeInscripcion } from "@/lib/datos/clases";
import {
  ciclosDe, familiaDe, inscripcionPorId, movimientosDe, opcionesParaCambiarPlan, planesParaMoverse,
} from "@/lib/datos/inscripciones";
import { cobroDelPeriodo } from "@/lib/datos/periodos";
import { progresoDeInscripcion, tareasDeInscripcion } from "@/lib/datos/expediente";
import { fechaCorta } from "@/lib/dominio/comprobante";
import { diasRestantes } from "@/lib/dominio/ciclos";
import { ZONA, esMenorDeEdad, fechaLarga, pesos } from "@/lib/formato";
import { horaCivil } from "@/lib/zona";
import { Agendar } from "./agendar";
import { BotonRenovar } from "./renovar";
import { CambiarPlan } from "./cambiar-plan";
import { MoverAPlan } from "./mover-a-plan";
import { AsignarResponsable } from "./responsable";
import { AgregarReposicion } from "./reposicion";
import { EnviarAsistencias } from "./enviar-asistencias";
import { destinatarioDeAsistencias, fechaBreve } from "@/lib/datos/comprobante-asistencias";
import { mensajeAsistencias } from "@/lib/dominio/mensajes-asistencias";
import { enlaceWhatsApp, numeroWhatsApp } from "@/lib/dominio/recordatorios";

export const dynamic = "force-dynamic";

const ESTADO_TEXTO: Record<string, string> = {
  programada: "Programada", asistio: "Asistió", falta: "Falta",
  falta_justificada: "Falta justificada", cancelada: "Cancelada",
  reprogramada: "Reprogramada",
};

const VALORACION: Record<string, string> = {
  requiere_apoyo: "Requiere apoyo", en_desarrollo: "En desarrollo",
  consolidado: "Consolidado", destacado: "Destacado",
};

const MOTIVOS: Record<string, string> = {
  emision_ciclo: "Emisión del período",
  clase_tomada: "Clase tomada",
  falta_sin_aviso: "Falta sin aviso",
  expiracion_ciclo: "Expiración al cerrar",
  cancelada_por_academia: "Cancelada por la academia",
  credito_cortesia: "Cortesía",
  ajuste_manual: "Ajuste manual",
};

export default async function Inscripcion({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ eliminada?: string }> }) {
  const sesion = await exigirPermiso("inscripciones.leer");
  const { id } = await params;
  const { eliminada } = await searchParams;

  const inscripcionId = Number(id);
  if (!Number.isInteger(inscripcionId)) notFound();

  const insc = inscripcionPorId(inscripcionId, alcanceDe(sesion));
  if (!insc) notFound();

  const periodos = ciclosDe(insc.id);
  const vigente = periodos.find((c) => c.estado === "abierto");
  const puedeRenovar = tienePermiso(sesion, "inscripciones.crear");
  const puedeAgendar = tienePermiso(sesion, "clases.crear");
  const puedeDarDeBaja = tienePermiso(sesion, "inscripciones.baja");
  const clases = clasesDeInscripcion(insc.id);
  const puedeVerRecibos = tienePermiso(sesion, "recibos.emitir");
  const verPagos = puedeVerRecibos || tienePermiso(sesion, "pagos.registrar");
  const aulas = aulasActivas();
  // A quién se le manda el comprobante de asistencias por WhatsApp (tutor si es menor).
  const destinoAsistencias = destinatarioDeAsistencias(insc.alumnoId, alcanceDe(sesion));
  const numeroDestino = numeroWhatsApp(destinoAsistencias.telefono);
  const tareas = tareasDeInscripcion(insc.id);
  const avances = progresoDeInscripcion(insc.id);
  const familia = familiaDe(insc.id);
  const esTitular = familia?.titularInscripcionId === insc.id;
  // Plan abierto con un menor como titular (antes de que el titular fuera el adulto que paga):
  // se ofrece pasarlo a su tutor. Los planes de un adulto o con cuenta ya están bien.
  const titularAlumno = esTitular && familia && !familia.responsable.esCuenta
    ? alumnoPorId(insc.alumnoId, alcanceDe(sesion))
    : undefined;
  const titularEsMenor = !!titularAlumno
    && (!titularAlumno.fechaNacimiento || esMenorDeEdad(titularAlumno.fechaNacimiento));
  // Cambiar el plan (Duet de 2 → Duet de 3) se hace desde la inscripción titular, con período abierto.
  const opcionesPlan = esTitular && puedeRenovar && vigente ? opcionesParaCambiarPlan(insc.id) : [];
  // Si es titular de un plan sin otros integrantes (p. ej. se inscribió «abriendo un plan nuevo»),
  // se puede pasar al plan de otra familia que ya tenga lugar.
  const planesDestino = esTitular && puedeRenovar && vigente && familia && familia.cubiertos.length === 0
    ? planesParaMoverse(insc.id)
    : [];
  const tutoresDelTitular = titularEsMenor && puedeRenovar
    ? tutoresDe(insc.alumnoId).map((t) => ({
        id: t.id, nombre: t.nombre, parentesco: t.parentesco, esResponsablePago: t.esResponsablePago,
      }))
    : [];

  const hoy = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());

  return (
    <>
      <Encabezado sesion={sesion} activo="alumnos" />
      <main className="mx-auto max-w-4xl px-5 py-8">
        <Link
          href={`/alumnos/${insc.alumnoId}`}
          className="text-xs text-vs-tinta-3 no-underline hover:underline"
        >
          ← {insc.alumno}
        </Link>

        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">
          {insc.programa}
        </h1>
        <p className="mt-1 text-sm text-vs-tinta-2">
          {insc.instrumento} · {insc.docente} · desde el {insc.fechaInicio}
          {insc.estado !== "activa" && (
            <span id="estado-inscripcion"
                  className="ml-2 rounded bg-vs-crema px-2 py-0.5 text-[11px] font-semibold text-vs-tinta-3">
              {insc.estado === "suspendida" ? "Receso académico" : insc.estado}
            </span>
          )}
        </p>

        {insc.estado === "suspendida" && (
          <section id="aviso-receso" className="mt-4 rounded-xl border border-vs-naranja bg-vs-crema px-4 py-3 text-sm">
            <p>
              <strong>Receso académico</strong>
              {insc.recesoDesde && <> desde el {insc.recesoDesde.split("-").reverse().join("/")}</>}
              {insc.recesoHasta && <> · regreso estimado el {insc.recesoHasta.split("-").reverse().join("/")}</>}
              {insc.recesoMotivo && <> · {insc.recesoMotivo}</>}.
            </p>
            <p className="mt-1 text-xs text-vs-tinta-2">
              Su proceso está detenido: no se le pide renovar, no se agendan clases y no se generan cargos.
              Su expediente, pagos y créditos se conservan.
            </p>
            {puedeRenovar && (
              <Link href={`/alumnos/${insc.alumnoId}/receso`}
                    className="mt-2 inline-block rounded-lg border border-vs-linea bg-white px-3 py-1.5 text-xs font-semibold no-underline transition hover:border-vs-naranja-700">
                Reincorporar al programa
              </Link>
            )}
          </section>
        )}

        {insc.estado === "finalizada" && insc.fechaFin && (
          <p id="aviso-dada-de-baja"
             className="mt-4 rounded-lg border border-vs-linea bg-vs-crema px-4 py-3 text-sm">
            Dada de baja con efecto al <strong>{insc.fechaFin}</strong> (cláusula 12ª).
            {insc.notas && <> Motivo: {insc.notas}.</>}{" "}
            El expediente, las clases tomadas y los pagos siguen completos: lo que se
            detuvo es el cobro y la ocupación del cubículo.
          </p>
        )}

        {familia && (
          <section className="mt-7 rounded-xl border border-vs-naranja bg-vs-crema p-5">
            <h2 className="font-display text-lg font-semibold">
              {esTitular ? "Plan familiar: lleva el cargo" : "Incluido en un plan familiar"}
            </h2>

            <p className="mt-1 text-sm text-vs-tinta-2">
              Titular y responsable de pago:{" "}
              <Link href={`/alumnos/${familia.responsable.alumnoId}`}
                    className="font-medium no-underline hover:underline">
                {familia.responsable.nombre}
              </Link>
              . La mensualidad de <strong>{pesos(familia.precioCentavos)}</strong> es del grupo y se
              cobra una sola vez; cada alumno tiene su propia inscripción, maestro, horario y saldo
              de clases.
              {!esTitular && (
                <>
                  {" "}El cargo lo lleva la inscripción de{" "}
                  <Link href={`/inscripciones/${familia.titularInscripcionId}`}
                        className="font-medium no-underline hover:underline">
                    {familia.titular}
                  </Link>
                  ; aquí el período abre en $0.
                </>
              )}
            </p>

            <ul className="mt-3 flex flex-wrap gap-2 text-sm">
              <li className="rounded-lg border border-vs-naranja bg-white px-3 py-1.5">
                <Link href={`/alumnos/${familia.responsable.alumnoId}`} className="no-underline">
                  {familia.responsable.nombre}
                </Link>
                <span className="ml-2 text-[11px] uppercase tracking-wider text-vs-tinta-3">titular · paga</span>
              </li>
              {/* Los alumnos del plan: el de la inscripción que lleva el cargo y los que cubre. */}
              {(familia.responsable.esCuenta
                ? [{ inscripcionId: familia.titularInscripcionId, alumno: familia.titular }]
                : []
              ).map((c) => (
                <li key={c.inscripcionId} className="rounded-lg border border-vs-linea bg-white px-3 py-1.5">
                  <Link href={`/inscripciones/${c.inscripcionId}`} className="no-underline">
                    {c.alumno}
                  </Link>
                  <span className="ml-2 text-[11px] uppercase tracking-wider text-vs-tinta-3">alumno</span>
                </li>
              ))}
              {familia.cubiertos.map((c) => (
                <li key={c.inscripcionId} className="rounded-lg border border-vs-linea bg-white px-3 py-1.5">
                  <Link href={`/inscripciones/${c.inscripcionId}`} className="no-underline">
                    {c.alumno}
                  </Link>
                  <span className="ml-2 text-[11px] uppercase tracking-wider text-vs-tinta-3">alumno</span>
                </li>
              ))}
              {Array.from({
                length: familia.alumnosIncluidos - 1 - familia.cubiertos.length,
              }).map((_, i) => (
                <li key={`libre-${i}`}
                    className="rounded-lg border border-dashed border-vs-linea px-3 py-1.5 text-vs-tinta-3">
                  Lugar libre
                </li>
              ))}
            </ul>
            {titularEsMenor && puedeRenovar && (
              <AsignarResponsable inscripcionId={insc.id} tutores={tutoresDelTitular} />
            )}
            {planesDestino.length > 0 && (
              <MoverAPlan inscripcionId={insc.id} alumno={insc.alumno} planes={planesDestino} />
            )}

            {opcionesPlan.length > 0 && (
              <CambiarPlan
                inscripcionId={insc.id}
                precioActualCentavos={familia.precioCentavos}
                opciones={opcionesPlan}
              />
            )}
          </section>
        )}

        {vigente ? (
          <section className="mt-7 rounded-xl border border-vs-linea bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-vs-tinta-3">
                  Período {vigente.numero} · {vigente.iniciaEl} al {vigente.terminaEl}
                </p>
                <p className="mt-2 font-display text-4xl font-semibold tabular-nums">
                  {vigente.saldo}
                  <span className="ml-2 text-lg font-normal text-vs-tinta-3">
                    de {vigente.contratadas} {vigente.contratadas === 1 ? "clase" : "clases"}
                  </span>
                </p>
                <p className="mt-1 text-sm text-vs-tinta-2">
                  {(() => {
                    const d = diasRestantes(
                      { iniciaEl: vigente.iniciaEl, terminaEl: vigente.terminaEl }, hoy,
                    );
                    if (d < 0) return `El período cerró hace ${-d} día${-d === 1 ? "" : "s"}.`;
                    if (d === 0) return "Hoy es el último día del período.";
                    return `Quedan ${d} día${d === 1 ? "" : "s"} de período.`;
                  })()}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-sm">
                <dt className="text-vs-tinta-3">Duración</dt>
                <dd className="tabular-nums">{vigente.minutos} min por clase</dd>
                <dt className="text-vs-tinta-3">Tarifa</dt>
                <dd className="tabular-nums">
                  {familia && familia.titularInscripcionId !== insc.id
                    ? "Cubierta por el plan familiar"
                    : pesos(vigente.precio)}
                </dd>
                <dt className="text-vs-tinta-3">Posposiciones</dt>
                <dd className="tabular-nums">{vigente.posposicionesUsadas} de 2 usadas</dd>
              </dl>
            </div>

            {puedeRenovar && insc.estado === "activa" && (
              <div className="mt-5 border-t border-vs-linea pt-4">
                <BotonRenovar inscripcionId={insc.id} saldo={vigente.saldo} />
                <p className="mt-2 text-xs text-vs-tinta-3">
                  Cláusula 4ª: las clases no tomadas no se acumulan. Al renovar, el saldo
                  restante expira con su registro en el libro mayor.
                </p>
              </div>
            )}
          </section>
        ) : (
          <p className="mt-7 rounded-lg border border-vs-linea bg-white px-4 py-3 text-sm text-vs-tinta-3">
            Esta inscripción no tiene un período abierto.
          </p>
        )}

        {(insc.estado === "activa" || insc.estado === "suspendida") && puedeDarDeBaja && (
          <section className="mt-7 rounded-xl border border-vs-linea bg-white p-5">
            <h2 className="font-display text-lg font-semibold">Terminar el contrato</h2>
            <p className="mt-1 text-sm text-vs-tinta-2">
              Cláusula 12ª: con aviso de 72 horas y sin devolución de lo ya pagado. La
              pantalla enseña qué pasa con el cargo del período y con las clases agendadas
              antes de hacer nada.
            </p>
            <Link href={`/inscripciones/${insc.id}/baja`}
                  className="mt-4 inline-block rounded-lg border border-vs-linea px-4 py-2 text-sm
                             font-medium no-underline transition hover:border-vs-naranja-700">
              Dar de baja
            </Link>
          </section>
        )}

        {vigente && puedeAgendar && insc.estado === "activa" && (
          <section className="mt-7 rounded-xl border border-vs-linea bg-white p-5">
            <h2 className="font-display text-lg font-semibold">Agendar una clase</h2>
            <div className="mt-4">
              <Agendar
                inscripcionId={insc.id}
                cicloId={vigente.id}
                aulas={aulas}
                hoy={hoy}
                minutos={vigente.minutos}
                saldo={vigente.saldo}
              />
            </div>
          </section>
        )}

        {eliminada === "1" && (
          <p role="status" className="mt-5 rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-900">
            La clase programada se eliminó. Quedó registrado en la bitácora.
          </p>
        )}

        <section className="mt-7">
          <h2 className="font-display text-xl font-semibold">
            Clases por período <span className="text-vs-tinta-3">({clases.length})</span>
          </h2>
          <p className="mt-1 text-sm text-vs-tinta-3">
            Cada bloque es una mensualidad del programa: ahí ves qué clases le corresponden, su
            asistencia y el pago con su recibo.
          </p>
          {clases.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-vs-linea bg-white p-6 text-center text-sm text-vs-tinta-3">
              Todavía no hay clases agendadas en esta inscripción.
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-5">
              {periodos.map((p) => {
                const deP = clases.filter((c) => c.cicloId === p.id);
                if (deP.length === 0 && p.estado !== "abierto" && !puedeAgendar) return null;
                const regulares = deP.filter((c) => c.origen !== "extra");
                const reposiciones = deP.length - regulares.length;
                const cuenta = (e: string) => regulares.filter((c) => c.estado === e).length;
                const asistio = cuenta("asistio");
                const faltas = cuenta("falta") + cuenta("falta_justificada");
                const canceladas = cuenta("cancelada");
                const reprogramadas = cuenta("reprogramada");
                const pendientes = cuenta("programada");
                const cobro = verPagos ? cobroDelPeriodo(p.id, insc.id) : null;
                let n = 0;
                return (
                  <article key={p.id} data-testid={`periodo-${p.numero}`}
                    className="overflow-hidden rounded-xl border border-vs-linea bg-white">
                    <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-vs-linea bg-vs-crema/60 px-4 py-3">
                      <h3 className="font-display text-base font-semibold">
                        Período {p.numero}
                        {p.estado === "abierto" && (
                          <span className="ml-2 rounded bg-vs-naranja-700 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-white">
                            vigente
                          </span>
                        )}
                      </h3>
                      <span className="text-sm text-vs-tinta-2">
                        {fechaCorta(p.iniciaEl)} al {fechaCorta(p.terminaEl)}
                      </span>
                      {cobro && (
                        <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <span>
                            Mensualidad <strong className="tabular-nums">{pesos(cobro.montoCentavos)}</strong>
                            {cobro.delTitular && <span className="text-xs text-vs-tinta-3"> (plan del titular)</span>}
                          </span>
                          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            cobro.estado === "pagada" ? "bg-green-100 text-green-800"
                              : cobro.estado === "abono" ? "bg-vs-amarillo-suave"
                              : "bg-red-100 text-red-800"}`}>
                            {cobro.estado === "pagada" ? "Pagada"
                              : cobro.estado === "abono" ? `Abono ${pesos(cobro.aplicadoCentavos)}` : "Sin pago"}
                          </span>
                          {puedeVerRecibos && cobro.recibos.map((r) => (
                            <Link key={r.id} href={`/recibos/${r.id}`}
                              className="font-mono text-xs no-underline hover:underline">
                              {r.folio}
                            </Link>
                          ))}
                        </span>
                      )}
                    </header>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-vs-linea px-4 py-2">
                    <p className="text-xs text-vs-tinta-3">
                      {p.contratadas} clases contratadas · {asistio} asistió
                      {faltas > 0 && ` · ${faltas} ${faltas === 1 ? "falta" : "faltas"}`}
                      {canceladas > 0 && ` · ${canceladas} ${canceladas === 1 ? "cancelada" : "canceladas"}`}
                      {reprogramadas > 0 && ` · ${reprogramadas} ${reprogramadas === 1 ? "reprogramada" : "reprogramadas"}`}
                      {pendientes > 0 && ` · ${pendientes} por impartir`}
                      {reposiciones > 0 && ` · ${reposiciones} de reposición`}
                    </p>
                    {deP.length > 0 && (() => {
                      const mensaje = mensajeAsistencias({
                        destinatario: destinoAsistencias.nombre, alumno: insc.alumno, periodo: p.numero,
                        fechas: `${fechaBreve(p.iniciaEl)} – ${fechaBreve(p.terminaEl)} ${p.terminaEl.slice(0, 4)}`,
                        delPeriodo: asistio,
                        reposiciones: deP.filter((c) => c.origen === "extra" && c.estado === "asistio").length,
                        reprogramadas: cuenta("reprogramada"),
                      });
                      const base = `/inscripciones/${insc.id}/asistencias/${p.id}`;
                      return (
                        <span className="ml-auto flex flex-wrap items-center gap-2">
                          <a href={`${base}?formato=png`} target="_blank" rel="noreferrer"
                            data-testid={`imagen-asistencias-${p.numero}`}
                            className="rounded-lg border border-vs-linea px-2.5 py-1 text-xs font-semibold no-underline hover:border-vs-naranja-700">
                            Ver imagen
                          </a>
                          <a href={base} target="_blank" rel="noreferrer"
                            data-testid={`comprobante-asistencias-${p.numero}`}
                            className="rounded-lg border border-vs-linea px-2.5 py-1 text-xs font-semibold no-underline hover:border-vs-naranja-700">
                            PDF
                          </a>
                          <EnviarAsistencias urlImagen={`${base}?formato=png`} numero={p.numero}
                            nombreArchivo={`Asistencias-${insc.alumnoCodigo}-P${p.numero}.png`} mensaje={mensaje}
                            enlaceChat={numeroDestino ? enlaceWhatsApp(numeroDestino, mensaje) : null} />
                        </span>
                      );
                    })()}
                    </div>
                    {deP.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-vs-tinta-3">Sin clases agendadas en este período.</p>
                    ) : (
                      <ul className="flex flex-col divide-y divide-vs-linea">
                        {deP.map((c) => {
                          const repo = c.origen === "extra";
                          const cuenta = !repo && c.estado !== "cancelada" && c.estado !== "reprogramada";
                          if (cuenta) n += 1;
                          return (
                            <li key={c.id}>
                              <Link
                                href={`/clases/${c.id}`}
                                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 no-underline transition hover:bg-vs-crema/60"
                              >
                                <span className="w-14 text-xs text-vs-tinta-3">
                                  {repo ? (
                                    <span className="rounded bg-vs-amarillo-suave px-1.5 py-0.5 text-[10px] font-semibold text-vs-tinta">
                                      reposición
                                    </span>
                                  ) : cuenta ? `${n} de ${p.contratadas}` : "—"}
                                </span>
                                <span className="text-sm">{fechaLarga(c.iniciaEn)}</span>
                                <span className="font-mono text-sm tabular-nums text-vs-tinta-2">
                                  {horaCivil(c.iniciaEn)}–{horaCivil(c.terminaEn)}
                                </span>
                                <span className="text-xs text-vs-tinta-3">
                                  {c.modalidad === "en_linea" ? "En línea" : (c.aula ?? "Sin cubículo")}
                                </span>
                                {c.origen === "recuperacion" && (
                                  <span className="rounded bg-vs-amarillo-suave px-1.5 py-0.5 text-[10px] font-semibold">
                                    recuperación
                                  </span>
                                )}
                                {c.retardoMinutos > 0 && (
                                  <span className="text-[11px] text-vs-tinta-3">retardo {c.retardoMinutos} min</span>
                                )}
                                <span className="ml-auto text-xs font-semibold">
                                  {ESTADO_TEXTO[c.estado] ?? c.estado}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {puedeAgendar && (
                      <AgregarReposicion inscripcionId={insc.id} cicloId={p.id} numero={p.numero}
                        aulas={aulas} hoy={hoy} minutos={p.minutos} />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-7">
          <h2 className="font-display text-xl font-semibold">Libro mayor de clases</h2>
          <p className="mt-1 max-w-2xl text-sm text-vs-tinta-2">
            El saldo no se guarda en ningún campo: es la suma de estos movimientos. Cada uno
            tiene motivo y fecha, así que siempre se puede explicar de dónde salió el número.
          </p>

          <div className="mt-4 flex flex-col gap-5">
            {periodos.map((c) => {
              const movs = movimientosDe(c.id);
              let corriente = 0;
              return (
                <div key={c.id} className="overflow-hidden rounded-lg border border-vs-linea bg-white">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-vs-linea bg-vs-crema px-4 py-2.5">
                    <p className="text-sm font-medium">
                      Período {c.numero}
                      <span className="ml-2 font-normal text-vs-tinta-3">
                        {c.iniciaEl} al {c.terminaEl}
                      </span>
                    </p>
                    <p className="text-xs">
                      <span className={c.estado === "abierto" ? "text-green-800" : "text-vs-tinta-3"}>
                        {c.estado === "abierto" ? "Abierto" : "Cerrado"}
                      </span>
                      <span className="ml-3 font-semibold tabular-nums">saldo {c.saldo}</span>
                    </p>
                  </div>

                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-[11px] uppercase tracking-wider text-vs-tinta-3">
                        <th className="px-4 py-2 text-left font-semibold">Fecha</th>
                        <th className="px-4 py-2 text-left font-semibold">Motivo</th>
                        <th className="px-4 py-2 text-right font-semibold">Mov.</th>
                        <th className="px-4 py-2 text-right font-semibold">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movs.map((m) => {
                        corriente += m.delta;
                        return (
                          <tr key={m.id} className="border-t border-vs-linea">
                            <td className="px-4 py-2 tabular-nums text-vs-tinta-3">
                              {m.creadoEn.toISOString().slice(0, 10)}
                            </td>
                            <td className="px-4 py-2">
                              {MOTIVOS[m.motivo] ?? m.motivo}
                              {m.nota && (
                                <span className="ml-2 text-xs text-vs-tinta-3">{m.nota}</span>
                              )}
                            </td>
                            <td
                              className={`px-4 py-2 text-right tabular-nums font-medium ${
                                m.delta > 0 ? "text-green-800" : "text-vs-naranja-700"
                              }`}
                            >
                              {m.delta > 0 ? `+${m.delta}` : m.delta}
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums text-vs-tinta-2">
                              {corriente}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </section>

        {(tareas.length > 0 || avances.length > 0) && (
          <div className="mt-7 grid gap-5 lg:grid-cols-2">
            {tareas.length > 0 && (
              <section className="rounded-xl border border-vs-linea bg-white p-5">
                <h2 className="font-display text-lg font-semibold">
                  Tareas <span className="text-vs-tinta-3">({tareas.length})</span>
                </h2>
                <ul className="mt-3 flex flex-col gap-2 text-sm">
                  {tareas.slice(0, 8).map((t) => (
                    <li key={t.id} className="flex gap-2">
                      <span className={t.completadaEn ? "text-green-700" : "text-vs-tinta-3"}>
                        {t.completadaEn ? "✓" : "○"}
                      </span>
                      <span className={t.completadaEn ? "text-vs-tinta-3 line-through" : ""}>
                        {t.descripcion}
                        {t.repertorio && (
                          <span className="block text-xs text-vs-tinta-3">{t.repertorio}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {avances.length > 0 && (
              <section className="rounded-xl border border-vs-linea bg-white p-5">
                <h2 className="font-display text-lg font-semibold">Avance académico</h2>
                <ul className="mt-3 flex flex-col gap-3 text-sm">
                  {avances.slice(0, 6).map((a) => (
                    <li key={a.id}>
                      <p className="flex flex-wrap items-baseline gap-2">
                        <span className="font-mono text-xs tabular-nums text-vs-tinta-3">{a.fecha}</span>
                        {a.valoracion && (
                          <span className="rounded bg-vs-amarillo-suave px-1.5 py-0.5 text-[10px] font-semibold">
                            {VALORACION[a.valoracion] ?? a.valoracion}
                          </span>
                        )}
                        {a.autor && <span className="text-xs text-vs-tinta-3">{a.autor}</span>}
                      </p>
                      <p className="mt-0.5 text-vs-tinta-2">{a.notas}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        <section className="mt-7 rounded-xl border border-dashed border-vs-linea p-8 text-center">
          <p className="text-sm text-vs-tinta-3">
            Las clases programadas y la asistencia llegan en E4. Ahí el libro mayor empezará
            a moverse solo.
          </p>
        </section>
      </main>
    </>
  );
}
