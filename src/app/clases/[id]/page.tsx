import Link from "next/link";
import { notFound } from "next/navigation";

import { Encabezado } from "@/components/encabezado";
import { alcanceDe, exigirPermiso, tienePermiso } from "@/lib/auth/permisos";
import { alumnoPorId, tutoresDe } from "@/lib/datos/alumnos";
import { aulasActivas, clasePorId } from "@/lib/datos/clases";
import { planeacionDeClase, tareasDeClase } from "@/lib/datos/expediente";
import { etiquetaDeEstado } from "@/lib/dominio/asistencia";
import {
  destinosDeClase, enlaceWhatsApp, fechaParaRecordatorio, horaParaRecordatorio,
  textoRecordatorioClase, type ParaQuien,
} from "@/lib/dominio/recordatorios";
import { esMenorDeEdad, fechaLarga } from "@/lib/formato";
import { fechaCivil, hoyEnMexico, horaCivil } from "@/lib/zona";
import { Asistencia, EliminarClase, Posponer } from "./acciones-cliente";
import { Corregir } from "./corregir";
import { Avance, Planeacion, Tareas } from "./academico";

export const dynamic = "force-dynamic";

export default async function Clase({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ para?: string }>;
}) {
  const sesion = await exigirPermiso("clases.leer");
  const { id } = await params;
  const { para } = await searchParams;

  const claseId = Number(id);
  if (!Number.isInteger(claseId)) notFound();

  const clase = clasePorId(claseId, alcanceDe(sesion));
  if (!clase) notFound();

  const puedeRegistrar = tienePermiso(sesion, "asistencia.registrar");
  const puedeReprogramar = tienePermiso(sesion, "clases.reprogramar");
  const puedeCorregir = tienePermiso(sesion, "clases.corregir");
  const puedeEliminar = tienePermiso(sesion, "clases.eliminar");
  const puedeAutorizar = tienePermiso(sesion, "clases.autorizar_excepcion");
  const puedePlanear = tienePermiso(sesion, "planeaciones.subir");
  const planeacion = planeacionDeClase(clase.id);
  const tareas = tareasDeClase(clase.id);
  const ahora = new Date();

  const terminal = clase.estado === "reprogramada" || clase.estado === "cancelada";

  // Recordatorio al alumno, a su tutor o a los dos: solo tiene sentido mientras la clase no ha ocurrido.
  // El sistema sugiere uno (adulto: él; menor: su tutor) y quien manda puede cambiarlo.
  type Envio = { etiqueta: string; enlace: string };
  let envios: Envio[] = [];
  let opciones: { valor: ParaQuien; texto: string }[] = [];
  let elegido: ParaQuien = "tutor";
  if (clase.estado === "programada") {
    const alumnoDatos = alumnoPorId(clase.alumnoId, alcanceDe(sesion));
    // Adulto solo si la fecha de nacimiento consta y es de 18 o más. Sin fecha se
    // trata como menor: el mensaje va al tutor, que es lo prudente.
    const esAdulto = !!alumnoDatos?.fechaNacimiento && !esMenorDeEdad(alumnoDatos.fechaNacimiento);
    const destinos = alumnoDatos
      ? destinosDeClase(tutoresDe(clase.alumnoId), alumnoDatos, esAdulto)
      : null;
    if (destinos) {
      opciones = [
        ...(destinos.alumno ? [{ valor: "alumno" as const, texto: "Al alumno" }] : []),
        ...(destinos.tutor ? [{ valor: "tutor" as const, texto: "Al tutor" }] : []),
        ...(destinos.alumno && destinos.tutor ? [{ valor: "ambos" as const, texto: "A ambos" }] : []),
      ];
      elegido = opciones.some((o) => o.valor === para) ? (para as ParaQuien) : destinos.sugerido;
      const armar = (d: NonNullable<typeof destinos.alumno>) =>
        enlaceWhatsApp(d.numero, textoRecordatorioClase({
          id: clase.id,
          alumno: clase.alumno.split(" ")[0] ?? clase.alumno,
          instrumento: clase.instrumento.toLowerCase(),
          fecha: fechaParaRecordatorio(clase.iniciaEn),
          horaInicio: horaParaRecordatorio(horaCivil(clase.iniciaEn)),
          horaFin: horaParaRecordatorio(horaCivil(clase.terminaEn)),
          saludo: d.saludo,
          paraTutor: d.paraTutor,
        }));
      if ((elegido === "alumno" || elegido === "ambos") && destinos.alumno) {
        envios.push({ etiqueta: elegido === "ambos" ? "Enviar al alumno" : "Enviar por WhatsApp", enlace: armar(destinos.alumno) });
      }
      if ((elegido === "tutor" || elegido === "ambos") && destinos.tutor) {
        envios.push({ etiqueta: elegido === "ambos" ? "Enviar al tutor" : "Enviar por WhatsApp", enlace: armar(destinos.tutor) });
      }
    }
  }

  return (
    <>
      <Encabezado sesion={sesion} activo="agenda" />
      <main className="mx-auto max-w-3xl px-5 py-8">
        <Link href="/agenda" className="text-xs text-vs-tinta-3 no-underline hover:underline">
          ← Agenda
        </Link>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">{clase.alumno}</h1>
            <p className="mt-1 text-sm text-vs-tinta-2">
              {clase.programa} · {clase.instrumento} · {clase.docente}
            </p>
          </div>
          <span className="rounded-lg bg-vs-crema px-3 py-1.5 text-sm font-semibold">
            {etiquetaDeEstado(clase.estado as never)}
          </span>
        </div>

        <dl className="mt-6 grid gap-px overflow-hidden rounded-lg border border-vs-linea bg-vs-linea sm:grid-cols-4">
          {[
            ["Fecha", fechaLarga(clase.iniciaEn)],
            ["Horario", `${horaCivil(clase.iniciaEn)} a ${horaCivil(clase.terminaEn)}`],
            ["Dónde", clase.modalidad === "en_linea" ? "En línea" : (clase.aula ?? "Sin cubículo")],
            ["Duración", `${clase.minutos} min`],
          ].map(([k, v]) => (
            <div key={k} className="bg-white px-4 py-3">
              <dt className="text-[11px] uppercase tracking-wider text-vs-tinta-3">{k}</dt>
              <dd className="mt-0.5 text-sm font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        {clase.estado === "programada" && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-vs-linea bg-white px-4 py-3 text-sm">
            <span className="text-vs-tinta-3">Recordatorio de clase</span>
            {opciones.length > 1 && (
              <span className="inline-flex overflow-hidden rounded-lg border border-vs-linea text-[12px]" role="group" aria-label="Para quién es el recordatorio">
                {opciones.map((o) => (
                  <Link
                    key={o.valor}
                    href={`/clases/${clase.id}?para=${o.valor}`}
                    aria-current={elegido === o.valor ? "true" : undefined}
                    className={`px-2.5 py-1 no-underline transition ${
                      elegido === o.valor ? "bg-vs-amarillo font-semibold text-vs-tinta" : "text-vs-tinta-2 hover:bg-vs-crema"
                    }`}
                  >
                    {o.texto}
                  </Link>
                ))}
              </span>
            )}
            {envios.length > 0 ? (
              envios.map((e) => (
                <a
                  key={e.etiqueta}
                  href={e.enlace}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-2.5 py-1 text-[12px] font-semibold text-green-800 no-underline transition hover:bg-green-100"
                >
                  {e.etiqueta}
                </a>
              ))
            ) : (
              <span className="text-vs-tinta-3">Sin teléfono registrado para enviar</span>
            )}
          </div>
        )}

        {clase.estado === "asistio" && clase.llegadaEn && (
          <p className={`mt-4 rounded-lg border px-4 py-2.5 text-sm ${
            clase.retardoMinutos > 0 ? "border-amber-300 bg-amber-50 text-amber-900" : "border-green-200 bg-green-50 text-green-900"
          }`}>
            <strong>Llegada del alumno:</strong> {horaParaRecordatorio(horaCivil(clase.llegadaEn))} ·{" "}
            {clase.retardoMinutos > 0 ? `retardo de ${clase.retardoMinutos} min` : "a tiempo"}
          </p>
        )}

        {clase.origen === "recuperacion" && (
          <p className="mt-4 rounded-lg border border-vs-linea bg-vs-crema px-4 py-2.5 text-sm">
            Clase de <strong>recuperación</strong>. No se puede volver a posponer: ya es la
            segunda oportunidad de la original.
          </p>
        )}

        {clase.observaciones && (
          <p className="mt-4 rounded-lg border border-vs-linea bg-white px-4 py-3 text-sm">
            <span className="text-xs uppercase tracking-wider text-vs-tinta-3">Observaciones</span>
            <br />
            {clase.observaciones}
          </p>
        )}

        {terminal ? (
          <p className="mt-7 rounded-lg border border-vs-linea bg-white px-4 py-4 text-sm text-vs-tinta-3">
            Esta clase está {etiquetaDeEstado(clase.estado as never)} y ya no admite cambios.
            {clase.estado === "reprogramada" && " Su recuperación quedó agendada aparte."}
          </p>
        ) : (
          <div className="mt-7 grid gap-5">
            {puedeRegistrar && (
              <section className="rounded-xl border border-vs-linea bg-white p-5">
                <h2 className="font-display text-lg font-semibold">Asistencia</h2>
                <div className="mt-4">
                  <Asistencia claseId={clase.id} estadoActual={clase.estado} minutos={clase.minutos} />
                </div>
                {puedeEliminar && clase.estado === "programada" && (
                  <div className="mt-5 border-t border-vs-linea pt-4">
                    <p className="mb-2 text-xs text-vs-tinta-3">¿Se agendó por error? Solo dirección puede eliminarla.</p>
                    <EliminarClase claseId={clase.id}
                      descripcion={`${fechaLarga(clase.iniciaEn)}, ${horaCivil(clase.iniciaEn)}–${horaCivil(clase.terminaEn)}`} />
                  </div>
                )}
              </section>
            )}

            {puedeReprogramar && clase.estado === "programada" && clase.origen !== "recuperacion" && (
              <section className="rounded-xl border border-vs-linea bg-white p-5">
                <h2 className="font-display text-lg font-semibold">Posponer</h2>
                <p className="mt-1 text-sm text-vs-tinta-2">
                  Cláusula 4ª: hacen falta 24 horas de aviso y la recuperación va dentro del
                  mismo período. La clase original no se consume.
                </p>
                <div className="mt-4">
                  <Posponer
                    claseId={clase.id}
                    hoy={hoyEnMexico(ahora)}
                    ahora={horaCivil(ahora)}
                    cierreDePeriodo={clase.cicloTerminaEl}
                    posposicionesUsadas={clase.posposicionesUsadas}
                    puedeAutorizar={puedeAutorizar}
                  />
                </div>
              </section>
            )}

            {/* Corregir va después de Posponer y con menos peso visual: lo normal
                es posponer, y esto es para el error de captura. */}
            {puedeCorregir && clase.estado === "programada" && (
              <section className="rounded-xl border border-vs-linea bg-vs-crema p-5">
                <h2 className="font-display text-lg font-semibold">Corregir el horario</h2>
                <p className="mt-1 text-sm text-vs-tinta-2">
                  Para un error de captura: hora equivocada, cubículo mal elegido o modalidad
                  incorrecta. <strong>No consume posposiciones</strong> ni genera clase de
                  recuperación — si el alumno pidió mover su clase, eso es Posponer. El cambio
                  queda registrado en la bitácora.
                </p>
                <div className="mt-4">
                  <Corregir
                    claseId={clase.id}
                    fecha={fechaCivil(clase.iniciaEn)}
                    hora={horaCivil(clase.iniciaEn)}
                    minutos={clase.minutos}
                    aulaId={clase.aulaId}
                    modalidad={clase.modalidad}
                    aulas={aulasActivas()}
                  />
                </div>
              </section>
            )}
          </div>
        )}

        {puedePlanear && (
          <div className="mt-5 grid gap-5">
            <section className="rounded-xl border border-vs-linea bg-white p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg font-semibold">Planeación</h2>
                {!planeacion && clase.estado === "asistio" && (
                  <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    pendiente
                  </span>
                )}
              </div>
              <div className="mt-4">
                <Planeacion claseId={clase.id} actual={planeacion ?? null} />
              </div>
            </section>

            <section className="rounded-xl border border-vs-linea bg-white p-5">
              <h2 className="font-display text-lg font-semibold">
                Tareas <span className="text-vs-tinta-3">({tareas.length})</span>
              </h2>
              <div className="mt-4">
                <Tareas claseId={clase.id} tareas={tareas} />
              </div>
            </section>

            <section className="rounded-xl border border-vs-linea bg-white p-5">
              <h2 className="font-display text-lg font-semibold">Avance del alumno</h2>
              <p className="mt-1 text-sm text-vs-tinta-2">
                Queda fechado con el día de la clase, no con el de captura, para que la línea
                de tiempo del alumno no se desordene.
              </p>
              <div className="mt-4">
                <Avance claseId={clase.id} />
              </div>
            </section>
          </div>
        )}

        <p className="mt-7 text-xs text-vs-tinta-3">
          <Link href={`/inscripciones/${clase.inscripcionId}`} className="no-underline hover:underline">
            Ver el libro mayor de esta inscripción →
          </Link>
        </p>
      </main>
    </>
  );
}
