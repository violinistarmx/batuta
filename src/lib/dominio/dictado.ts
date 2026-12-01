/**
 * Dictado por voz: lo que no depende del navegador. El reconocimiento de voz en sí lo hace el
 * navegador (Web Speech API); aquí está cómo se une lo dictado al texto y qué se le dice a la
 * persona cuando falla.
 */

/**
 * Pega lo dictado al final de lo que ya hay escrito. Pone el espacio que falta y deja la primera
 * letra en mayúscula cuando empieza el texto o una oración nueva: el navegador entrega el dictado
 * en minúsculas y sin puntuación.
 */
export function unirDictado(actual: string, dictado: string): string {
  const nuevo = dictado.replace(/\s+/g, " ").trim();
  if (nuevo === "") return actual;
  const previo = actual.trimEnd();
  if (previo === "") return mayuscula(nuevo);
  const separador = /\n\s*$/.test(actual) ? "" : " ";
  const empiezaOracion = /[.!?¡¿]$/.test(previo) || /\n\s*$/.test(actual);
  return `${actual.replace(/[ \t]+$/, "")}${separador}${empiezaOracion ? mayuscula(nuevo) : nuevo}`;
}

function mayuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("es-MX") + texto.slice(1);
}

/** Qué decirle a la persona cuando el reconocimiento de voz falla. */
export function mensajeDeErrorDictado(codigo: string): string | null {
  switch (codigo) {
    case "not-allowed":
    case "service-not-allowed":
      return "El navegador no tiene permiso para usar el micrófono. Actívalo en el candado de la barra de direcciones y vuelve a intentar.";
    case "no-speech":
      return "No se escuchó nada. Toca el micrófono y habla de nuevo.";
    case "audio-capture":
      return "No se encontró un micrófono en este dispositivo.";
    case "network":
      return "El dictado necesita conexión a internet. Revisa tu conexión y vuelve a intentar.";
    case "aborted":
      return null; // lo detuvo la propia persona
    default:
      return "El dictado se detuvo. Toca el micrófono para continuar.";
  }
}
