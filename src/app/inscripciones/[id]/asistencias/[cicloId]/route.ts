import { createElement, type ReactElement } from "react";
import { notFound } from "next/navigation";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";

import { alcanceDe, exigirPermiso, tienePermiso } from "@/lib/auth/permisos";
import { registrar } from "@/lib/bitacora";
import { armarComprobanteAsistencias } from "@/lib/datos/comprobante-asistencias";
import { PdfDeAsistencias, pngDeAsistencias } from "@/lib/comprobante/png-asistencias";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Comprobante de asistencias de un período: PDF por omisión, PNG con `?formato=png` (lo que se
 * manda por WhatsApp). Pide sesión y permiso de lectura de inscripciones y respeta el alcance (un
 * docente solo ve sus alumnos); fuera de alcance responde 404, no 403. El estado de la
 * mensualidad solo se incluye si quien lo pide puede ver cobros.
 */
export async function GET(
  req: Request, { params }: { params: Promise<{ id: string; cicloId: string }> },
) {
  const sesion = await exigirPermiso("inscripciones.leer");
  const { id, cicloId } = await params;
  const inscripcionId = Number(id);
  const ciclo = Number(cicloId);
  if (!Number.isInteger(inscripcionId) || !Number.isInteger(ciclo)) notFound();

  const conPagos = tienePermiso(sesion, "pagos.registrar") || tienePermiso(sesion, "recibos.emitir");
  const c = armarComprobanteAsistencias(inscripcionId, ciclo, alcanceDe(sesion), conPagos);
  if (!c) notFound();

  const png = new URL(req.url).searchParams.get("formato") === "png";
  const imagen = await pngDeAsistencias(c);
  const nombre = `Asistencias-${c.insc.alumnoCodigo}-P${c.periodo.numero}`;

  registrar({
    usuarioId: sesion.usuarioId, accion: "documento.descargar", entidad: "inscripciones",
    entidadId: inscripcionId,
    cambios: { tipo: "comprobante_asistencias", formato: png ? "png" : "pdf", periodo: c.periodo.numero },
  });

  const cabeceras = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
  if (png) {
    return new Response(new Uint8Array(imagen.png), {
      headers: { ...cabeceras, "Content-Type": "image/png", "Content-Disposition": `inline; filename="${nombre}.png"` },
    });
  }
  const documento = createElement(PdfDeAsistencias, { c, ...imagen }) as unknown as ReactElement<DocumentProps>;
  const pdf = await renderToBuffer(documento);
  return new Response(new Uint8Array(pdf), {
    headers: { ...cabeceras, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}.pdf"` },
  });
}
