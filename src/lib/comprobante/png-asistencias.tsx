import { ImageResponse } from "next/og";
import { Document, Image, Page } from "@react-pdf/renderer";

import type { ComprobanteAsistencias } from "@/lib/datos/comprobante-asistencias";
import { ImagenAsistencias, altoDeImagen, fuentesDeImagen } from "./imagen-asistencias";

/** La imagen del comprobante de asistencias en PNG (1080 px de ancho). */
export async function pngDeAsistencias(c: ComprobanteAsistencias): Promise<{ png: Buffer; ancho: number; alto: number }> {
  const alto = altoDeImagen(c.clases.length);
  const r = new ImageResponse(<ImagenAsistencias c={c} alto={alto} />, {
    width: 1080, height: alto, fonts: fuentesDeImagen(),
  });
  return { png: Buffer.from(await r.arrayBuffer()), ancho: 1080, alto };
}

/**
 * El PDF del comprobante de asistencias: la misma imagen aprobada, en una hoja de su tamaño.
 * Así el PDF y lo que llega por WhatsApp son idénticos.
 */
export function PdfDeAsistencias({ c, png, ancho, alto }: { c: ComprobanteAsistencias; png: Buffer; ancho: number; alto: number }) {
  const escala = 0.5; // 1080 px → 540 pt
  return (
    <Document title={`Asistencias · ${c.insc.alumno} · Período ${c.periodo.numero}`}
      author="Academia de Música VioliniStar" subject="Comprobante de asistencias">
      <Page size={[ancho * escala, alto * escala]} style={{ padding: 0 }}>
        <Image src={{ data: png, format: "png" }} style={{ width: ancho * escala, height: alto * escala }} />
      </Page>
    </Document>
  );
}
