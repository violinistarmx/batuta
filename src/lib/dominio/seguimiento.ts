/**
 * Seguimiento docente: qué planeaciones han subido los maestros y cuáles faltan. Reglas puras.
 *
 * Una clase «exige» planeación desde `anticipoHoras` antes de empezar. Si ya empezó y no la tiene,
 * está atrasada. Las clases canceladas o reprogramadas no exigen nada. Lo que falta pero todavía está
 * lejos es «futura»: no se le reclama al maestro.
 */

export type EstadoPlaneacion = "subida" | "atrasada" | "por_subir" | "futura" | "no_aplica";

export function estadoDePlaneacion(
  c: { estado: string; iniciaEn: Date; tienePlaneacion: boolean },
  ahora: Date,
  anticipoHoras: number,
): EstadoPlaneacion {
  if (c.estado === "cancelada" || c.estado === "reprogramada") return "no_aplica";
  if (c.tienePlaneacion) return "subida";
  if (c.iniciaEn.getTime() <= ahora.getTime()) return "atrasada";
  if (c.iniciaEn.getTime() - ahora.getTime() <= anticipoHoras * 3_600_000) return "por_subir";
  return "futura";
}

export type Resumen = {
  total: number;
  subidas: number;
  atrasadas: number;
  porSubir: number;
  futuras: number;
  /** Subidas entre las que ya se exigen (subidas + atrasadas + por subir). null si aún no se exige ninguna. */
  cumplimiento: number | null;
};

export function resumir(estados: readonly EstadoPlaneacion[]): Resumen {
  const cuenta = (e: EstadoPlaneacion) => estados.filter((x) => x === e).length;
  const subidas = cuenta("subida");
  const atrasadas = cuenta("atrasada");
  const porSubir = cuenta("por_subir");
  const exigibles = subidas + atrasadas + porSubir;
  return {
    total: estados.filter((e) => e !== "no_aplica").length,
    subidas, atrasadas, porSubir, futuras: cuenta("futura"),
    cumplimiento: exigibles === 0 ? null : Math.round((subidas / exigibles) * 100),
  };
}

export function sumarDias(fecha: string, dias: number): string {
  const [a = 0, m = 1, d = 1] = fecha.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** La semana (lunes a domingo, como la agenda de la academia) que contiene una fecha civil. */
export function semanaDe(fecha: string): { lunes: string; siguienteLunes: string; domingo: string } {
  const [a = 0, m = 1, d = 1] = fecha.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay();
  const lunes = sumarDias(fecha, -((dia + 6) % 7));
  return { lunes, siguienteLunes: sumarDias(lunes, 7), domingo: sumarDias(lunes, 6) };
}

/** Los pendientes que se le reclaman al maestro: atrasadas primero, luego las que vencen pronto. */
export function esReclamable(e: EstadoPlaneacion): boolean {
  return e === "atrasada" || e === "por_subir";
}

/** Qué número de clase es dentro del período: la posición entre las que cuentan, en orden. */
export function numeroDeClase(
  idsOrdenados: readonly number[], claseId: number,
): number | null {
  const i = idsOrdenados.indexOf(claseId);
  return i === -1 ? null : i + 1;
}
