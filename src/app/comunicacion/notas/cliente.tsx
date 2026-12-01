"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { CampoDictado } from "@/components/campo-dictado";
import { ConfirmarAccion } from "@/components/confirmar-accion";
import { MAX_CONTENIDO, MAX_TITULO, TIPOS_NOTA, nombreDeTipo, seCumple, type TipoNota } from "@/lib/dominio/notas";
import {
  actualizarNota, eliminarNotaAccion, fijarNotaAccion, guardarNota, hechaNotaAccion, type EstadoNota,
} from "./acciones";

const campo = "rounded-lg border border-vs-linea bg-white px-3 py-2 text-sm " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-vs-naranja-700";

export const COLOR_TIPO: Record<TipoNota, string> = {
  objetivo: "bg-orange-100 text-orange-900",
  pendiente: "bg-rose-100 text-rose-900",
  idea: "bg-amber-100 text-amber-900",
  pensamiento: "bg-sky-100 text-sky-900",
  lluvia: "bg-violet-100 text-violet-900",
  aprendizaje: "bg-green-100 text-green-900",
};

function Boton({ texto, pendiente }: { texto: string; pendiente: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit" disabled={pending}
      className="rounded-lg bg-vs-naranja px-4 py-2 text-sm font-semibold text-vs-tinta transition
                 hover:bg-vs-naranja-claro focus-visible:outline-2 focus-visible:outline-offset-2
                 focus-visible:outline-vs-naranja-700 disabled:opacity-60"
    >
      {pending ? pendiente : texto}
    </button>
  );
}

