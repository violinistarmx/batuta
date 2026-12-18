/**
 * Periodos de un contrato. Funciones puras sobre fechas civiles (YYYY-MM-DD).
 *
 * Cláusula 3ª: el pago se hace al inicio de la primera clase de cada período
 * mensual, así que el ciclo corre desde la fecha de alta del alumno, no del 1 al
 * 30. Con eso, "4 clases contratadas" significa cuatro exactas y desaparecen los
 * prorrateos y los meses de cinco semanas.
 */

export type Periodo = { iniciaEl: string; terminaEl: string };

function partes(fecha: string): [number, number, number] {
  const [a, m, d] = fecha.split("-").map(Number);
  if (!a || !m || !d) throw new Error(`Fecha inválida: ${fecha}`);
  return [a, m, d];
}

function comoTexto(a: number, m: number, d: number): string {
  return `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Días que tiene un mes, con años bisiestos. */
export function diasDelMes(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/**
 * Suma meses recortando al último día cuando el destino no existe.
 *
 * Sin el recorte, el 31 de enero más un mes da "31 de febrero", que el objeto
 * Date convierte alegremente en 2 o 3 de marzo — y el período del alumno se
 * correría dos días cada vez que cae en un mes largo.
 */
export function sumarMeses(fecha: string, meses: number): string {
  const [a, m, d] = partes(fecha);
  const total = (a * 12 + (m - 1)) + meses;
  const anioDestino = Math.floor(total / 12);
  const mesDestino = (total % 12) + 1;
  const dia = Math.min(d, diasDelMes(anioDestino, mesDestino));
  return comoTexto(anioDestino, mesDestino, dia);
}

export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = partes(fecha);
  const t = new Date(Date.UTC(a, m - 1, d + dias));
  return comoTexto(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * El período que arranca en `inicio`.
 *
 * Termina el día anterior al mismo día del mes siguiente: del 18 de septiembre al
 * 17 de octubre. Así dos períodos consecutivos no comparten ningún día.
 */
export function periodoMensual(inicio: string): Periodo {
  return { iniciaEl: inicio, terminaEl: sumarDias(sumarMeses(inicio, 1), -1) };
}

export function estaDentro(fecha: string, p: Periodo): boolean {
  return fecha >= p.iniciaEl && fecha <= p.terminaEl;
}

/** Días que faltan para que cierre el período. Negativo si ya cerró. */
export function diasRestantes(p: Periodo, hoy: string): number {
  const [a1, m1, d1] = partes(hoy);
  const [a2, m2, d2] = partes(p.terminaEl);
  const ms = Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1);
  return Math.round(ms / 86_400_000);
}

export type ClaseParaFechas = {
  /** Fecha civil de la clase (YYYY-MM-DD, hora de México). */
  fecha: string;
  estado: string;
  /** Créditos que consume (2 en una sesión de 2 h con créditos de 1 h). */
  creditos: number;
  /** Reposición (origen «extra»): se toma en el período, pero no cuenta para completarlo. */
  reposicion?: boolean;
};

/**
 * Las fechas REALES de un período: de la primera clase que tomó (o tiene agendada) en esa
 * renovación a la última, contando las recuperaciones de clases reprogramadas y las reposiciones.
 * Así el período (y el comprobante de pago) dice las fechas en que de verdad se dio el programa,
 * aunque la renovación se haya atrasado o se hayan reprogramado clases.
 *
 * - Las clases canceladas o reprogramadas no marcan fechas: la que cuenta es su recuperación.
 * - Sin clases todavía, quedan las fechas del plan (un mes desde la renovación).
 * - Período cerrado, o con todas sus clases ya agendadas: termina en la última clase.
 * - Período abierto e incompleto: lo que pase más tarde entre la última clase agendada y un mes
 *   desde la primera clase (se ajusta solo conforme se agendan las demás).
 */
export function fechasRealesDelPeriodo(d: {
  plan: Periodo;
  clases: readonly ClaseParaFechas[];
  contratadas: number;
  cerrado: boolean;
}): Periodo {
  const validas = d.clases.filter((c) => c.estado !== "cancelada" && c.estado !== "reprogramada");
  if (validas.length === 0) return d.plan;

  const fechas = validas.map((c) => c.fecha).sort();
  const inicio = fechas[0]!;
  const ultima = fechas[fechas.length - 1]!;
  const creditos = validas.filter((c) => !c.reposicion).reduce((s, c) => s + c.creditos, 0);
  const completo = d.cerrado || creditos >= d.contratadas;

  if (completo) return { iniciaEl: inicio, terminaEl: ultima };
  const estimado = periodoMensual(inicio).terminaEl;
  return { iniciaEl: inicio, terminaEl: ultima > estimado ? ultima : estimado };
}
