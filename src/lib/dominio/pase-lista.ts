/**
 * Pase de lista del maestro: cuándo puede registrar la llegada de un alumno y qué cuenta como
 * retardo. Sin base de datos ni reloj: la hora llega como argumento para poder probarlo.
 *
 * La regla del negocio: al llegar a su aula, lo primero que hace el maestro es recibir al alumno y
 * registrar su asistencia y su hora de llegada. Tiene una TOLERANCIA (5 minutos por omisión,
 * contados desde el inicio de la clase) para hacerlo; pasada la tolerancia, la llegada ya es retardo.
 */

export type ResultadoPase = "asistio" | "retardo" | "falta";

const MIN = 60_000;

export type Fase = "aun_no" | "abierta" | "tolerancia_vencida" | "terminada";

/**
 * En qué momento está una clase respecto del pase de lista:
 * - aun_no: todavía no se puede pasar lista (faltan más de `anticipo` minutos);
 * - abierta: se puede, y el alumno aún llega «a tiempo» (hasta inicio + tolerancia);
 * - tolerancia_vencida: ya empezó y pasó la tolerancia; una llegada es retardo;
 * - terminada: la clase ya acabó.
 */
export function faseDeRegistro(
  ahora: Date, inicio: Date, termina: Date, tolerancia: number, anticipo: number,
): { fase: Fase; abreEn: Date; cierraEn: Date } {
  const abreEn = new Date(inicio.getTime() - anticipo * MIN);
  const cierraEn = new Date(inicio.getTime() + tolerancia * MIN);
  const t = ahora.getTime();
  const fase: Fase = t < abreEn.getTime() ? "aun_no"
    : t <= cierraEn.getTime() ? "abierta"
    : t <= termina.getTime() ? "tolerancia_vencida"
    : "terminada";
  return { fase, abreEn, cierraEn };
}

/** Minutos de retardo: 0 si llegó dentro de la tolerancia; si no, los minutos desde el inicio. */
export function retardoDe(inicio: Date, llegada: Date, tolerancia: number): number {
  if (llegada.getTime() <= inicio.getTime() + tolerancia * MIN) return 0;
  return Math.floor((llegada.getTime() - inicio.getTime()) / MIN);
}

export type EntradaPase = {
  resultado: ResultadoPase;
  ahora: Date;
  inicio: Date;
  termina: Date;
  tolerancia: number;
  anticipo: number;
  /** La hora de llegada que capturó el maestro (solo para «retardo»). */
  llegada?: Date | null;
};

export type SalidaPase =
  | { ok: true; estado: "asistio" | "falta"; llegadaEn: Date | null; retardoMinutos: number }
  | { ok: false; error: string };

/** Valida un registro del maestro y dice qué guardar. */
export function validarPase(e: EntradaPase): SalidaPase {
  const { fase } = faseDeRegistro(e.ahora, e.inicio, e.termina, e.tolerancia, e.anticipo);

  if (fase === "aun_no") {
    return { ok: false, error: `Todavía es pronto: puedes pasar lista desde ${e.anticipo} minutos antes de la clase.` };
  }

  if (e.resultado === "falta") {
    if (fase === "abierta") {
      return {
        ok: false,
        error: `Espera a que pasen los ${e.tolerancia} minutos de tolerancia antes de marcar que no asistió: puede estar llegando.`,
      };
    }
    return { ok: true, estado: "falta", llegadaEn: null, retardoMinutos: 0 };
  }

  if (e.resultado === "asistio") {
    if (fase !== "abierta") {
      return {
        ok: false,
        error: `Pasaron los ${e.tolerancia} minutos de tolerancia: registra «Asistió con retardo» con la hora a la que llegó.`,
      };
    }
    return { ok: true, estado: "asistio", llegadaEn: e.ahora, retardoMinutos: 0 };
  }

  // Con retardo: lo que importa es la hora real de llegada que dice el maestro.
  if (!e.llegada) return { ok: false, error: "Indica a qué hora llegó el alumno." };
  if (e.llegada.getTime() > e.ahora.getTime() + 2 * MIN) {
    return { ok: false, error: "La hora de llegada no puede ser futura." };
  }
  if (e.llegada.getTime() < e.inicio.getTime() - e.anticipo * MIN) {
    return { ok: false, error: "La hora de llegada es demasiado temprana para esta clase." };
  }
  if (e.llegada.getTime() > e.termina.getTime()) {
    return { ok: false, error: "La hora de llegada es posterior al fin de la clase." };
  }
  // Si en realidad llegó dentro de la tolerancia, no hay retardo: se guarda como asistencia a tiempo.
  return { ok: true, estado: "asistio", llegadaEn: e.llegada, retardoMinutos: retardoDe(e.inicio, e.llegada, e.tolerancia) };
}

/** Cómo se lee la llegada ya registrada: «a tiempo», «retardo de 12 min» o nada. */
export function etiquetaDeLlegada(retardoMinutos: number): string {
  return retardoMinutos > 0 ? `retardo de ${retardoMinutos} min` : "a tiempo";
}
