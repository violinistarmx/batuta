/**
 * Imagen (PNG) del comprobante de asistencias de un período: la tarjeta cuadrada aprobada por
 * dirección («propuesta C»), con la identidad de la hoja de datos bancarios (marco amarillo,
 * cabecera naranja con franja negra y estrella, Poppins). Se dibuja con Satori (`next/og`): solo
 * flexbox, sin grid, y los íconos van en SVG para no depender de descargar emojis.
 *
 * Es lo que se manda por WhatsApp: la familia la ve en el chat sin descargar nada.
 */

import type { ComprobanteAsistencias, ClaseDelComprobante } from "@/lib/datos/comprobante-asistencias";
import { POPPINS_400, POPPINS_500, POPPINS_700, POPPINS_800 } from "./fuentes-poppins";

const K = { n: "#F28C0F", a: "#FFC629", c: "#1A1A1A", g: "#F4F4F4", cafe: "#8A4B00", gris: "#9A9A9A" };

const ANCHO = 1080;
const MARCO = 22;
const CABEZA = 300;
const PIE = 52;
const TARJETA = 164;
const HUECO = 16;
const COLUMNAS = 3;

/** Alto de la imagen: cuadrada hasta 9 clases; con más, crece para que quepan todas. */
export function altoDeImagen(clases: number): number {
  const filas = Math.max(1, Math.ceil(clases / COLUMNAS));
  return Math.max(ANCHO, MARCO * 2 + CABEZA + PIE + 60 + filas * (TARJETA + HUECO));
}

