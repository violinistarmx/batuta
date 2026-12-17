import { createElement, type ReactElement } from "react";
import { notFound } from "next/navigation";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";

import { alcanceDe, exigirPermiso, tienePermiso } from "@/lib/auth/permisos";
import { registrar } from "@/lib/bitacora";
import { armarComprobanteAsistencias } from "@/lib/datos/comprobante-asistencias";
import { ComprobanteAsistenciasPdf } from "@/lib/comprobante/documento-asistencias";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * PDF del comprobante de asistencias de un período. Pide sesión y permiso de lectura de
 * inscripciones, y respeta el alcance (un docente solo ve sus alumnos). Fuera de alcance
 * responde 404, no 403. El estado de la mensualidad solo se incluye si quien lo pide puede
 * ver cobros.
 */
export async function GET(
  _req: Request, { params }: { params: Promise<{ id: string; cicloId: string }> },
) {
  const sesion = await exigirPermiso("inscripciones.leer");
  const { id, cicloId } = await params;
  const inscripcionId = Number(id);
  const ciclo = Number(cicloId);
  if (!Number.isInteger(inscripcionId) || !Number.isInteger(ciclo)) notFound();

  const conPagos = tienePermiso(sesion, "pagos.registrar") || tienePermiso(sesion, "recibos.emitir");
  const c = armarComprobanteAsistencias(inscripcionId, ciclo, alcanceDe(sesion), conPagos);
  if (!c) notFound();

  const documento = createElement(ComprobanteAsistenciasPdf, { c }) as unknown as ReactElement<DocumentProps>;
  const pdf = await renderToBuffer(documento);

  registrar({
    usuarioId: sesion.usuarioId, accion: "documento.descargar", entidad: "inscripciones",
    entidadId: inscripcionId, cambios: { tipo: "comprobante_asistencias", periodo: c.periodo.numero },
  });

  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Asistencias-${c.insc.alumnoCodigo}-P${c.periodo.numero}.pdf"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
