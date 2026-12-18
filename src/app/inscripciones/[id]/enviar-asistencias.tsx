"use client";

import { useState } from "react";

/**
 * Envía la imagen del comprobante de asistencias por WhatsApp.
 *
 * En el celular usa «Compartir» del sistema con el PNG adjunto: se elige WhatsApp y la familia
 * recibe la imagen dentro del chat, sin descargar nada. Donde el navegador no puede compartir
 * archivos (la computadora), descarga la imagen y abre el chat con el mensaje escrito para
 * adjuntarla ahí.
 */
export function EnviarAsistencias({
  urlImagen, nombreArchivo, mensaje, enlaceChat, numero,
}: {
  urlImagen: string; nombreArchivo: string; mensaje: string; enlaceChat: string | null; numero: number;
}) {
  const [estado, setEstado] = useState<"" | "preparando" | "descargada" | "error">("");

  async function enviar() {
    setEstado("preparando");
    try {
      const r = await fetch(urlImagen, { credentials: "same-origin" });
      if (!r.ok) throw new Error(String(r.status));
      const archivo = new File([await r.blob()], nombreArchivo, { type: "image/png" });

      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo], text: mensaje });
          setEstado("");
          return;
        } catch (e) {
          // Cerrar el menú de compartir no es un error.
          if (e instanceof DOMException && e.name === "AbortError") { setEstado(""); return; }
        }
      }

      const url = URL.createObjectURL(archivo);
      const a = document.createElement("a");
      a.href = url; a.download = nombreArchivo; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5_000);
      if (enlaceChat) window.open(enlaceChat, "_blank", "noopener,noreferrer");
      setEstado("descargada");
    } catch {
      setEstado("error");
    }
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={enviar} disabled={estado === "preparando"}
        data-testid={`whatsapp-asistencias-${numero}`}
        className="rounded-lg bg-[#25D366] px-2.5 py-1 text-xs font-semibold text-white transition hover:brightness-95 disabled:opacity-60">
        {estado === "preparando" ? "Preparando imagen…" : "Enviar por WhatsApp"}
      </button>
      {estado === "descargada" && (
        <span role="status" className="text-[11px] text-vs-tinta-3">
          Imagen descargada{enlaceChat ? ": adjúntala en el chat que se abrió." : "."}
        </span>
      )}
      {estado === "error" && <span role="alert" className="text-[11px] text-red-700">No se pudo preparar la imagen.</span>}
    </span>
  );
}
