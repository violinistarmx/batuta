import Link from "next/link";
import { notFound } from "next/navigation";

import { Encabezado } from "@/components/encabezado";
import { alcanceDe, exigirPermiso } from "@/lib/auth/permisos";
import { alumnoPorId } from "@/lib/datos/alumnos";
import { inscripcionesParaReceso } from "@/lib/datos/receso";
import { motivoParaRechazarReceso } from "@/lib/dominio/receso";
import { hoyEnMexico } from "@/lib/zona";
import { reincorporarAccion } from "./acciones";
import { FormularioReceso } from "./formulario";

export const dynamic = "force-dynamic";

const fecha = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/**
 * Receso académico de un alumno: detiene su proceso (no se le pide renovar ni se le cargan
 * mensualidades) sin darlo de baja, y permite reincorporarlo cuando regrese.
 */
export default async function Receso({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const sesion = await exigirPermiso("inscripciones.crear");
  const { id } = await params;
  const { error } = await searchParams;
  const alumnoId = Number(id);
  if (!Number.isInteger(alumnoId)) notFound();
  const alumno = alumnoPorId(alumnoId, alcanceDe(sesion));
  if (!alumno) notFound();

  const todas = inscripcionesParaReceso(alumnoId);
  const activas = todas.filter((i) => i.estado === "activa").map((i) => ({
    id: i.id, programa: i.programa, instrumento: i.instrumento, docente: i.docente, clasesFuturas: i.clasesFuturas,
    // Solo se bloquea lo que la regla bloquea sin remedio en la pantalla (el titular con integrantes).
    bloqueo: motivoParaRechazarReceso({ estado: "activa", titularConIntegrantes: i.titularConIntegrantes, clasesFuturas: 0, cancelarClases: true }),
  }));
  const enReceso = todas.filter((i) => i.estado === "suspendida");

  return (
    <>
      <Encabezado sesion={sesion} activo="alumnos" />
      <main className="mx-auto max-w-2xl px-5 py-8">
        <Link href={`/alumnos/${alumno.id}`} className="text-xs text-vs-tinta-3 no-underline hover:underline">← {alumno.nombre}</Link>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Receso académico</h1>
        <p className="mt-1 text-sm text-vs-tinta-2">
          Detiene el proceso de {alumno.nombre} sin darlo de baja: <strong>no se le pide renovar</strong>, no aparece en
          «Por renovar» y no se le generan cargos nuevos. Su expediente, sus pagos y sus créditos se conservan.
          Al regresar se reincorpora desde aquí.
        </p>

        {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

        {enReceso.length > 0 && (
          <section className="mt-7 rounded-xl border border-vs-naranja bg-vs-crema p-5" aria-label="En receso">
            <h2 className="font-display text-lg font-semibold">En receso académico</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {enReceso.map((i) => (
                <li key={i.id} className="rounded-lg border border-vs-linea bg-white p-3 text-sm">
                  <p className="font-medium">{i.programa} <span className="font-normal text-vs-tinta-3">· {i.instrumento}</span></p>
                  <p className="mt-1 text-xs text-vs-tinta-2">
                    Desde el {fecha(i.recesoDesde)}{i.recesoHasta ? ` · regreso estimado el ${fecha(i.recesoHasta)}` : ""}
                    {i.recesoMotivo ? ` · ${i.recesoMotivo}` : ""}
                  </p>
                  <form action={reincorporarAccion} className="mt-2">
                    <input type="hidden" name="alumnoId" value={alumno.id} />
                    <input type="hidden" name="inscripcionId" value={i.id} />
                    <button type="submit" className="rounded-lg border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-800 transition hover:bg-green-100">
                      Reincorporar al programa
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-vs-tinta-3">
              Al reincorporarlo vuelve a «Por renovar» cuando le toque, con los créditos que le quedaban.
            </p>
          </section>
        )}

        {activas.length > 0 ? (
          <section className="mt-7" aria-label="Iniciar receso">
            <h2 className="font-display text-lg font-semibold">Poner en receso</h2>
            <div className="mt-3 rounded-xl border border-vs-linea bg-white p-5">
              <FormularioReceso alumnoId={alumno.id} hoy={hoyEnMexico()} programas={activas} />
            </div>
          </section>
        ) : enReceso.length === 0 ? (
          <p className="mt-7 rounded-xl border border-dashed border-vs-linea bg-white p-8 text-center text-sm text-vs-tinta-3">
            Este alumno no tiene programas activos.
          </p>
        ) : null}
      </main>
    </>
  );
}