function b64(s: string): ArrayBuffer {
  const buf = Buffer.from(s, "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

export function fuentesDeImagen() {
  return [
    { name: "Poppins", data: b64(POPPINS_400), weight: 400 as const, style: "normal" as const },
    { name: "Poppins", data: b64(POPPINS_500), weight: 500 as const, style: "normal" as const },
    { name: "Poppins", data: b64(POPPINS_700), weight: 700 as const, style: "normal" as const },
    { name: "Poppins", data: b64(POPPINS_800), weight: 800 as const, style: "normal" as const },
  ];
}

const etiqueta = { fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase" as const };

function Palomita({ color = K.c }: { color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" style={{ marginRight: 6 }}>
      <path d="M4 12.5l5 5L20 6.5" stroke={color} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Flecha({ color = "#555555" }: { color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" style={{ marginRight: 6 }}>
      <path d="M19 12a7 7 0 1 1-2.05-4.95" stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" />
      <path d="M19.5 3.5v4.5H15" stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Tache({ color = "#B42318" }: { color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" style={{ marginRight: 6 }}>
      <path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function estrella(x: number, y: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const an = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(x + rr * Math.cos(an)).toFixed(1)},${(y + rr * Math.sin(an)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function Tarjeta({ c }: { c: ClaseDelComprobante }) {
  const ancho = (ANCHO - MARCO * 2 - 300 - 60 - HUECO * (COLUMNAS - 1)) / COLUMNAS;
  const base = { width: ancho, height: TARJETA, display: "flex", flexDirection: "column" as const, padding: "16px 18px" };

  // Reprogramada o cancelada: no se tomó; va en blanco, punteada y con la fecha tachada.
  if (c.estado === "reprogramada" || c.estado === "cancelada") {
    return (
      <div style={{ ...base, background: "#FFFFFF", border: "3px dashed #BDBDBD" }}>
        <div style={{ display: "flex", ...etiqueta, fontSize: 13, color: "#888888" }}>{c.etiqueta}</div>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 30, lineHeight: 1.1, marginTop: 4, color: K.gris, textDecoration: "line-through" }}>{c.fechaBreve}</div>
        <div style={{ display: "flex", fontSize: 17, color: K.gris }}>{c.horario}</div>
        <div style={{ display: "flex", alignItems: "center", fontWeight: 700, fontSize: 17, marginTop: 8, color: "#555555" }}>
          <Flecha />{c.estado === "reprogramada" ? "Clase reprogramada" : "Clase cancelada"}
        </div>
      </div>
    );
  }

  const fondo = c.reposicion ? K.a : c.estado === "programada" ? "#FFFFFF" : K.g;
  const borde = c.reposicion ? K.c : c.estado === "programada" ? "#D9D9D9" : K.n;
  return (
    <div style={{ ...base, background: fondo, borderTop: `8px solid ${borde}`, ...(c.estado === "programada" ? { borderLeft: "2px solid #E5E5E5", borderRight: "2px solid #E5E5E5", borderBottom: "2px solid #E5E5E5" } : {}) }}>
      <div style={{ display: "flex", ...etiqueta, fontSize: 13, color: K.cafe }}>{c.etiqueta}</div>
      <div style={{ display: "flex", fontWeight: 800, fontSize: 30, lineHeight: 1.1, marginTop: 4 }}>{c.fechaBreve}</div>
      <div style={{ display: "flex", fontSize: 17, color: "#555555" }}>{c.horario}</div>
      <div style={{ display: "flex", alignItems: "center", fontWeight: 700, fontSize: 18, marginTop: 8 }}>
        {c.estado === "asistio" && <><Palomita />{c.retardoMinutos > 0 ? `Asistió · ${c.retardoMinutos} min tarde` : "Asistió"}</>}
        {c.estado === "falta" && <><Tache />Falta</>}
        {c.estado === "falta_justificada" && <><Tache color="#8A4B00" />Falta justificada</>}
        {c.estado === "programada" && <span style={{ color: "#555555" }}>Por impartir</span>}
      </div>
    </div>
  );
}

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

export function ImagenAsistencias({ c, alto }: { c: ComprobanteAsistencias; alto: number }) {
  const { insc, periodo, clases, resumen, cobro } = c;
  const tomadas = resumen.asistio + resumen.reposicionesAsistidas;
  const w = ANCHO - MARCO * 2;
  const H = CABEZA;
  const fechas = `${c.fechaBreveInicio} – ${c.fechaBreveFin}`;

  return (
    <div style={{ width: ANCHO, height: alto, display: "flex", flexDirection: "column", background: K.a, padding: MARCO, fontFamily: "Poppins", color: K.c }}>
      {/* Cabecera */}
      <div style={{ position: "relative", height: H, display: "flex", background: K.n, overflow: "hidden" }}>
        <svg width={w} height={H} style={{ position: "absolute", top: 0, left: 0 }}>
          <polygon points={`${w * 0.62},${H * 0.6} ${w * 0.8},0 ${w},0 ${w},${H} ${w * 0.86},${H}`} fill={K.a} />
          <polygon points={`${w * 0.83},0 ${w * 0.93},0 ${w * 0.74},${H} ${w * 0.64},${H}`} fill={K.c} />
          <polygon points={estrella(w * 0.865, H * 0.36, H * 0.19)} fill={K.a} stroke={K.c} strokeWidth={8} />
        </svg>
        <div style={{ position: "absolute", left: 64, top: 42, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          <div style={{ display: "flex", ...etiqueta, background: K.c, color: "#FFFFFF", fontSize: 20, padding: "12px 22px" }}>{fechas}</div>
          <div style={{ display: "flex", fontWeight: 800, color: "#FFFFFF", fontSize: 60, lineHeight: 1, marginTop: 22, textTransform: "uppercase" }}>Asistencias</div>
          <div style={{ display: "flex", fontWeight: 700, fontSize: 30, marginTop: 20, maxWidth: 640 }}>{`${insc.alumno} · Período ${periodo.numero}`}</div>
        </div>
      </div>

      <div style={{ display: "flex", flex: 1, background: "#FFFFFF" }}>
        {/* Columna negra */}
        <div style={{ width: 300, background: K.c, color: "#FFFFFF", padding: "36px 32px", display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontWeight: 800, color: K.n, fontSize: 120, lineHeight: 0.9 }}>{tomadas}</div>
          <div style={{ display: "flex", fontWeight: 700, fontSize: 24, marginTop: 10 }}>{tomadas === 1 ? "clase tomada" : "clases tomadas"}</div>
          <div style={{ display: "flex", fontSize: 18, color: "#CCCCCC", marginTop: 6 }}>
            {resumen.reposicionesAsistidas > 0
              ? `${resumen.asistio} del período + ${resumen.reposicionesAsistidas} de reposición`
              : `de ${plural(periodo.contratadas, "clase contratada", "clases contratadas")}`}
          </div>
          {resumen.reprogramadas > 0 && (
            <div style={{ display: "flex", alignItems: "center", fontSize: 18, color: "#CCCCCC", marginTop: 6 }}>
              <Flecha color="#CCCCCC" />{plural(resumen.reprogramadas, "clase reprogramada", "clases reprogramadas")}
            </div>
          )}
          {resumen.faltas > 0 && (
            <div style={{ display: "flex", fontSize: 18, color: "#CCCCCC", marginTop: 6 }}>{plural(resumen.faltas, "falta", "faltas")}</div>
          )}
          {resumen.porImpartir > 0 && (
            <div style={{ display: "flex", fontSize: 18, color: "#CCCCCC", marginTop: 6 }}>{`${resumen.porImpartir} por impartir`}</div>
          )}
          <div style={{ display: "flex", ...etiqueta, color: K.a, fontSize: 14, marginTop: 30 }}>Programa</div>
          <div style={{ display: "flex", fontWeight: 700, fontSize: 20, marginTop: 4 }}>{`${insc.programa} · ${insc.instrumento}`}</div>
          {cobro && (
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", ...etiqueta, color: K.a, fontSize: 14, marginTop: 22 }}>Pago</div>
              <div style={{ display: "flex", fontWeight: 700, fontSize: 20, marginTop: 4 }}>
                {cobro.estado === "pagada" ? "Mensualidad pagada" : cobro.estado === "abono" ? "Mensualidad con abono" : "Mensualidad pendiente"}
              </div>
              {cobro.recibos.length > 0 && (
                <div style={{ display: "flex", fontWeight: 500, fontSize: 16, color: "#CCCCCC" }}>
                  {`Recibo ${cobro.recibos.map((r) => r.folio).join(", ")}`}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Tarjetas de clases */}
        <div style={{ flex: 1, padding: 30, display: "flex", flexWrap: "wrap", alignContent: "flex-start", gap: HUECO }}>
          {clases.length === 0
            ? <div style={{ display: "flex", fontSize: 22, color: "#555555" }}>Sin clases registradas en este período.</div>
            : clases.map((x, i) => <Tarjeta key={i} c={x} />)}
        </div>
      </div>

      <div style={{ height: PIE, background: K.c, color: K.a, display: "flex", alignItems: "center", justifyContent: "center", ...etiqueta, fontSize: 16 }}>
        {c.instagram || "VioliniStar · Academia de Música"}
      </div>
    </div>
  );
}
