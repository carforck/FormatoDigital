/**
 * Dibujo del plano de instalación, compartido por el editor (SVG en pantalla) y la imagen que
 * se anexa al documento (canvas → JPEG con la leyenda al pie). Las medidas salen de una
 * «unidad»: en pantalla, las unidades del viewBox que ocupa 1 px (los marcadores se ven del
 * mismo tamaño con cualquier zoom); en la imagen, el ancho de la foto / 900 (se ve como el
 * editor a 900 px).
 */
import { leyenda, tipoCable, tipoEquipo, type EquipoPlano, type Plano, type Punto } from "@/nucleo/plano";

import { ICONOS_EQUIPO } from "./iconos";

export const medidas = (u: number) => ({
  radio: 15 * u,
  borde: 2.5 * u,
  letra: 11 * u,
  cable: 3.5 * u,
  alcance: 70 * u,
  asa: 7 * u,
  toque: 18 * u,
});

/** Ícono del equipo (trazo de 24×24) y cómo ubicarlo dentro del círculo de radio r centrado en (cx, cy). */
export function icono(tipo: string, cx: number, cy: number, r: number): { d: string; x: number; y: number; escala: number } {
  const lado = r * 1.3;
  return { d: ICONOS_EQUIPO[tipo] ?? "", x: cx - lado / 2, y: cy - lado / 2, escala: lado / 24 };
}

/** Pastilla de la etiqueta (C1, G1…): arriba a la derecha del marcador. */
export function pastilla(etiqueta: string, cx: number, cy: number, r: number, u: number) {
  const alto = 15 * u;
  const ancho = (etiqueta.length * 6.6 + 9) * u;
  return { x: cx + r * 0.55, y: cy - r - alto * 0.55, ancho, alto, letra: 10 * u };
}

