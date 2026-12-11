"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { MAX_MOTIVO, MOTIVOS_SUGERIDOS } from "@/lib/dominio/receso";
import { iniciarReceso, type EstadoReceso } from "./acciones";

const campo = "rounded-lg border border-vs-linea bg-white px-3 py-2 text-sm " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-vs-naranja-700";

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit" disabled={pending}
      className="rounded-lg bg-vs-naranja px-5 py-2.5 text-sm font-semibold text-vs-tinta transition
                 hover:bg-vs-naranja-claro focus-visible:outline-2 focus-visible:outline-offset-2
                 focus-visible:outline-vs-naranja-700 disabled:opacity-60"
    >
      {pending ? "Registrando…" : "Registrar receso académico"}
    </button>
  );
}

type Programa = { id: number; programa: string; instrumento: string; docente: string; clasesFuturas: number; bloqueo: string | null };

/** Pone en receso académico los programas elegidos de un alumno. */
export function FormularioReceso({ alumnoId, hoy, programas }: { alumnoId: number; hoy: string; programas: Programa[] }) {
  const [estado, accion] = useActionState<EstadoReceso, FormData>(iniciarReceso, {});
  const totalClases = programas.reduce((s, p) => s + p.clasesFuturas, 0);
  // Los campos van controlados: al rechazar un intento, React limpia los campos sin estado y quien
  // captura perdería el motivo y las fechas que ya había escrito.
  const [motivo, setMotivo] = useState("");
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState("");
  const [cancelar, setCancelar] = useState(false);
  const [elegidos, setElegidos] = useState<number[]>(() => programas.filter((p) => !p.bloqueo).map((p) => p.id));
  return (
    <form action={accion} className="flex flex-col gap-5">
      <input type="hidden" name="alumnoId" value={alumnoId} />
      {estado.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{estado.error}</p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-medium text-vs-tinta-2">Programas que pasan a receso</legend>
        {programas.map((p) => (
          <label key={p.id} className={`flex items-start gap-3 rounded-lg border p-3 ${p.bloqueo ? "border-vs-linea opacity-60" : "cursor-pointer border-vs-linea hover:border-vs-naranja-700"}`}>
            <input type="checkbox" name="inscripcionId" value={p.id} checked={elegidos.includes(p.id)} disabled={!!p.bloqueo} className="mt-1"
                   onChange={(e) => setElegidos((a) => e.target.checked ? [...a, p.id] : a.filter((x) => x !== p.id))} />
            <span className="text-sm">
              <span className="font-medium">{p.programa}</span>
              <span className="text-vs-tinta-3"> · {p.instrumento} · {p.docente}</span>
              {p.clasesFuturas > 0 && <span className="block text-xs text-vs-tinta-3">{p.clasesFuturas} clase{p.clasesFuturas === 1 ? "" : "s"} agendada{p.clasesFuturas === 1 ? "" : "s"}</span>}
              {p.bloqueo && <span className="block text-xs text-amber-900">{p.bloqueo}</span>}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="motivo" className="text-xs font-medium text-vs-tinta-2">Motivo del receso</label>
        <input id="motivo" name="motivo" required list="motivos-receso" maxLength={MAX_MOTIVO} value={motivo} onChange={(e) => setMotivo(e.target.value)}
               placeholder="Ej: Sin espacio: no hay clases en su sede por ahora" className={campo} />
        <datalist id="motivos-receso">{MOTIVOS_SUGERIDOS.map((m) => <option key={m} value={m} />)}</datalist>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="desde" className="text-xs font-medium text-vs-tinta-2">Desde</label>
          <input id="desde" name="desde" type="date" required value={desde} onChange={(e) => setDesde(e.target.value)} className={campo} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="hasta" className="text-xs font-medium text-vs-tinta-2">
            Regreso estimado <span className="font-normal text-vs-tinta-3">(opcional)</span>
          </label>
          <input id="hasta" name="hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className={campo} />
        </div>
      </div>

      {totalClases > 0 && (
        <label className="flex items-start gap-3 rounded-lg border border-vs-naranja bg-vs-crema p-3 text-sm">
          <input type="checkbox" name="cancelarClases" value="1" checked={cancelar} onChange={(e) => setCancelar(e.target.checked)} className="mt-1" />
          <span>
            Cancelar las {totalClases} clase{totalClases === 1 ? "" : "s"} agendada{totalClases === 1 ? "" : "s"} a partir de hoy
            <span className="block text-xs text-vs-tinta-3">No consumen créditos ni se le pagan al maestro. Es necesario para poder registrar el receso.</span>
          </span>
        </label>
      )}

      <div><Boton /></div>
    </form>
  );
}
