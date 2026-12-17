/**
 * Plano de instalación (pedido de Magno): sobre la foto del plano del cliente se marcan los
 * equipos (cámaras, sensores, grabador…) y los recorridos de cable, para enviarle al cliente
 * lo que se va a montar. Se guarda como un anexo de imagen del documento (cotización,
 * requerimiento o reporte técnico) que sale al final del PDF, y el anexo conserva el dibujo
 * (`Anexo.plano`) para volver a editarlo.
 *
 * Coordenadas normalizadas (0–1 sobre el ancho y el alto de la foto): el dibujo no depende del
 * tamaño de la pantalla ni de la resolución de la imagen. Funciones puras (sin DOM):
 * tests/unit/plano.test.ts.
 */

/** Familias de la paleta (para agruparla en la barra del editor). */
export type FamiliaEquipo = "video" | "intrusion" | "acceso" | "red";

export interface TipoEquipo {
  clave: string;
  nombre: string;
  /** Prefijo de la etiqueta en el plano: C1, C2… */
  prefijo: string;
  familia: FamiliaEquipo;
  /** Color del marcador (contrasta sobre planos claros y oscuros con su borde blanco). */
  color: string;
  /** Forma del marcador en el plano. */
  forma: "circulo" | "cuadrado" | "rombo" | "triangulo";
  /** Ítem del catálogo de la cotización con el que se instala (para sugerir cantidades). */
  servicio?: string;
  /** Si el equipo apunta a algún lado (las cámaras): se dibuja su cono de visión. */
  conVision?: boolean;
}

export const TIPOS_EQUIPO: TipoEquipo[] = [
  { clave: "domo", nombre: "Cámara domo", prefijo: "C", familia: "video", color: "#2563eb", forma: "circulo", servicio: "Instalación de cámara IP", conVision: true },
  { clave: "bala", nombre: "Cámara bala", prefijo: "C", familia: "video", color: "#1d4ed8", forma: "circulo", servicio: "Instalación de cámara IP", conVision: true },
  { clave: "ptz", nombre: "Cámara PTZ", prefijo: "C", familia: "video", color: "#7c3aed", forma: "circulo", servicio: "Instalación de cámara IP", conVision: true },
  { clave: "grabador", nombre: "Grabador DVR/NVR", prefijo: "G", familia: "video", color: "#0f172a", forma: "cuadrado", servicio: "Configuración de NVR y acceso remoto" },
  { clave: "sensor", nombre: "Sensor de movimiento", prefijo: "S", familia: "intrusion", color: "#ea580c", forma: "triangulo" },
  { clave: "magnetico", nombre: "Contacto magnético", prefijo: "M", familia: "intrusion", color: "#d97706", forma: "triangulo" },
  { clave: "sirena", nombre: "Sirena", prefijo: "SR", familia: "intrusion", color: "#dc2626", forma: "rombo" },
  { clave: "panel", nombre: "Panel de alarma", prefijo: "PA", familia: "intrusion", color: "#991b1b", forma: "cuadrado" },
  { clave: "lector", nombre: "Lector / control de acceso", prefijo: "A", familia: "acceso", color: "#059669", forma: "rombo", servicio: "Instalación de control de acceso" },
  { clave: "switch", nombre: "Switch / gabinete", prefijo: "SW", familia: "red", color: "#475569", forma: "cuadrado" },
];

export const tipoEquipo = (clave: string) => TIPOS_EQUIPO.find((t) => t.clave === clave);

export interface TipoCable {
  clave: string;
  nombre: string;
  color: string;
  /** Línea punteada (para distinguirlo en impresión en blanco y negro). */
  punteado?: boolean;
  /** Ítem del catálogo de la cotización que se cobra por metro. */
  servicio?: string;
}

export const TIPOS_CABLE: TipoCable[] = [
  { clave: "utp", nombre: "Cable UTP", color: "#16a34a", servicio: "Cableado UTP categoría 6" },
  { clave: "coaxial", nombre: "Cable coaxial", color: "#ca8a04" },
  { clave: "alarma", nombre: "Cable de alarma", color: "#dc2626", punteado: true },
  { clave: "electrico", nombre: "Cable eléctrico", color: "#111827", punteado: true },
  { clave: "fibra", nombre: "Fibra óptica", color: "#db2777" },
];

