/**
 * Pizarra de dirección: los tipos y la validación de lo que se escribe. Sin base de datos.
 */

export const TIPOS_NOTA = [
  { valor: "objetivo", nombre: "Objetivo", descripcion: "Una meta de la academia que quieres lograr." },
  { valor: "pendiente", nombre: "Pendiente", descripcion: "Algo por hacer." },
  { valor: "idea", nombre: "Idea", descripcion: "Algo que se puede hacer o probar." },
  { valor: "pensamiento", nombre: "Pensamiento", descripcion: "Una reflexión o algo que te ronda." },
  { valor: "lluvia", nombre: "Lluvia de ideas", descripcion: "Varias ideas sueltas sobre un tema." },
  { valor: "aprendizaje", nombre: "Aprendizaje", descripcion: "Lo que aprendiste y quieres recordar." },
] as const;

export type TipoNota = (typeof TIPOS_NOTA)[number]["valor"];

/** Los tipos que se pueden marcar como cumplidos. */
export function seCumple(tipo: string): boolean {
  return tipo === "objetivo" || tipo === "pendiente";
}

export const MAX_TITULO = 120;
export const MAX_CONTENIDO = 8000;

export function tipoValido(valor: unknown): TipoNota {
  return TIPOS_NOTA.some((t) => t.valor === valor) ? (valor as TipoNota) : "idea";
}

export function nombreDeTipo(tipo: string): string {
  return TIPOS_NOTA.find((t) => t.valor === tipo)?.nombre ?? "Nota";
}

export type DatosNota = { tipo: TipoNota; titulo: string | null; contenido: string };

/** Valida y normaliza una nota. El contenido es lo único obligatorio: apuntar rápido es el punto. */
export function validarNota(crudo: { tipo?: unknown; titulo?: unknown; contenido?: unknown }):
  { ok: true; datos: DatosNota } | { ok: false; error: string } {
  const contenido = String(crudo.contenido ?? "").replace(/\r\n/g, "\n").trim();
  if (contenido === "") return { ok: false, error: "Escribe algo en la nota." };
  if (contenido.length > MAX_CONTENIDO) {
    return { ok: false, error: `La nota es muy larga (máximo ${MAX_CONTENIDO} caracteres). Divídela en dos.` };
  }
  const titulo = String(crudo.titulo ?? "").trim();
  if (titulo.length > MAX_TITULO) return { ok: false, error: `El título es muy largo (máximo ${MAX_TITULO} caracteres).` };
  return { ok: true, datos: { tipo: tipoValido(crudo.tipo), titulo: titulo === "" ? null : titulo, contenido } };
}

/** Un vistazo de la nota para la lista cuando no tiene título: su primera línea, recortada. */
export function resumenDeNota(contenido: string, max = 80): string {
  const primera = contenido.split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  return primera.length > max ? `${primera.slice(0, max - 1).trimEnd()}…` : primera;
}
