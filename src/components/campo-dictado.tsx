"use client";

import { useEffect, useRef, useState, type KeyboardEventHandler, type RefObject } from "react";

import { mensajeDeErrorDictado, unirDictado } from "@/lib/dominio/dictado";

/** Lo mínimo de la Web Speech API que se usa (no viene en los tipos de TypeScript). */
type Reconocimiento = {
  lang: string; continuous: boolean; interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: {
    resultIndex: number;
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
  }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
type ConstructorReconocimiento = new () => Reconocimiento;

function constructorDeVoz(): ConstructorReconocimiento | null {
  const w = window as unknown as {
    SpeechRecognition?: ConstructorReconocimiento; webkitSpeechRecognition?: ConstructorReconocimiento;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** ¿Este navegador sabe dictar? Se mira ya en el navegador: en el servidor no existe la API. */
function useSoporteDictado(): boolean {
  const [soportado, setSoportado] = useState(false);
  useEffect(() => { setSoportado(constructorDeVoz() !== null); }, []);
  return soportado;
}

type Campo = HTMLTextAreaElement | HTMLInputElement;

/**
 * El dictado de un campo de texto: pide el micrófono al navegador, escucha en español de México y va
 * agregando lo dictado al final del campo. Un solo reconocimiento por campo; se corta al salir.
 */
function useDictado(campo: RefObject<Campo | null>, maxLength?: number) {
  const reconocimiento = useRef<Reconocimiento | null>(null);
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => () => { reconocimiento.current?.abort(); }, []);

  function agregar(dictado: string) {
    const el = campo.current;
    if (!el) return;
    let nuevo = unirDictado(el.value, dictado);
    if (maxLength && nuevo.length > maxLength) nuevo = nuevo.slice(0, maxLength);
    el.value = nuevo;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    if (el instanceof HTMLTextAreaElement) el.scrollTop = el.scrollHeight;
  }

  function alternar() {
    if (escuchando) { reconocimiento.current?.stop(); return; }
    const Voz = constructorDeVoz();
    if (!Voz) return;
    setAviso(null);
    const r = new Voz();
    r.lang = "es-MX";
    r.continuous = true;
    r.interimResults = true;
    r.onstart = () => setEscuchando(true);
    r.onresult = (e) => {
      let final = "";
      let provisional = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const resultado = e.results[i]!;
        if (resultado.isFinal) final += resultado[0]!.transcript;
        else provisional += resultado[0]!.transcript;
      }
      if (final) agregar(final);
      setParcial(provisional);
    };
    r.onerror = (e) => setAviso(mensajeDeErrorDictado(e.error));
    r.onend = () => { setEscuchando(false); setParcial(""); reconocimiento.current = null; };
    reconocimiento.current = r;
    try { r.start(); } catch { setAviso(mensajeDeErrorDictado("")); }
  }

  return { escuchando, parcial, aviso, alternar };
}

const campoBase = "rounded-lg border border-vs-linea bg-white px-3 py-2 text-sm " +
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-vs-naranja-700";

/** La aclaración de privacidad del dictado: una sola vez por formulario, no por campo. */
export function NotaDictado() {
  const soportado = useSoporteDictado();
  if (!soportado) return null;
  return (
    <p className="text-xs text-vs-tinta-3">
      Dictado por voz: tu navegador procesa el audio en sus servidores (Chrome en los de Google, Safari en los de Apple).
    </p>
  );
}

/**
 * Campo de texto con micrófono para dictar. El botón va en la esquina de abajo a la derecha del
 * cuadro (en la orilla derecha si es de una sola línea). Usa el reconocimiento de voz del propio
 * navegador: sin cuentas ni costo. Si el navegador no lo trae (Firefox) el botón no aparece y todo
 * sigue funcionando escribiendo.
 *
 * Lo dictado se agrega al final del texto; mientras se habla se ve una vista previa debajo.
 * `alEnviar` (opcional) pinta la flecha ↵ junto al micrófono para guardar sin buscar el botón.
 * `nota` muestra la aclaración de privacidad bajo este campo (en formularios con varios, solo en uno).
 */
export function CampoDictado({
  name, id, defaultValue = "", rows = 4, linea = false, required, maxLength, placeholder, etiqueta,
  alTeclear, alEnviar, nota = true,
}: {
  name: string; id?: string; defaultValue?: string; rows?: number; linea?: boolean; required?: boolean;
  maxLength?: number; placeholder?: string; etiqueta?: string;
  alTeclear?: KeyboardEventHandler<HTMLTextAreaElement>;
  alEnviar?: () => void;
  nota?: boolean;
}) {
  const campo = useRef<Campo>(null);
  const soportado = useSoporteDictado();
  const { escuchando, parcial, aviso, alternar } = useDictado(campo, maxLength);

  const comun = {
    name, id, required, maxLength, placeholder, defaultValue, "aria-label": etiqueta,
  };
  const reserva = alEnviar && soportado ? "pr-24" : "pr-14";

  return (
    <div>
      <div className="relative">
        {linea ? (
          <input
            {...comun} ref={campo as RefObject<HTMLInputElement>} type="text"
            className={`${campoBase} w-full ${soportado || alEnviar ? reserva : ""}`}
          />
        ) : (
          <textarea
            {...comun} ref={campo as RefObject<HTMLTextAreaElement>} rows={rows} onKeyDown={alTeclear}
            className={`${campoBase} w-full ${soportado ? "pb-12" : ""}`}
          />
        )}
        {(soportado || alEnviar) && (
          <div className={`absolute right-2 flex items-center gap-1.5 ${linea ? "top-1/2 -translate-y-1/2" : "bottom-2"}`}>
            {alEnviar && (
              <button
                type="button" onClick={alEnviar} aria-label="Guardar nota" title="Guardar (Ctrl + Enter)"
                className="grid h-9 w-9 place-items-center rounded-lg text-vs-tinta-2 transition hover:bg-vs-crema
                           focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vs-naranja-700"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"
                     strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="9 10 4 15 9 20" /><path d="M20 4v7a4 4 0 0 1-4 4H4" />
                </svg>
              </button>
            )}
            {soportado && (
              <button
                type="button" onClick={alternar} aria-pressed={escuchando}
                aria-label={escuchando ? "Dejar de dictar" : "Dictar con la voz"}
                title={escuchando ? "Dejar de dictar" : "Dictar con la voz"}
                className={`grid ${linea ? "h-8 w-8" : "h-9 w-9"} place-items-center rounded-lg transition focus-visible:outline-2
                            focus-visible:outline-offset-2 focus-visible:outline-vs-naranja-700 ${
                  escuchando
                    ? "bg-red-100 text-red-600 motion-safe:animate-pulse"
                    : "bg-blue-100 text-blue-600 hover:bg-blue-200"
                }`}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                  <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Z" />
                  <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V20H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.08A7 7 0 0 0 19 11Z" />
                </svg>
              </button>
            )}
          </div>
        )}
      </div>
      {escuchando && (
        <p role="status" className="mt-1.5 text-xs text-red-700">
          Escuchando… habla y toca el micrófono para parar.{parcial && <span className="text-vs-tinta-3"> {parcial}</span>}
        </p>
      )}
      {aviso && <p role="alert" className="mt-1.5 text-xs text-red-800">{aviso}</p>}
      {nota && !escuchando && !aviso && <NotaDictado />}
    </div>
  );
}