export const tipoCable = (clave: string) => TIPOS_CABLE.find((t) => t.clave === clave);

export interface Punto {
  x: number;
  y: number;
}

export interface EquipoPlano extends Punto {
  id: string;
  tipo: string;
  /** Etiqueta visible (C1, S2…). Se asigna al colocarlo y no cambia al borrar otros. */
  etiqueta: string;
  /** Hacia dónde mira (grados, 0 = derecha, sentido horario). Solo cámaras. */
  angulo?: number;
  /** Nota corta opcional («Entrada principal»). */
  nota?: string;
}

/** Punto de un cable: si se tocó sobre un equipo queda amarrado a él y lo sigue al moverlo. */
export interface PuntoCable extends Punto {
  equipoId?: string;
}

export interface CablePlano {
  id: string;
  tipo: string;
  puntos: PuntoCable[];
}

export interface Plano {
  /** Foto del plano (data URL JPEG comprimida). */
  fondo: string;
  /** Tamaño de la foto en píxeles (para la proporción). */
  ancho: number;
  alto: number;
  equipos: EquipoPlano[];
  cables: CablePlano[];
  /**
   * Metros reales que mide el ancho del plano (opcional). Con él se estiman los metros de
   * cable; sin él la leyenda solo cuenta los tramos.
   */
  metrosAncho?: number;
  titulo?: string;
}

export const planoVacio = (fondo: string, ancho: number, alto: number): Plano => ({ fondo, ancho, alto, equipos: [], cables: [] });

const limitar = (v: number) => Math.min(1, Math.max(0, v));
export const enPlano = (p: Punto): Punto => ({ x: limitar(p.x), y: limitar(p.y) });

/** Mueve un equipo y, con él, los puntos de cable amarrados a él. */
export function moverEquipo(plano: Plano, id: string, p: Punto): Plano {
  const q = enPlano(p);
  return {
    ...plano,
    equipos: plano.equipos.map((e) => (e.id === id ? { ...e, x: q.x, y: q.y } : e)),
    cables: plano.cables.map((c) => (c.puntos.some((x) => x.equipoId === id) ? { ...c, puntos: c.puntos.map((x) => (x.equipoId === id ? { ...x, x: q.x, y: q.y } : x)) } : c)),
  };
}

/** Borra un equipo; los cables que llegaban a él quedan donde estaban (sueltos). */
export function borrarEquipo(plano: Plano, id: string): Plano {
  return {
    ...plano,
    equipos: plano.equipos.filter((e) => e.id !== id),
    cables: plano.cables.map((c) => (c.puntos.some((x) => x.equipoId === id) ? { ...c, puntos: c.puntos.map(({ equipoId, ...x }) => (equipoId === id ? x : { ...x, equipoId })) } : c)),
  };
}

/** Siguiente etiqueta libre del prefijo («C3» si ya están C1 y C2; reutiliza huecos al final, nunca repite). */
export function siguienteEtiqueta(prefijo: string, equipos: Pick<EquipoPlano, "etiqueta">[]): string {
  const usados = new Set(equipos.map((e) => e.etiqueta));
  let n = 1;
  while (usados.has(`${prefijo}${n}`)) n++;
  return `${prefijo}${n}`;
}

/** Longitud de un recorrido en metros (si se conoce la escala) sobre una foto de ancho×alto. */
export function metrosCable(c: Pick<CablePlano, "puntos">, plano: Pick<Plano, "ancho" | "alto" | "metrosAncho">): number | null {
  if (!plano.metrosAncho || plano.metrosAncho <= 0 || plano.ancho <= 0) return null;
  const escala = plano.metrosAncho; // metros por unidad de ancho normalizado
  const proporcion = plano.alto / plano.ancho;
  let m = 0;
  for (let i = 1; i < c.puntos.length; i++) {
    const dx = (c.puntos[i].x - c.puntos[i - 1].x) * escala;
    const dy = (c.puntos[i].y - c.puntos[i - 1].y) * escala * proporcion;
    m += Math.hypot(dx, dy);
  }
  return m;
}

export interface FilaLeyenda {
  clave: string;
  nombre: string;
  color: string;
  cantidad: number;
  /** Para cables: metros estimados (redondeados hacia arriba) si hay escala. */
  metros?: number;
  tipo: "equipo" | "cable";
}

