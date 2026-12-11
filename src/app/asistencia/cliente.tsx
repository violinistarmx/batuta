"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

import { ConfirmarAccion } from "@/components/confirmar-accion";
import { faseDeRegistro } from "@/lib/dominio/pase-lista";
import { pasarLista, type EstadoPase } from "./acciones";

export type ClasePase = {
  id: number;
  alumno: string;
  instrumento: string;
  lugar: string;            // «Cubículo 2» o «En línea»
  minutos: number;
  estado: string;
  inicioISO: string;
  terminaISO: string;
  /** Textos ya formateados en la zona de la academia. */
  fechaTexto: string;
  inicioTexto: string;
  terminaTexto: string;
  abreTexto: string;
  cierraTexto: string;
  llegadaTexto: string | null;
  retardoMinutos: number;
};

const campo = "rounded-lg border border-vs-linea bg-white px-3 py-2 text-sm " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-vs-naranja-700";

function Enviar({ texto, pendiente, clase, deshabilitado }: {
  texto: string; pendiente: string; clase: string; deshabilitado?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit" disabled={pending || deshabilitado}
      className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2
                  focus-visible:outline-vs-naranja-700 disabled:cursor-not-allowed disabled:opacity-45 ${clase}`}
    >
      {pending ? pendiente : texto}
    </button>
  );
}

const ESTADO_FINAL: Record<string, string> = {
  falta: "No asistió",
  falta_justificada: "Falta justificada",
  cancelada: "Cancelada por la academia",
  reprogramada: "Reprogramada",
};

/** «15:07» en la zona de la academia: la hora que se propone como llegada. */
function horaAhoraEnMexico(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date());
}

/**
 * Una clase del pase de lista. La ventana de 5 minutos se ve en vivo: al llegar a su aula el maestro
 * sabe cuánto tiempo le queda para recibir al alumno y registrar su asistencia.
 */
export function TarjetaPase({
  c, tolerancia, anticipo, ahoraInicialISO,
}: { c: ClasePase; tolerancia: number; anticipo: number; ahoraInicialISO: string }) {
  const [ahora, setAhora] = useState(() => new Date(ahoraInicialISO));
  const [estado, accion] = useActionState<EstadoPase, FormData>(pasarLista, {});
  const [conRetardo, setConRetardo] = useState(false);

  const pendiente = c.estado === "programada";
  useEffect(() => {
    if (!pendiente) return;
    setAhora(new Date());
    const t = setInterval(() => setAhora(new Date()), 1000);
    return () => clearInterval(t);
  }, [pendiente]);

  const inicio = new Date(c.inicioISO);
  const termina = new Date(c.terminaISO);
  const { fase, cierraEn } = faseDeRegistro(ahora, inicio, termina, tolerancia, anticipo);
  const restanteMs = cierraEn.getTime() - ahora.getTime();
  const mm = Math.max(0, Math.floor(restanteMs / 60000));
  const ss = Math.max(0, Math.floor((restanteMs % 60000) / 1000));

  const puedeAsistio = fase === "abierta";
  const puedeRetardo = fase !== "aun_no";
  const puedeFalta = fase === "tolerancia_vencida" || fase === "terminada";

  return (
    <article id={`clase-${c.id}`} className="rounded-xl border border-vs-linea bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold">{c.alumno}</h2>
          <p className="text-sm text-vs-tinta-2">{c.instrumento} · {c.lugar} · {c.minutos} min</p>
        </div>
        <p className="text-right text-sm tabular-nums">
          <span className="font-semibold">{c.inicioTexto}</span> a {c.terminaTexto}
          {c.fechaTexto && <span className="block text-xs text-vs-tinta-3">{c.fechaTexto}</span>}
        </p>
      </div>

      {!pendiente ? (
        <p className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
          c.estado === "asistio"
            ? c.retardoMinutos > 0 ? "border-amber-300 bg-amber-50 text-amber-900" : "border-green-200 bg-green-50 text-green-900"
            : "border-vs-linea bg-vs-crema text-vs-tinta-2"
        }`}>
          {c.estado === "asistio" ? (
            <>
              <strong>{c.retardoMinutos > 0 ? "Asistió con retardo" : "Asistió"}</strong>
              {c.llegadaTexto && <> · llegó a las {c.llegadaTexto}</>}
              {c.retardoMinutos > 0 ? ` · retardo de ${c.retardoMinutos} min` : c.llegadaTexto ? " · a tiempo" : ""}
            </>
          ) : (
            <strong>{ESTADO_FINAL[c.estado] ?? c.estado}</strong>
          )}
        </p>
      ) : (
        <>
          <p role="status" className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            fase === "abierta" ? "border-green-300 bg-green-50 text-green-900"
            : fase === "tolerancia_vencida" ? "border-amber-300 bg-amber-50 text-amber-900"
            : "border-vs-linea bg-vs-crema text-vs-tinta-2"
          }`}>
            {fase === "aun_no" && <>Podrás pasar lista a partir de las <strong>{c.abreTexto}</strong></>}
            {fase === "abierta" && (
              <>
                Tienes <strong>{tolerancia} minutos</strong> para recibir al alumno y registrar su asistencia:
                hasta las <strong>{c.cierraTexto}</strong>
                {restanteMs > 0 && <> · quedan <strong className="tabular-nums">{mm}:{String(ss).padStart(2, "0")}</strong></>}.
              </>
            )}
            {fase === "tolerancia_vencida" && (
              <>Pasaron los {tolerancia} minutos de tolerancia: si el alumno llega, es <strong>retardo</strong>. Si no llegó, marca que no asistió.</>
            )}
            {fase === "terminada" && <>La clase ya terminó y no tiene asistencia registrada.</>}
          </p>

          {estado.error && (
            <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{estado.error}</p>
          )}
          {estado.ok && (
            <p role="status" className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{estado.ok}</p>
          )}

          <div className="mt-3 flex flex-wrap items-start gap-2">
            <form action={accion}>
              <input type="hidden" name="claseId" value={c.id} />
              <input type="hidden" name="resultado" value="asistio" />
              <Enviar texto="Asistió" pendiente="Registrando…" deshabilitado={!puedeAsistio}
                      clase="bg-green-600 text-white hover:bg-green-700" />
            </form>

            <button
              type="button" disabled={!puedeRetardo} aria-expanded={conRetardo}
              onClick={() => setConRetardo((v) => !v)}
              className="rounded-lg border border-amber-400 bg-amber-100 px-4 py-2.5 text-sm font-semibold text-amber-900 transition
                         hover:bg-amber-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vs-naranja-700
                         disabled:cursor-not-allowed disabled:opacity-45"
            >
              Asistió con retardo
            </button>

            {puedeFalta ? (
              <form action={accion}>
                <input type="hidden" name="claseId" value={c.id} />
                <input type="hidden" name="resultado" value="falta" />
                <ConfirmarAccion
                  etiqueta="No asistió" pendiente="Registrando…" titulo={`¿Registrar que ${c.alumno} no asistió?`}
                  descripcion="Cuenta como falta sin aviso y consume la clase del período (cláusula 4ª). Si el alumno avisó con anticipación, avísale a dirección en lugar de marcarlo aquí."
                  confirmar="Sí, no asistió" peligro
                  className="rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-800 transition hover:bg-red-100"
                />
              </form>
            ) : (
              <button type="button" disabled
                      className="rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-800 disabled:cursor-not-allowed disabled:opacity-45">
                No asistió
              </button>
            )}
          </div>
          {!puedeFalta && fase === "abierta" && (
            <p className="mt-1.5 text-xs text-vs-tinta-3">«No asistió» se habilita a las {c.cierraTexto}, cuando termina la tolerancia.</p>
          )}

          {conRetardo && puedeRetardo && (
            <form action={accion} className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3">
              <input type="hidden" name="claseId" value={c.id} />
              <input type="hidden" name="resultado" value="retardo" />
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`llegada-${c.id}`} className="text-xs font-medium text-vs-tinta-2">¿A qué hora llegó el alumno?</label>
                <input id={`llegada-${c.id}`} name="llegada" type="time" required defaultValue={horaAhoraEnMexico()} className={campo} />
              </div>
              <Enviar texto="Registrar llegada" pendiente="Registrando…" clase="bg-vs-naranja text-vs-tinta hover:bg-vs-naranja-claro" />
            </form>
          )}
        </>
      )}
    </article>
  );
}
