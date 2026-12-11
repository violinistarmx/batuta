"use client";

import { useState } from "react";

import {
  MENSAJES_PLANEACION, armarMensajePlaneacion, type ClasePendiente,
} from "@/lib/dominio/mensajes-planeacion";
import { enlaceWhatsApp, numeroWhatsApp } from "@/lib/dominio/recordatorios";

export type PendienteVista = ClasePendiente & { claseId: number; atrasada: boolean };

/**
 * Pedirle al maestro por WhatsApp las planeaciones que faltan: se eligen las clases (todas las
 * pendientes vienen marcadas), se elige uno de los ocho mensajes y el botón abre el chat directo
 * con su número, con el texto ya escrito y la lista de clases con día, hora, alumno y número de clase.
 */
export function PedirPlaneaciones({
  docente, telefono, pendientes, varianteInicial,
}: { docente: string; telefono: string | null; pendientes: PendienteVista[]; varianteInicial: number }) {
  const [elegidas, setElegidas] = useState<number[]>(pendientes.map((p) => p.claseId));
  const [variante, setVariante] = useState(varianteInicial);
  const seleccion = pendientes.filter((p) => elegidas.includes(p.claseId));
  const texto = armarMensajePlaneacion(variante, docente, seleccion);
  const numero = numeroWhatsApp(telefono);

  return (
    <section id="pedir" className="rounded-xl border border-vs-naranja bg-vs-crema p-5" aria-label="Pedir planeaciones">
      <h2 className="font-display text-lg font-semibold">Pedirle a {docente.split(" ")[0]} lo que falta</h2>

      <fieldset className="mt-3 flex flex-col gap-1.5">
        <legend className="mb-1 text-xs font-medium text-vs-tinta-2">Clases que se le piden</legend>
        {pendientes.map((p) => (
          <label key={p.claseId} className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox" className="mt-1" checked={elegidas.includes(p.claseId)}
              onChange={(e) => setElegidas((a) => e.target.checked ? [...a, p.claseId] : a.filter((x) => x !== p.claseId))}
            />
            <span>
              {p.alumno} <span className="text-vs-tinta-3">· clase {p.numero} de {p.de} · {p.hora}</span>
              {p.atrasada && <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800">ya se impartió</span>}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="mt-4 flex flex-col gap-1.5">
        <label htmlFor="variante" className="text-xs font-medium text-vs-tinta-2">Mensaje</label>
        <select
          id="variante" value={variante} onChange={(e) => setVariante(Number(e.target.value))}
          className="rounded-lg border border-vs-linea bg-white px-3 py-2 text-sm"
        >
          {MENSAJES_PLANEACION.map((m) => <option key={m.id} value={m.id}>{m.id}. {m.nombre}</option>)}
        </select>
      </div>

      <pre aria-label="Vista previa del mensaje"
           className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-vs-linea bg-white p-3 font-sans text-sm text-vs-tinta-2">
        {seleccion.length > 0 ? texto : "Elige al menos una clase."}
      </pre>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {numero && seleccion.length > 0 ? (
          <a
            id="enviar-whatsapp-docente"
            href={enlaceWhatsApp(numero, texto)} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-semibold text-green-800 no-underline transition hover:bg-green-100"
          >
            Enviar por WhatsApp a {docente.split(" ")[0]}
          </a>
        ) : (
          <span className="rounded-lg border border-vs-linea bg-white px-4 py-2 text-sm text-vs-tinta-3">
            {numero ? "Elige al menos una clase" : "Este maestro no tiene un teléfono válido registrado"}
          </span>
        )}
        <span className="text-xs text-vs-tinta-3">Se abre WhatsApp con el mensaje escrito; tú lo envías.</span>
      </div>
    </section>
  );
}