/** Leyenda del plano: cuántos equipos de cada tipo y los tramos (y metros) de cada cable, en el orden de la paleta. */
export function leyenda(plano: Pick<Plano, "equipos" | "cables" | "ancho" | "alto" | "metrosAncho">): FilaLeyenda[] {
  const filas: FilaLeyenda[] = [];
  for (const t of TIPOS_EQUIPO) {
    const n = plano.equipos.filter((e) => e.tipo === t.clave).length;
    if (n) filas.push({ clave: t.clave, nombre: t.nombre, color: t.color, cantidad: n, tipo: "equipo" });
  }
  for (const t of TIPOS_CABLE) {
    const tramos = plano.cables.filter((c) => c.tipo === t.clave && c.puntos.length >= 2);
    if (!tramos.length) continue;
    const m = tramos.map((c) => metrosCable(c, plano));
    const metros = m.every((x) => x !== null) ? Math.ceil((m as number[]).reduce((a, b) => a + b, 0)) : undefined;
    filas.push({ clave: t.clave, nombre: t.nombre, color: t.color, cantidad: tramos.length, metros, tipo: "cable" });
  }
  return filas;
}

/** Texto corto de la leyenda («4 cámaras domo, 2 sensores, 35 m de UTP»), para el chat y los avisos. */
export function resumenPlano(plano: Pick<Plano, "equipos" | "cables" | "ancho" | "alto" | "metrosAncho">): string {
  const filas = leyenda(plano);
  if (!filas.length) return "Plano sin equipos ni cables";
  return filas
    .map((f) => (f.tipo === "equipo" ? `${f.cantidad} × ${f.nombre}` : f.metros !== undefined ? `${f.metros} m de ${f.nombre.toLowerCase().replace("cable utp", "UTP")}` : `${f.cantidad} tramo(s) de ${f.nombre.toLowerCase()}`))
    .join(", ");
}

/**
 * Cantidades que el plano sugiere para la cotización o el requerimiento: una línea por ítem del
 * catálogo (las cámaras de los tres tipos suman en «Instalación de cámara IP»; el UTP en metros
 * si hay escala).
 */
export function itemsSugeridos(plano: Pick<Plano, "equipos" | "cables" | "ancho" | "alto" | "metrosAncho">): { descripcion: string; cantidad: number }[] {
  const suma = new Map<string, number>();
  for (const e of plano.equipos) {
    const s = tipoEquipo(e.tipo)?.servicio;
    if (s) suma.set(s, (suma.get(s) ?? 0) + 1);
  }
  // El grabador se configura una vez por sitio, aunque haya varios en el plano
  const nvr = tipoEquipo("grabador")!.servicio!;
  if (suma.has(nvr)) suma.set(nvr, 1);
  for (const f of leyenda(plano)) {
    const s = f.tipo === "cable" ? tipoCable(f.clave)?.servicio : undefined;
    if (s && f.metros) suma.set(s, (suma.get(s) ?? 0) + f.metros);
  }
  return [...suma.entries()].map(([descripcion, cantidad]) => ({ descripcion, cantidad }));
}

/** Nombre del archivo del anexo: «Plano de instalación.jpg», «Plano de instalación 2.jpg»… sin repetir. */
export function nombrePlano(existentes: { nombre: string }[], base = "Plano de instalación"): string {
  const usados = new Set(existentes.map((a) => a.nombre.toLowerCase()));
  let n = 1;
  let nombre = `${base}.jpg`;
  while (usados.has(nombre.toLowerCase())) nombre = `${base} ${++n}.jpg`;
  return nombre;
}

/** Punto del cono de visión de una cámara (para dibujarlo): vértice y los dos extremos. */
export function conoVision(e: Pick<EquipoPlano, "x" | "y" | "angulo">, alcance: number, apertura = 60): [Punto, Punto, Punto] {
  const a = ((e.angulo ?? 0) * Math.PI) / 180;
  const m = ((apertura / 2) * Math.PI) / 180;
  return [
    { x: e.x, y: e.y },
    { x: e.x + Math.cos(a - m) * alcance, y: e.y + Math.sin(a - m) * alcance },
    { x: e.x + Math.cos(a + m) * alcance, y: e.y + Math.sin(a + m) * alcance },
  ];
}
