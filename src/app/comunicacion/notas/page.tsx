import Link from "next/link";

import { Encabezado } from "@/components/encabezado";
import { PestanasMensajes } from "@/components/pestanas-mensajes";
import { exigirPermiso } from "@/lib/auth/permisos";
import { contarNotas, listarNotas } from "@/lib/datos/notas";
import { TIPOS_NOTA, tipoValido, type TipoNota } from "@/lib/dominio/notas";
import { fechaLarga } from "@/lib/formato";
import { NuevaNota, TarjetaNota } from "./cliente";

export const dynamic = "force-dynamic";

/**
 * Libreta privada de dirección: ideas, pensamientos, lluvia de ideas y aprendizajes para la
 * academia. Cada cuenta ve solo las suyas (ver lib/datos/notas.ts).
 */
export default async function Notas({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; q?: string; nueva?: string }>;
}) {
  const sesion = await exigirPermiso("notas.gestionar");
  const { tipo, q, nueva } = await searchParams;

  const filtroTipo: TipoNota | undefined = TIPOS_NOTA.some((t) => t.valor === tipo) ? tipoValido(tipo) : undefined;
  const busqueda = q?.trim() || undefined;
  const notas = listarNotas(sesion.usuarioId, { tipo: filtroTipo, busqueda });
  const cuenta = contarNotas(sesion.usuarioId);
  const nuevaId = Number(nueva);

  const enlace = (t?: TipoNota) => {
    const p = new URLSearchParams();
    if (t) p.set("tipo", t);
    if (busqueda) p.set("q", busqueda);
    const s = p.toString();
    return `/comunicacion/notas${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <Encabezado sesion={sesion} activo="comunicacion" />
      <main className="mx-auto max-w-5xl px-5 py-8">
        <PestanasMensajes activa="notas" conNotas />
        <h1 className="font-display text-3xl font-semibold tracking-tight">Pizarra</h1>
        <p className="mt-1 max-w-2xl text-sm text-vs-tinta-2">
          Tu pizarra de la academia: apunta objetivos y pendientes, y también ideas, pensamientos, lluvias
          de ideas y aprendizajes en el momento en que se te ocurren. Marca como cumplido lo que ya lograste.
          <strong> Solo tú la ves</strong>: ni otros directores ni la bitácora.
        </p>

        <div className="mt-5">
          <NuevaNota tipoInicial={filtroTipo ?? "idea"} />
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-2">
          <nav aria-label="Tipo de apunte" className="flex flex-wrap gap-1.5 text-sm">
            <Link
              href={enlace()} aria-current={!filtroTipo ? "page" : undefined}
              className={`rounded-lg border px-3 py-1.5 no-underline transition ${
                !filtroTipo ? "border-vs-naranja bg-vs-amarillo-suave font-medium" : "border-vs-linea bg-white hover:border-vs-naranja-700"
              }`}
            >
              Todas <span className="text-vs-tinta-3">({cuenta.todas})</span>
            </Link>
            {TIPOS_NOTA.map((t) => (
              <Link
                key={t.valor} href={enlace(t.valor)} aria-current={filtroTipo === t.valor ? "page" : undefined}
                className={`rounded-lg border px-3 py-1.5 no-underline transition ${
                  filtroTipo === t.valor ? "border-vs-naranja bg-vs-amarillo-suave font-medium" : "border-vs-linea bg-white hover:border-vs-naranja-700"
                }`}
              >
                {t.nombre} <span className="text-vs-tinta-3">({cuenta[t.valor]})</span>
              </Link>
            ))}
          </nav>
          <form action="/comunicacion/notas" className="ml-auto flex gap-1.5">
            {filtroTipo && <input type="hidden" name="tipo" value={filtroTipo} />}
            <input
              name="q" defaultValue={busqueda ?? ""} placeholder="Buscar en mi pizarra…" aria-label="Buscar en mi pizarra"
              className="w-44 rounded-lg border border-vs-linea bg-white px-3 py-1.5 text-sm"
            />
            <button type="submit" className="rounded-lg border border-vs-linea bg-white px-3 py-1.5 text-sm transition hover:border-vs-naranja-700">
              Buscar
            </button>
          </form>
        </div>

        {notas.length === 0 ? (
          <p id="sin-notas" className="mt-5 rounded-xl border border-dashed border-vs-linea bg-white p-8 text-center text-sm text-vs-tinta-3">
            {cuenta.todas === 0
              ? "Tu pizarra está vacía. Apunta lo primero arriba: un objetivo del año, un pendiente, una idea, lo que sea."
              : "Nada coincide con ese filtro."}
          </p>
        ) : (
          <div className="mt-4 columns-1 gap-3 sm:columns-2">
            {notas.map((n) => (
              <TarjetaNota
                key={n.id}
                resaltada={n.id === nuevaId}
                nota={{
                  id: n.id, tipo: n.tipo, titulo: n.titulo, contenido: n.contenido, fijada: n.fijada, hecha: n.hecha,
                  fecha: fechaLarga(n.creadoEn),
                  editada: n.actualizadoEn.getTime() - n.creadoEn.getTime() > 60_000,
                }}
              />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
