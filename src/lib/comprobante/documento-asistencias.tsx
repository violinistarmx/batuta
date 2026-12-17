/**
 * Comprobante de asistencias de un período en PDF: la misma identidad del comprobante de pago
 * (carta, naranja y amarillo, Barlow) con la lista de clases del mes del programa, su asistencia
 * y el estado de la mensualidad. Reutiliza las tipografías ya registradas en `documento.tsx`.
 */

import { ClipPath, Defs, Document, G, Page, Polygon, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

import type { ComprobanteAsistencias } from "@/lib/datos/comprobante-asistencias";
import { MESES } from "@/lib/datos/comprobante";
import { fechaCorta } from "@/lib/dominio/comprobante";
import { pesosExactos } from "@/lib/formato";
import { K, p, rectanguloGirado } from "./documento";

const ESTADO: Record<string, string> = {
  programada: "Por impartir", asistio: "Asistió", falta: "Falta", falta_justificada: "Falta justificada",
  cancelada: "Cancelada", reprogramada: "Reprogramada",
};

const s = StyleSheet.create({
  pagina: { fontFamily: "Barlow", fontSize: p(14), color: K.carbon, backgroundColor: K.blanco, paddingBottom: p(150) },
  marco: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: p(14), borderColor: K.amarillo },
  cabeza: { marginTop: p(14), marginHorizontal: p(14), height: p(190), position: "relative" },
  etiqueta: {
    position: "absolute", left: p(42), top: p(26), backgroundColor: K.carbon, color: K.blanco,
    fontWeight: 700, fontSize: p(11), letterSpacing: p(2.6), textTransform: "uppercase",
    paddingVertical: p(6), paddingHorizontal: p(12),
  },
  titulo: {
    position: "absolute", left: p(42), top: p(65), fontFamily: "Barlow Condensed", fontWeight: 800,
    fontSize: p(44), lineHeight: 0.95, color: K.blanco, textTransform: "uppercase",
  },
  periodoCaja: { position: "absolute", right: p(42), top: p(26), alignItems: "flex-end" },
  periodoEtiqueta: {
    backgroundColor: K.carbon, color: K.amarillo, fontWeight: 700, fontSize: p(11), letterSpacing: p(2.6),
    paddingVertical: p(6), paddingHorizontal: p(14), textTransform: "uppercase",
  },
  periodoValor: { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: p(26), marginTop: p(8) },
  datos: { marginTop: p(12), marginHorizontal: p(56) },
  fila: { flexDirection: "row", paddingVertical: p(7), borderBottomWidth: 0.75, borderBottomColor: K.linea },
  filaPrimera: { borderTopWidth: p(3), borderTopColor: K.naranja },
  etiquetaDato: { fontWeight: 700, fontSize: p(10.5), letterSpacing: p(2.2), textTransform: "uppercase", color: K.cafe, width: p(90), paddingTop: 1.5 },
  valor: { fontWeight: 600, fontSize: p(13.5) },
  resumen: { flexDirection: "row", marginTop: p(14), marginHorizontal: p(56) },
  caja: { flex: 1, backgroundColor: K.gris, borderLeftWidth: p(5), borderLeftColor: K.amarillo, paddingVertical: p(7), paddingHorizontal: p(10), marginRight: p(8) },
  cajaNum: { fontFamily: "Barlow Condensed", fontWeight: 800, fontSize: p(26), lineHeight: 1 },
  cajaTxt: { fontWeight: 700, fontSize: p(9), letterSpacing: p(1.6), textTransform: "uppercase", color: K.cafe, marginTop: 2 },
  tabla: { marginTop: p(14), marginHorizontal: p(56) },
  th: {
    flexDirection: "row", backgroundColor: K.carbon, color: K.blanco, paddingVertical: p(9), paddingHorizontal: p(12),
    borderBottomWidth: p(4), borderBottomColor: K.amarillo, fontWeight: 700, fontSize: p(10), letterSpacing: p(2), textTransform: "uppercase",
  },
  tr: { flexDirection: "row", paddingVertical: p(8), paddingHorizontal: p(12), borderBottomWidth: 0.75, borderBottomColor: K.linea, alignItems: "center" },
  cNum: { width: p(56) },
  cFecha: { flex: 1 },
  cHora: { width: p(96) },
  cEstado: { width: p(128), textAlign: "right" },
  pago: { marginTop: p(12), marginHorizontal: p(56), backgroundColor: K.naranja, borderLeftWidth: p(8), borderLeftColor: K.carbon, paddingVertical: p(9), paddingHorizontal: p(14), flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cierre: { position: "absolute", left: p(14), right: p(14), bottom: p(14) },
  mision: { textAlign: "center", fontFamily: "Barlow Condensed", fontWeight: 700, fontSize: p(20), color: K.naranja, letterSpacing: p(0.5), paddingTop: p(8), paddingBottom: p(6) },
  barra: {
    backgroundColor: K.carbon, color: K.amarillo, flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingVertical: p(6), paddingHorizontal: p(28), fontWeight: 600, fontSize: p(11), letterSpacing: p(1.3), textTransform: "uppercase",
  },
  emitido: { textAlign: "center", fontSize: p(10), color: "#555555", paddingTop: p(8), paddingBottom: p(10) },
  nota: { marginTop: p(10), marginHorizontal: p(56), fontSize: p(9.4), color: "#444444", lineHeight: 1.4 },
});

const Caja = ({ n, t }: { n: number; t: string }) => (
  <View style={s.caja}><Text style={s.cajaNum}>{n}</Text><Text style={s.cajaTxt}>{t}</Text></View>
);

export function ComprobanteAsistenciasPdf({ c }: { c: ComprobanteAsistencias }) {
  const { insc, periodo, clases, cfg, resumen, cobro, tutor, instagram } = c;
  const [ae = 0, me = 1, de = 1] = c.emisionIso.split("-").map(Number);
  const pagoTexto = !cobro ? null
    : cobro.estado === "pagada" ? "Mensualidad pagada"
    : cobro.estado === "abono" ? `Abono ${pesosExactos(cobro.aplicadoCentavos)} de ${pesosExactos(cobro.montoCentavos)}`
    : "Mensualidad pendiente de pago";

  return (
    <Document title={`Comprobante de asistencias · ${insc.alumno} · Período ${periodo.numero}`}
      author="Academia de Música VioliniStar" subject="Comprobante de asistencias">
      <Page size="LETTER" style={s.pagina} wrap>
        <View style={s.marco} fixed />
        <View style={s.cabeza}>
          <Svg width={p(788)} height={p(190)} viewBox="0 0 788 190" style={{ position: "absolute", top: 0, left: 0 }}>
            <Defs><ClipPath id="cab"><Rect x={0} y={0} width={788} height={190} /></ClipPath></Defs>
            <G clipPath="url(#cab)">
              <Rect x={0} y={0} width={788} height={190} fill={K.naranja} />
              <Polygon points={rectanguloGirado(693, 90, 330, 330, 30)} fill={K.amarillo} />
              <Polygon points={rectanguloGirado(447, 110, 46, 440, 30)} fill={K.carbon} />
            </G>
          </Svg>
          <Text style={s.etiqueta}>VioliniStar · Academia de Música</Text>
          <Text style={s.titulo}>{"Comprobante\nde asistencias"}</Text>
          <View style={s.periodoCaja}>
            <Text style={s.periodoEtiqueta}>Período {periodo.numero}</Text>
            <Text style={s.periodoValor}>{fechaCorta(periodo.iniciaEl)}</Text>
            <Text style={[s.periodoValor, { marginTop: 0, fontSize: p(18) }]}>al {fechaCorta(periodo.terminaEl)}</Text>
          </View>
        </View>

        <View style={s.datos}>
          <View style={[s.fila, s.filaPrimera]}>
            <Text style={s.etiquetaDato}>Alumno</Text>
            <Text style={[s.valor, { flex: 1 }]}>{insc.alumno} · {insc.alumnoCodigo}</Text>
          </View>
          {tutor && <View style={s.fila}><Text style={s.etiquetaDato}>Tutor</Text><Text style={[s.valor, { flex: 1 }]}>{tutor}</Text></View>}
          <View style={s.fila}>
            <Text style={s.etiquetaDato}>Programa</Text>
            <Text style={[s.valor, { flex: 1 }]}>{insc.programa} · {insc.instrumento}</Text>
          </View>
          <View style={s.fila}>
            <Text style={s.etiquetaDato}>Docente</Text>
            <Text style={[s.valor, { flex: 1 }]}>{insc.docente}</Text>
          </View>
        </View>

        <View style={s.resumen} wrap={false}>
          <Caja n={resumen.contratadas} t="Contratadas" />
          <Caja n={resumen.asistio} t="Asistió" />
          <Caja n={resumen.faltas} t="Faltas" />
          <Caja n={resumen.canceladas} t="Canceladas" />
          <View style={[s.caja, { marginRight: 0 }]}><Text style={s.cajaNum}>{resumen.porImpartir}</Text><Text style={s.cajaTxt}>Por impartir</Text></View>
        </View>

        <View style={s.tabla}>
          <View style={s.th} wrap={false}>
            <Text style={s.cNum}>Clase</Text><Text style={s.cFecha}>Fecha</Text>
            <Text style={s.cHora}>Horario</Text><Text style={s.cEstado}>Asistencia</Text>
          </View>
          {clases.length === 0 && (
            <View style={s.tr}><Text style={{ fontSize: p(12) }}>Sin clases registradas en este período.</Text></View>
          )}
          {clases.map((x, i) => (
            <View key={i} style={s.tr} wrap={false}>
              <Text style={[s.cNum, { fontWeight: 700, fontSize: p(12) }]}>{x.reposicion ? "Repos." : (x.numero ?? "—")}</Text>
              <Text style={[s.cFecha, { fontSize: p(12.5) }]}>{x.fecha}</Text>
              <Text style={[s.cHora, { fontSize: p(12.5) }]}>{x.horario}</Text>
              <Text style={[s.cEstado, { fontWeight: 700, fontSize: p(12) }]}>
                {ESTADO[x.estado] ?? x.estado}{x.retardoMinutos > 0 ? ` · retardo ${x.retardoMinutos} min` : ""}
              </Text>
            </View>
          ))}
        </View>

        {pagoTexto && cobro && (
          <View style={s.pago} wrap={false}>
            <Text style={{ fontWeight: 700, fontSize: p(13) }}>{pagoTexto}</Text>
            <Text style={{ fontWeight: 700, fontSize: p(13) }}>
              {cobro.recibos.length > 0 ? `Recibo${cobro.recibos.length > 1 ? "s" : ""} ${cobro.recibos.map((r) => r.folio).join(", ")}` : pesosExactos(cobro.montoCentavos)}
            </Text>
          </View>
        )}

        <Text style={s.nota}>
          Las clases canceladas o reprogramadas no se cuentan en la numeración del período. Este documento es un
          comprobante de asistencias y no es un comprobante fiscal digital (CFDI).
        </Text>

        <View style={s.cierre} fixed>
          <Text style={s.mision}>{cfg.academia_lema}</Text>
          <View style={s.barra}>
            <Text>{cfg.academia_telefono}</Text>
            <Text style={{ flex: 1, textAlign: "center", paddingHorizontal: p(10) }}>{cfg.academia_domicilio}</Text>
            <Text>{instagram}</Text>
          </View>
          <Text style={s.emitido}>
            Emitido el {de} de {MESES[me - 1]} de {ae} · Academia de Música VioliniStar
          </Text>
        </View>
      </Page>
    </Document>
  );
}
