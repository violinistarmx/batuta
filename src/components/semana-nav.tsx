import Link from "next/link";

import { fechaLarga } from "@/lib/formato";
import { sumarDias } from "@/lib/dominio/seguimiento";

/** Navegación de semana (lunes a domingo): anterior, esta semana y siguiente. */
export function SemanaNav({
  base, lunes, domingo, hoyLunes,
}: { base: string; lunes: string; domingo: string; hoyLunes: string }) {
  const f = (iso: string) => fechaLarga(new Date(`${iso}T12:00:00Z`)).replace(/^[^,]+, /, "");
  const ruta = (l: string) => `${base}?semana=${l}`;
  return (
    <nav aria-label="Semana" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      <Link href={ruta(sumarDias(lunes, -7))} aria-label="Semana anterior"
            className="rounded-lg border border-vs-linea bg-white px-3 py-1.5 no-underline transition hover:border-vs-naranja-700">←</Link>
      <span className="font-medium tabular-nums">{f(lunes)} – {f(domingo)}</span>
      <Link href={ruta(sumarDias(lunes, 7))} aria-label="Semana siguiente"
            className="rounded-lg border border-vs-linea bg-white px-3 py-1.5 no-underline transition hover:border-vs-naranja-700">→</Link>
      {lunes !== hoyLunes && (
        <Link href={base} className="rounded-lg border border-vs-linea bg-white px-3 py-1.5 no-underline transition hover:border-vs-naranja-700">
          Esta semana
        </Link>
      )}
    </nav>
  );
}