/** Trazo SVG de la forma de un marcador centrada en (cx, cy). */
export function trazoForma(forma: string, cx: number, cy: number, r: number): string {
  switch (forma) {
    case "cuadrado":
      return `M${cx - r},${cy - r}h${2 * r}v${2 * r}h${-2 * r}Z`;
    case "rombo":
      return `M${cx},${cy - r * 1.25}L${cx + r * 1.25},${cy}L${cx},${cy + r * 1.25}L${cx - r * 1.25},${cy}Z`;
    case "triangulo":
      return `M${cx},${cy - r * 1.25}L${cx + r * 1.2},${cy + r * 0.9}L${cx - r * 1.2},${cy + r * 0.9}Z`;
    default:
      return `M${cx - r},${cy}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
  }
}

/** Puntos del cono de visión de una cámara en píxeles de la foto. */
export function cono(e: EquipoPlano, ancho: number, alto: number, alcance: number, apertura = 60): string {
  const cx = e.x * ancho;
  const cy = e.y * alto;
  const a = ((e.angulo ?? 0) * Math.PI) / 180;
  const m = ((apertura / 2) * Math.PI) / 180;
  const p1 = { x: cx + Math.cos(a - m) * alcance, y: cy + Math.sin(a - m) * alcance };
  const p2 = { x: cx + Math.cos(a + m) * alcance, y: cy + Math.sin(a + m) * alcance };
  return `M${cx},${cy}L${p1.x},${p1.y}A${alcance},${alcance} 0 0,1 ${p2.x},${p2.y}Z`;
}

/** Extremo del asa para girar una cámara (en la dirección en que mira). */
export function asaGiro(e: EquipoPlano, ancho: number, alto: number, alcance: number): Punto {
  const a = ((e.angulo ?? 0) * Math.PI) / 180;
  return { x: e.x * ancho + Math.cos(a) * alcance, y: e.y * alto + Math.sin(a) * alcance };
}

export const trazoCable = (puntos: Punto[], ancho: number, alto: number) => puntos.map((p, i) => `${i ? "L" : "M"}${p.x * ancho},${p.y * alto}`).join("");

function cargarImagen(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error("No se pudo abrir la imagen del plano"));
    i.src = src;
  });
}

/** Marcador en el canvas: círculo de color con borde blanco y el ícono del equipo en blanco. */
function dibujarMarcador(c: CanvasRenderingContext2D, tipo: string, color: string, cx: number, cy: number, r: number, borde: number) {
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = "#fff";
  c.lineWidth = borde;
  c.stroke();
  const ic = icono(tipo, cx, cy, r);
  if (!ic.d) return;
  c.save();
  c.translate(ic.x, ic.y);
  c.scale(ic.escala, ic.escala);
  c.strokeStyle = "#fff";
  c.lineWidth = 2.2;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.setLineDash([]);
  c.stroke(new Path2D(ic.d));
  c.restore();
}

/**
 * Imagen final del plano (JPEG): la foto con los cables, los conos de visión y los equipos
 * con su etiqueta, y debajo una franja con el título y la leyenda (cantidades y metros).
 */
export async function exportarPlano(plano: Plano, o: { titulo?: string; pie?: string; calidad?: number } = {}): Promise<string> {
  const img = await cargarImagen(plano.fondo);
  const W = plano.ancho;
  const H = plano.alto;
  const u = Math.max(W, H) / 900;
  const m = medidas(u);
  const filas = leyenda(plano);
  const columnas = W >= 1100 ? 3 : 2;
  const filaAlto = 26 * u;
  const bandaAlto = 52 * u + Math.max(1, Math.ceil(filas.length / columnas)) * filaAlto + 26 * u;

  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(W);
  lienzo.height = Math.round(H + bandaAlto);
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("El navegador no pudo preparar la imagen del plano");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.drawImage(img, 0, 0, W, H);

  // Cables (con borde blanco para que se lean sobre cualquier plano)
  c.lineJoin = "round";
  c.lineCap = "round";
  for (const cab of plano.cables) {
    const t = tipoCable(cab.tipo);
    if (!t || cab.puntos.length < 2) continue;
    const p = new Path2D(trazoCable(cab.puntos, W, H));
    c.setLineDash([]);
    c.strokeStyle = "rgba(255,255,255,0.85)";
    c.lineWidth = m.cable + 3 * u;
    c.stroke(p);
    c.setLineDash(t.punteado ? [10 * u, 7 * u] : []);
    c.strokeStyle = t.color;
    c.lineWidth = m.cable;
    c.stroke(p);
  }
  c.setLineDash([]);

  // Conos de visión
  for (const e of plano.equipos) {
    const t = tipoEquipo(e.tipo);
    if (!t?.conVision) continue;
    const p = new Path2D(cono(e, W, H, m.alcance));
    c.globalAlpha = 0.18;
    c.fillStyle = t.color;
    c.fill(p);
    c.globalAlpha = 0.6;
    c.strokeStyle = t.color;
    c.lineWidth = 1.2 * u;
    c.stroke(p);
    c.globalAlpha = 1;
  }

  // Equipos: círculo del color del tipo con su ícono en blanco y la etiqueta en una pastilla
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const e of plano.equipos) {
    const t = tipoEquipo(e.tipo);
    if (!t) continue;
    const cx = e.x * W;
    const cy = e.y * H;
    dibujarMarcador(c, e.tipo, t.color, cx, cy, m.radio, m.borde);
    const pl = pastilla(e.etiqueta, cx, cy, m.radio, u);
    c.fillStyle = "#0f172a";
    c.beginPath();
    c.roundRect(pl.x, pl.y, pl.ancho, pl.alto, pl.alto / 2);
    c.fill();
    c.strokeStyle = "#fff";
    c.lineWidth = 1.5 * u;
    c.stroke();
    c.fillStyle = "#fff";
    c.font = `700 ${pl.letra}px system-ui, sans-serif`;
    c.fillText(e.etiqueta, pl.x + pl.ancho / 2, pl.y + pl.alto / 2 + 0.5 * u);
    if (e.nota) {
      c.font = `600 ${m.letra}px system-ui, sans-serif`;
      const ancho = c.measureText(e.nota).width + 10 * u;
      const y = cy + m.radio + 12 * u;
      c.fillStyle = "rgba(15,23,42,0.85)";
      c.fillRect(cx - ancho / 2, y - 9 * u, ancho, 18 * u);
      c.fillStyle = "#fff";
      c.fillText(e.nota, cx, y);
    }
  }

  // Franja de la leyenda
  const y0 = H;
  c.fillStyle = "#fff";
  c.fillRect(0, y0, W, bandaAlto);
  c.fillStyle = "#e2e8f0";
  c.fillRect(0, y0, W, 1.5 * u);
  c.textAlign = "left";
  c.fillStyle = "#0f172a";
  c.font = `700 ${15 * u}px system-ui, sans-serif`;
  c.fillText(o.titulo || "Plano de instalación", 18 * u, y0 + 24 * u);
  const colAncho = (W - 36 * u) / columnas;
  if (!filas.length) {
    c.fillStyle = "#64748b";
    c.font = `${12 * u}px system-ui, sans-serif`;
    c.fillText("Sin equipos ni cables marcados.", 18 * u, y0 + 52 * u);
  }
  filas.forEach((f, i) => {
    const x = 18 * u + (i % columnas) * colAncho;
    const y = y0 + 52 * u + Math.floor(i / columnas) * filaAlto;
    if (f.tipo === "equipo") {
      const t = tipoEquipo(f.clave)!;
      dibujarMarcador(c, t.clave, t.color, x + 9 * u, y, 9 * u, 1.2 * u);
    } else {
      const t = tipoCable(f.clave)!;
      c.strokeStyle = t.color;
      c.lineWidth = 3.5 * u;
      c.setLineDash(t.punteado ? [6 * u, 4 * u] : []);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 18 * u, y);
      c.stroke();
      c.setLineDash([]);
    }
    c.fillStyle = "#1e293b";
    c.font = `${12.5 * u}px system-ui, sans-serif`;
    const cantidad = f.tipo === "equipo" ? `× ${f.cantidad}` : f.metros !== undefined ? `≈ ${f.metros} m` : `${f.cantidad} tramo${f.cantidad === 1 ? "" : "s"}`;
    c.fillText(`${f.nombre}  ${cantidad}`, x + 26 * u, y);
  });
  c.fillStyle = "#94a3b8";
  c.font = `${10.5 * u}px system-ui, sans-serif`;
  c.fillText(o.pie || "Plano de referencia: ubicaciones y recorridos aproximados.", 18 * u, lienzo.height - 13 * u);

  return lienzo.toDataURL("image/jpeg", o.calidad ?? 0.85);
}