function Tipos({ nombre, valor }: { nombre: string; valor: TipoNota }) {
  return (
    <fieldset className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de nota">
      {TIPOS_NOTA.map((t) => (
        <label key={t.valor} className="cursor-pointer">
          <input type="radio" name={nombre} value={t.valor} defaultChecked={valor === t.valor} className="peer sr-only" />
          <span
            title={t.descripcion}
            className="inline-block rounded-full border border-vs-linea bg-white px-3 py-1 text-xs font-medium transition
                       hover:border-vs-naranja-700 peer-checked:border-vs-naranja peer-checked:bg-vs-amarillo
                       peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-vs-naranja-700"
          >
            {t.nombre}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Apuntar una nota rápido. Ctrl/⌘ + Enter la guarda sin soltar el teclado. */
export function NuevaNota({ tipoInicial }: { tipoInicial: TipoNota }) {
  const [estado, accion] = useActionState<EstadoNota, FormData>(guardarNota, {});
  const formulario = useRef<HTMLFormElement>(null);
  return (
    <form ref={formulario} action={accion} className="rounded-xl border border-vs-linea bg-white p-4">
      {estado.error && (
        <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{estado.error}</p>
      )}
      <Tipos nombre="tipo" valor={tipoInicial} />
      <input
        name="titulo" maxLength={MAX_TITULO} placeholder="Título (opcional)" aria-label="Título"
        className={`${campo} mt-3 w-full font-medium`}
      />
      <div className="mt-2">
        <CampoDictado
          name="contenido" rows={4} required maxLength={MAX_CONTENIDO} etiqueta="Nota"
          placeholder="Un objetivo, un pendiente, una idea… apúntalo o dicta con el micrófono."
          alTeclear={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); formulario.current?.requestSubmit(); }
          }}
          alEnviar={() => formulario.current?.requestSubmit()}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Boton texto="Guardar nota" pendiente="Guardando…" />
        <span className="text-xs text-vs-tinta-3">Ctrl + Enter para guardar. Solo tú ves tu pizarra.</span>
      </div>
    </form>
  );
}

type NotaVista = {
  id: number; tipo: TipoNota; titulo: string | null; contenido: string; fijada: boolean; hecha: boolean;
  fecha: string; editada: boolean;
};

/** Una nota con sus acciones: fijar, editar en el mismo lugar y eliminar con confirmación. */
export function TarjetaNota({ nota, resaltada }: { nota: NotaVista; resaltada: boolean }) {
  const [editando, setEditando] = useState(false);
  const [estado, accion] = useActionState<EstadoNota, FormData>(actualizarNota, {});
  const [expandida, setExpandida] = useState(false);
  const larga = nota.contenido.length > 420 || nota.contenido.split("\n").length > 8;
  return (
    <article
      id={`nota-${nota.id}`}
      className={`mb-3 break-inside-avoid rounded-xl border bg-white p-4 ${resaltada ? "border-vs-naranja" : "border-vs-linea"} ${nota.hecha ? "opacity-70" : ""}`}
    >
      {editando ? (
        <form action={accion}>
          <input type="hidden" name="id" value={nota.id} />
          {estado.error && (
            <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{estado.error}</p>
          )}
          <Tipos nombre="tipo" valor={nota.tipo} />
          <input name="titulo" defaultValue={nota.titulo ?? ""} maxLength={MAX_TITULO} placeholder="Título (opcional)"
                 aria-label="Título" className={`${campo} mt-3 w-full font-medium`} />
          <div className="mt-2">
            <CampoDictado name="contenido" defaultValue={nota.contenido} rows={6} required maxLength={MAX_CONTENIDO} etiqueta="Nota" />
          </div>
          <div className="mt-2 flex items-center gap-3">
            <Boton texto="Guardar cambios" pendiente="Guardando…" />
            <button type="button" onClick={() => setEditando(false)} className="text-sm text-vs-tinta-3 hover:underline">
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${COLOR_TIPO[nota.tipo]}`}>
              {nombreDeTipo(nota.tipo)}
            </span>
            {nota.hecha && <span className="text-[11px] font-semibold uppercase tracking-wider text-green-800">Cumplido</span>}
            {nota.fijada && <span className="text-[11px] font-semibold uppercase tracking-wider text-vs-naranja-700">Fijada</span>}
            <span className="ml-auto text-xs text-vs-tinta-3">{nota.fecha}{nota.editada ? " · editada" : ""}</span>
          </div>
          {nota.titulo && <h2 className={`mt-2 font-display text-lg font-semibold ${nota.hecha ? "line-through" : ""}`}>{nota.titulo}</h2>}
          <p className={`mt-2 whitespace-pre-wrap text-sm text-vs-tinta-2 ${nota.hecha && !nota.titulo ? "line-through" : ""} ${larga && !expandida ? "line-clamp-6" : ""}`}>
            {nota.contenido}
          </p>
          {larga && (
            <button type="button" onClick={() => setExpandida(!expandida)} className="mt-1 text-xs text-vs-tinta-3 hover:underline">
              {expandida ? "Ver menos" : "Ver completa"}
            </button>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {seCumple(nota.tipo) && (
              <form action={hechaNotaAccion}>
                <input type="hidden" name="id" value={nota.id} />
                <input type="hidden" name="hecha" value={nota.hecha ? "0" : "1"} />
                <button type="submit" className="rounded-lg border border-green-200 bg-green-50 px-2.5 py-1 font-medium text-green-800 transition hover:bg-green-100">
                  {nota.hecha ? "Reabrir" : "Marcar cumplido"}
                </button>
              </form>
            )}
            <form action={fijarNotaAccion}>
              <input type="hidden" name="id" value={nota.id} />
              <input type="hidden" name="fijada" value={nota.fijada ? "0" : "1"} />
              <button type="submit" className="rounded-lg border border-vs-linea px-2.5 py-1 transition hover:border-vs-naranja-700">
                {nota.fijada ? "Quitar de fijadas" : "Fijar arriba"}
              </button>
            </form>
            <button type="button" onClick={() => setEditando(true)}
                    className="rounded-lg border border-vs-linea px-2.5 py-1 transition hover:border-vs-naranja-700">
              Editar
            </button>
            <form action={eliminarNotaAccion}>
              <input type="hidden" name="id" value={nota.id} />
              <ConfirmarAccion
                etiqueta="Eliminar" pendiente="Eliminando…" titulo="¿Eliminar esta nota?"
                descripcion="La nota se borra para siempre. No se puede deshacer."
                confirmar="Sí, eliminar" peligro
                className="rounded-lg border border-red-200 px-2.5 py-1 text-red-700 transition hover:bg-red-50"
              />
            </form>
          </div>
        </>
      )}
    </article>
  );
}
