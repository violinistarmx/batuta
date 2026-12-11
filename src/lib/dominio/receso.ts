/**
 * Receso académico: el alumno sigue inscrito pero su proceso se detiene (por ejemplo, no hay clases
 * en su sede mientras se busca un espacio). Reglas puras, sin base de datos.
 *
 * Se llama «receso» y no «pausa» a propósito: es el término académico (como el receso escolar), y
 * deja claro que no es una baja: el expediente, los pagos y los créditos se conservan.
 */

export const MAX_MOTIVO = 300;

/** Las razones más comunes, para sugerirlas al escribir; el motivo sigue siendo texto libre. */
export const MOTIVOS_SUGERIDOS = [
  "Sin espacio: no hay clases en su sede por ahora",
  "Cambio de domicilio",
  "Motivos personales de la familia",
  "Motivos de salud",
  "Sin horario disponible",
];

export type SolicitudReceso = {
  estado: string;
  /** Es titular de un plan familiar y otros alumnos siguen tomando clase con su cargo. */
  titularConIntegrantes: boolean;
  clasesFuturas: number;
  cancelarClases: boolean;
};

/** Por qué NO se puede poner esta inscripción en receso, o null si sí. */
export function motivoParaRechazarReceso(s: SolicitudReceso): string | null {
  if (s.estado === "suspendida") return "Ya está en receso académico.";
  if (s.estado !== "activa") return "Solo una inscripción activa puede pasar a receso.";
  if (s.titularConIntegrantes) {
    return "Es la titular de un plan familiar y otros alumnos siguen en él: su cargo los cubre. " +
      "Pasa primero a los demás a receso, o cambia al titular.";
  }
  if (s.clasesFuturas > 0 && !s.cancelarClases) {
    return `Tiene ${s.clasesFuturas} clase${s.clasesFuturas === 1 ? "" : "s"} agendada${s.clasesFuturas === 1 ? "" : "s"}. ` +
      "Marca la casilla para cancelarlas (no consumen créditos) o muévelas antes.";
  }
  return null;
}

/** Por qué NO se puede reincorporar, o null si sí. */
export function motivoParaRechazarReincorporacion(s: { estado: string; titularEnReceso: boolean }): string | null {
  if (s.estado !== "suspendida") return "Esa inscripción no está en receso.";
  if (s.titularEnReceso) {
    return "El titular de su plan familiar sigue en receso: reincorpóralo primero, porque su cargo cubre a los demás.";
  }
  return null;
}

export type DatosReceso = { desde: string; hasta: string | null; motivo: string };

/** Valida lo que se captura al iniciar el receso. */
export function validarReceso(crudo: { desde?: unknown; hasta?: unknown; motivo?: unknown }):
  { ok: true; datos: DatosReceso } | { ok: false; error: string } {
  const motivo = String(crudo.motivo ?? "").trim();
  if (motivo.length < 3) return { ok: false, error: "Escribe el motivo del receso." };
  if (motivo.length > MAX_MOTIVO) return { ok: false, error: `El motivo es muy largo (máximo ${MAX_MOTIVO} caracteres).` };
  const desde = String(crudo.desde ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) return { ok: false, error: "Elige desde qué fecha empieza el receso." };
  const hastaCrudo = String(crudo.hasta ?? "").trim();
  if (hastaCrudo !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(hastaCrudo)) {
    return { ok: false, error: "La fecha estimada de regreso no es válida." };
  }
  if (hastaCrudo !== "" && hastaCrudo < desde) {
    return { ok: false, error: "El regreso estimado no puede ser antes de que empiece el receso." };
  }
  return { ok: true, datos: { desde, hasta: hastaCrudo === "" ? null : hastaCrudo, motivo } };
}
