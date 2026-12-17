"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { agregarReposicion, type EstadoReposicion } from "@/app/clases/acciones";
import { CampoDictado } from "@/components/campo-dictado";

const campo = "rounded-lg border border-vs-linea bg-white px-3 py-2 text-sm " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-vs-naranja-700";

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="rounded-lg bg-vs-naranja px-4 py-2 text-sm font-semibold text-vs-tinta transition
                 hover:bg-vs-naranja-claro disabled:opacity-60">
      {pending ? "Guardando…" : "Agregar reposición"}
    </button>
  );
}

/**
 * Agrega a un período una clase de reposición: una sesión que se le debía al alumno y que ya
 * estaba pagada. No consume créditos ni entra en la numeración «n de M»; sí aparece en la lista
 * del período y en su comprobante de asistencias.
 */
export function AgregarReposicion({
  inscripcionId, cicloId, numero, aulas, hoy, minutos,
}: {
  inscripcionId: number; cicloId: number; numero: number;
  aulas: { id: number; nombre: string }[]; hoy: string; minutos: number;
}) {
  const [estado, accion] = useActionState<EstadoReposicion, FormData>(agregarReposicion, {});
  const [abierto, setAbierto] = useState(false);
  // Campos controlados: React 19 vacía el formulario después de la acción y un error borraría lo capturado.
  const [fecha, setFecha] = useState(hoy);
  const [hora, setHora] = useState("16:00");
  const [dur, setDur] = useState(minutos);
  const [modalidad, setModalidad] = useState<"presencial" | "en_linea">("presencial");
  const [aula, setAula] = useState(String(aulas[0]?.id ?? ""));
  const [asistencia, setAsistencia] = useState("asistio");
  const ultimoOk = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (estado.ok && estado !== (ultimoOk.current as unknown)) {
      ultimoOk.current = estado.ok;
      setAbierto(false);
    }
  }, [estado]);

  if (!abierto) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-vs-linea px-4 py-2.5">
        <button type="button" onClick={() => setAbierto(true)}
          data-testid={`abrir-reposicion-${numero}`}
          className="rounded-lg border border-dashed border-vs-linea px-3 py-1.5 text-xs font-semibold
                     hover:border-vs-naranja-700">
          + Agregar clase de reposición
        </button>
        {estado.ok && <span role="status" className="text-xs text-green-700">{estado.ok}</span>}
      </div>
    );
  }

  return (
    <form action={accion} className="flex flex-col gap-3 border-t border-vs-linea bg-vs-crema/50 px-4 py-4"
      data-testid={`form-reposicion-${numero}`}>
      <input type="hidden" name="inscripcionId" value={inscripcionId} />
      <input type="hidden" name="cicloId" value={cicloId} />
      <p className="text-xs text-vs-tinta-2">
        Sesión que se le debía al alumno y ya estaba pagada. Se anota en el <strong>Período {numero}</strong>
        {" "}sin descontar clases del período.
      </p>
      {estado.error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <p>{estado.error}</p>
          {estado.conflictos?.map((c) => <p key={c} className="mt-1 text-xs">{c}</p>)}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="flex flex-col gap-1.5 text-xs font-medium text-vs-tinta-2">Fecha
          <input name="fecha" type="date" required className={campo} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-vs-tinta-2">Hora inicio
          <input name="hora" type="time" required className={campo} value={hora} onChange={(e) => setHora(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-vs-tinta-2">Duración (min)
          <input name="duracion" type="number" min={15} max={240} step={5} required className={campo}
            value={dur} onChange={(e) => setDur(Number(e.target.value))} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-vs-tinta-2">Modalidad
          <select name="modalidad" className={campo} value={modalidad}
            onChange={(e) => setModalidad(e.target.value as "presencial" | "en_linea")}>
            <option value="presencial">Presencial</option>
            <option value="en_linea">En línea</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-vs-tinta-2">Cubículo
          <select name="aulaId" className={campo} value={aula} disabled={modalidad === "en_linea"}
            onChange={(e) => setAula(e.target.value)}>
            {aulas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-vs-tinta-2">Asistencia
          <select name="estado" className={campo} value={asistencia} onChange={(e) => setAsistencia(e.target.value)}>
            <option value="asistio">Asistió</option>
            <option value="falta">Falta</option>
            <option value="falta_justificada">Falta justificada</option>
            <option value="programada">Por impartir (futura)</option>
          </select>
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-vs-tinta-2">Motivo u observaciones</span>
        <CampoDictado name="observaciones" rows={2} maxLength={500} nota={false}
          defaultValue="Reposición de sesión reprogramada" etiqueta="Motivo de la reposición" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Boton />
        <button type="button" onClick={() => setAbierto(false)} className="text-xs text-vs-tinta-3 underline">
          Cancelar
        </button>
      </div>
    </form>
  );
}
