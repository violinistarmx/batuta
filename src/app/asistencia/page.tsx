import Link from "next/link";

import { Encabezado } from "@/components/encabezado";
import { alcanceDe, docenteIdDe, exigirPermiso } from "@/lib/auth/permisos";
import { valorEntero } from "@/lib/datos/ajustes";
import { agendaEntre, type ClaseEnAgenda } from "@/lib/datos/clases";
import { horaParaRecordatorio } from "@/lib/dominio/recordatorios";
import { fechaLarga } from "@/lib/formato";
import { fechaCivil, finDelDiaEnMexico, hoyEnMexico, horaCivil, inicioDelDiaEnMexico } from "@/lib/zona";
import { TarjetaPase, type ClasePase } from "./cliente";

export const dynamic = "force-dynamic";

const DIA = 86_400_000;
const h = (d: Date) => horaParaRecordatorio(horaCivil(d));

/**
 * Pase de lista del maestro: sus clases de hoy, para registrar lo primero al llegar al aula si el
 * alumno asistió, con retardo o no asistió, y a qué hora llegó. Un maestro ve solo sus clases
 * (el alcance lo pone `agendaEntre`); dirección ve las de todos.
 */
export default async function PaseDeLista({
  searchParams,
}: { searchParams: Promise<{ todas?: string }> }) {
  const sesion = await exigirPermiso("asistencia.registrar");
  const { todas } = await searchParams;
  const alcance = alcanceDe(sesion);
  // Quien dirige y además da clases pasa lista de SUS clases; con «todas» ve las de toda la academia.
  const miDocenteId = docenteIdDe(sesion.usuarioId);
  const soloMias = miDocenteId !== null && todas !== "1";
  const propias = <T extends { docenteId: number }>(l: T[]) => (soloMias ? l.filter((c) => c.docenteId === miDocenteId) : l);
  const tolerancia = valorEntero("asistencia_tolerancia_minutos", 5);
  const anticipo = valorEntero("asistencia_anticipo_minutos", 15);

  const ahora = new Date();
  const hoy = hoyEnMexico(ahora);
  const inicioHoy = inicioDelDiaEnMexico(hoy);
  const finHoy = finDelDiaEnMexico(hoy);

  const deHoy = propias(agendaEntre(inicioHoy, new Date(finHoy.getTime() + 1), alcance));
  // Lo que quedó sin registrar de los últimos 7 días: un maestro que olvidó pasar lista lo hace aquí.
  const atrasadas = propias(agendaEntre(new Date(inicioHoy.getTime() - 7 * DIA), inicioHoy, alcance))
    .filter((c) => c.estado === "programada")
    .sort((a, b) => b.iniciaEn.getTime() - a.iniciaEn.getTime());
  const proximas = propias(agendaEntre(new Date(finHoy.getTime() + 1), new Date(finHoy.getTime() + 8 * DIA), alcance))
    .filter((c) => c.estado === "programada")
    .slice(0, 12);

  const vista = (c: ClaseEnAgenda, conFecha: boolean): ClasePase => ({
    id: c.id, alumno: c.alumno, instrumento: c.instrumento,
    lugar: c.modalidad === "en_linea" ? "En línea" : (c.aula ?? "Sin cubículo"),
    minutos: c.minutos, estado: c.estado,
    inicioISO: c.iniciaEn.toISOString(), terminaISO: c.terminaEn.toISOString(),
    fechaTexto: conFecha ? fechaLarga(c.iniciaEn) : "",
    inicioTexto: h(c.iniciaEn), terminaTexto: h(c.terminaEn),
    abreTexto: h(new Date(c.iniciaEn.getTime() - anticipo * 60_000)),
    cierraTexto: h(new Date(c.iniciaEn.getTime() + tolerancia * 60_000)),
    llegadaTexto: c.llegadaEn ? h(c.llegadaEn) : null,
    retardoMinutos: c.retardoMinutos,
  });

  const porRegistrar = deHoy.filter((c) => c.estado === "programada").length;

  return (
    <>
      <Encabezado sesion={sesion} activo="asistencia" />
      <main className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Pase de lista</h1>
        <p className="mt-1 text-sm text-vs-tinta-2">{fechaLarga(ahora)}</p>
        {miDocenteId !== null && alcance.tipo === "todo" && (
          <p className="mt-2 text-xs text-vs-tinta-3">
            {soloMias ? "Se muestran tus clases como maestro. " : "Se muestran las clases de toda la academia. "}
            <Link href={soloMias ? "/asistencia?todas=1" : "/asistencia"} className="underline">
              {soloMias ? "Ver las de todos los maestros" : "Ver solo las mías"}
            </Link>
          </p>
        )}

        <div className="mt-4 rounded-xl border border-vs-naranja bg-vs-crema px-4 py-3 text-sm">
          <p className="font-medium">Lo primero al llegar a tu aula: recibe al alumno y registra su asistencia.</p>
          <p className="mt-1 text-xs text-vs-tinta-2">
            Tienes <strong>{tolerancia} minutos desde que empieza la clase</strong> para recibirlo y registrarla como «Asistió».
            Después, su llegada cuenta como retardo y se registra con la hora a la que llegó. «No asistió» se habilita
            cuando termina la tolerancia.
          </p>
        </div>

        {atrasadas.length > 0 && (
          <section className="mt-7" aria-label="Clases anteriores sin registrar">
            <h2 className="font-display text-lg font-semibold text-red-800">
              Sin registrar de días anteriores <span className="text-vs-tinta-3">({atrasadas.length})</span>
            </h2>
            <div className="mt-3 flex flex-col gap-3">
              {atrasadas.map((c) => (
                <TarjetaPase key={c.id} c={vista(c, true)} tolerancia={tolerancia} anticipo={anticipo} ahoraInicialISO={ahora.toISOString()} />
              ))}
            </div>
          </section>
        )}

        <section className="mt-7" aria-label="Clases de hoy">
          <h2 className="font-display text-lg font-semibold">
            Hoy <span className="text-vs-tinta-3">({deHoy.length} clase{deHoy.length === 1 ? "" : "s"}{porRegistrar > 0 ? ` · ${porRegistrar} por registrar` : ""})</span>
          </h2>
          {deHoy.length === 0 ? (
            <p id="sin-clases" className="mt-3 rounded-xl border border-dashed border-vs-linea bg-white p-8 text-center text-sm text-vs-tinta-3">
              No tienes clases hoy.
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              {deHoy.map((c) => (
                <TarjetaPase key={c.id} c={vista(c, false)} tolerancia={tolerancia} anticipo={anticipo} ahoraInicialISO={ahora.toISOString()} />
              ))}
            </div>
          )}
        </section>

        {proximas.length > 0 && (
          <section className="mt-9" aria-label="Próximas clases">
            <h2 className="font-display text-lg font-semibold">Próximos 7 días</h2>
            <ul className="mt-3 divide-y divide-vs-linea overflow-hidden rounded-xl border border-vs-linea bg-white text-sm">
              {proximas.map((c) => (
                <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2.5">
                  <span>
                    <Link href={`/clases/${c.id}`} className="font-medium no-underline hover:underline">{c.alumno}</Link>
                    <span className="text-vs-tinta-3"> · {c.instrumento}</span>
                  </span>
                  <span className="tabular-nums text-vs-tinta-2">{fechaCivil(c.iniciaEn).slice(5).split("-").reverse().join("/")} · {h(c.iniciaEn)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
