/**
 * Cambios del espacio de la empresa como PARCHE por elemento (no el JSON completo).
 *
 * La base (supabase/migrations/0016_espacio_seguro.sql, `guardar_espacio`) solo acepta
 * parches y valida cada elemento según el rol; `espacio_aplicar` los aplica igual que
 * `aplicarCambios` de aquí. Con el parche también se fusiona sin perder trabajo (C3):
 * si otro equipo guardó antes, `rebasar` vuelve a aplicar lo local sobre lo más
 * reciente; solo choca un elemento que cambió en los dos lados (gana el servidor y lo
 * local se devuelve en `conflictos` para dejarlo aparte y avisar).
 *
 * Formato:
 *   colecciones: { documentos: { poner: [doc…], quitar: [id…] }, … }  (enlaces por `token`)
 *   config:      claves de la configuración que cambiaron (null = se quitó)
 *   opciones:    «＋ Agregar otro» como agregar / quitar por clave (se fusionan sin choque)
 *   consecutivos: series que subieron (solo suben)
 * Lo nuevo va al principio de la lista (usuarios y clientes, al final), como en la app.
 *
 * Funciones puras: tests/unit/cambios.test.ts.
 */

import { serieConsecutivo } from "@/nucleo/variantes";
import type { TipoDoc } from "@/nucleo/tipos";

export const COLECCIONES = ["usuarios", "clientes", "documentos", "notificaciones", "auditoria", "cuentas", "proyectos", "equipos", "enlaces"] as const;
export type Coleccion = (typeof COLECCIONES)[number];

type Item = Record<string, unknown>;
/** Estado compartido (sin el usuario de la sesión), tal como se guarda en `espacios`. */
export type EstadoCompartido = Record<string, unknown>;

export interface CambiosColeccion {
  poner?: Item[];
  quitar?: string[];
}
export interface Cambios {
  colecciones?: Partial<Record<Coleccion, CambiosColeccion>>;
  config?: Record<string, unknown>;
  opciones?: { agregar?: Record<string, string[]>; quitar?: Record<string, string[]> };
  consecutivos?: Record<string, number>;
}

/** Elemento local que no se pudo fusionar porque otra persona cambió el mismo elemento. */
export interface Conflicto {
  coleccion: Coleccion | "config";
  id: string;
  /** Lo local (null si lo local era quitarlo). */
  local: unknown;
}

const clave = (col: Coleccion) => (col === "enlaces" ? "token" : "id");
const alFinal = (col: Coleccion) => col === "usuarios" || col === "clientes";

/** JSON con las claves ordenadas: para comparar sin importar el orden de las propiedades. */
export function canonico(v: unknown): string {
  if (v === undefined) return "null";
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canonico(x))).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
    .join(",")}}`;
}
export const iguales = (a: unknown, b: unknown) => a === b || canonico(a) === canonico(b);

const lista = (e: EstadoCompartido, col: Coleccion): Item[] => (Array.isArray(e[col]) ? (e[col] as Item[]) : []);
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const porId = (items: Item[], k: string) => new Map(items.map((x) => [String(x[k]), x]));

/** Parche sin nada que enviar. */
export function vacio(c: Cambios): boolean {
  const cols = Object.values(c.colecciones ?? {}).some((x) => (x?.poner?.length ?? 0) + (x?.quitar?.length ?? 0) > 0);
  const opciones = [c.opciones?.agregar, c.opciones?.quitar].some((o) => Object.values(o ?? {}).some((v) => v.length > 0));
  return !cols && !opciones && !Object.keys(c.config ?? {}).length && !Object.keys(c.consecutivos ?? {}).length;
}

/** Lo que cambió de `base` (lo último confirmado por el servidor) a `local`. */
export function calcularCambios(base: EstadoCompartido, local: EstadoCompartido): Cambios {
  const r: Cambios = {};
  for (const col of COLECCIONES) {
    const k = clave(col);
    const b = lista(base, col);
    const l = lista(local, col);
    if (b === l) continue;
    const mb = porId(b, k);
    const ml = porId(l, k);
    const poner = l.filter((x) => {
      const y = mb.get(String(x[k]));
      return !y || !iguales(x, y);
    });
    const quitar = b.map((x) => String(x[k])).filter((id) => !ml.has(id));
    if (poner.length || quitar.length) (r.colecciones ??= {})[col] = { ...(poner.length ? { poner } : {}), ...(quitar.length ? { quitar } : {}) };
  }
  // Configuración por clave; las opciones «＋ Agregar otro» como altas y bajas
  const cb = objeto(base.config);
  const cl = objeto(local.config);
  for (const k of new Set([...Object.keys(cb), ...Object.keys(cl)])) {
    if (k === "opcionesPropias" || iguales(cb[k], cl[k])) continue;
    (r.config ??= {})[k] = cl[k] === undefined ? null : cl[k];
  }
  const ob = objeto(cb.opcionesPropias) as Record<string, string[]>;
  const ol = objeto(cl.opcionesPropias) as Record<string, string[]>;
  for (const k of new Set([...Object.keys(ob), ...Object.keys(ol)])) {
    const antes = ob[k] ?? [];
    const ahora = ol[k] ?? [];
    const agregar = ahora.filter((v) => !antes.includes(v));
    const quitar = antes.filter((v) => !ahora.includes(v));
    if (agregar.length) ((r.opciones ??= {}).agregar ??= {})[k] = agregar;
    if (quitar.length) ((r.opciones ??= {}).quitar ??= {})[k] = quitar;
  }
  const nb = objeto(base.consecutivos) as Record<string, number>;
  const nl = objeto(local.consecutivos) as Record<string, number>;
  for (const [k, v] of Object.entries(nl)) if (typeof v === "number" && v > (nb[k] ?? 0)) (r.consecutivos ??= {})[k] = v;
  return r;
}

/** Aplica un parche sobre un estado (mismo resultado que `espacio_aplicar` para la administración). */
export function aplicarCambios(estado: EstadoCompartido, c: Cambios): EstadoCompartido {
  const r: EstadoCompartido = { ...estado };
  for (const col of COLECCIONES) {
    const cc = c.colecciones?.[col];
    if (!cc) continue;
    const k = clave(col);
    let l = lista(r, col);
    const nuevos: Item[] = [];
    for (const item of cc.poner ?? []) {
      const id = String(item[k]);
      if (l.some((x) => String(x[k]) === id)) l = l.map((x) => (String(x[k]) === id ? item : x));
      else nuevos.push(item);
    }
    const quitar = new Set(cc.quitar ?? []);
    if (quitar.size) l = l.filter((x) => !quitar.has(String(x[k])));
    r[col] = alFinal(col) ? [...l, ...nuevos] : [...nuevos, ...l];
  }
  if (c.config || c.opciones) {
    const cfg: Record<string, unknown> = { ...objeto(r.config) };
    for (const [k, v] of Object.entries(c.config ?? {})) {
      if (v === null) delete cfg[k];
      else cfg[k] = v;
    }
    if (c.opciones) {
      const ops: Record<string, string[]> = { ...(objeto(cfg.opcionesPropias) as Record<string, string[]>) };
      for (const [k, vs] of Object.entries(c.opciones.agregar ?? {})) ops[k] = [...(ops[k] ?? []), ...vs.filter((v, i) => !(ops[k] ?? []).includes(v) && vs.indexOf(v) === i)];
      for (const [k, vs] of Object.entries(c.opciones.quitar ?? {})) if (ops[k]) ops[k] = ops[k].filter((v) => !vs.includes(v));
      cfg.opcionesPropias = ops;
    }
    r.config = cfg;
  }
  if (c.consecutivos) {
    const n: Record<string, number> = { ...(objeto(r.consecutivos) as Record<string, number>) };
    for (const [k, v] of Object.entries(c.consecutivos)) if (typeof v === "number" && !(v <= (n[k] ?? -Infinity))) n[k] = v;
    r.consecutivos = n;
  }
  return r;
}

/**
 * Vuelve a aplicar lo local (`cambios`, calculados sobre `base`) encima de lo más reciente del
 * servidor (`remoto`). Un elemento se aplica si en el servidor sigue como estaba en `base` (o si
 * es nuevo); si otra persona lo cambió (o ya lo quitó), gana el servidor y lo local va a
 * `conflictos`. Las opciones y los consecutivos se fusionan sin choque. Los documentos,
 * proyectos y cuentas NUEVOS cuyo código ya usó otra persona toman el siguiente consecutivo.
 */
export function rebasar(base: EstadoCompartido, cambios: Cambios, remoto: EstadoCompartido): { estado: EstadoCompartido; cambios: Cambios; conflictos: Conflicto[] } {
  const conflictos: Conflicto[] = [];
  const r: Cambios = { ...(cambios.opciones ? { opciones: cambios.opciones } : {}), ...(cambios.consecutivos ? { consecutivos: cambios.consecutivos } : {}) };
  for (const col of COLECCIONES) {
    const cc = cambios.colecciones?.[col];
    if (!cc) continue;
    const k = clave(col);
    const mb = porId(lista(base, col), k);
    const mr = porId(lista(remoto, col), k);
    const poner: Item[] = [];
    const quitar: string[] = [];
    for (const item of cc.poner ?? []) {
      const id = String(item[k]);
      const antes = mb.get(id);
      const ahora = mr.get(id);
      if (ahora && iguales(ahora, item)) continue; // ya está igual
      if (antes ? ahora && iguales(antes, ahora) : !ahora) poner.push(item);
      else conflictos.push({ coleccion: col, id, local: item });
    }
    for (const id of cc.quitar ?? []) {
      const antes = mb.get(id);
      const ahora = mr.get(id);
      if (!ahora) continue; // ya no está
      if (antes && iguales(antes, ahora)) quitar.push(id);
      else conflictos.push({ coleccion: col, id, local: null });
    }
    if (poner.length || quitar.length) (r.colecciones ??= {})[col] = { ...(poner.length ? { poner } : {}), ...(quitar.length ? { quitar } : {}) };
  }
  const cb = objeto(base.config);
  const cr = objeto(remoto.config);
  for (const [k, v] of Object.entries(cambios.config ?? {})) {
    if (iguales(cr[k] ?? null, v)) continue;
    if (iguales(cb[k] ?? null, cr[k] ?? null)) (r.config ??= {})[k] = v;
    else conflictos.push({ coleccion: "config", id: k, local: v });
  }
  const renumerado = renumerar(remoto, r);
  return { estado: aplicarCambios(remoto, renumerado), cambios: renumerado, conflictos };
}

/** Código con otro consecutivo: «RT-004-26» → «RT-007-26». */
export function conConsecutivo(codigo: string, n: number): string {
  return /-\d+-\d{2}$/.test(codigo) ? codigo.replace(/-\d+-(\d{2})$/, `-${String(n).padStart(3, "0")}-$1`) : codigo;
}

/** Serie de consecutivos de un elemento nuevo (documento, proyecto o cuenta de cobro). */
function serieDe(col: Coleccion, x: Item): string | null {
  const anio = String(x.creado ?? "").slice(0, 4);
  if (!/^\d{4}$/.test(anio)) return null;
  if (col === "documentos") return serieConsecutivo(x.tipo as TipoDoc, x.variante as string | undefined, anio);
  if (col === "proyectos") return `proyecto-${anio}`;
  if (col === "cuentas") return `cobro-${anio}`;
  return null;
}

/**
 * Los elementos nuevos del parche cuyo código ya existe en el servidor (otra persona tomó el
 * mismo consecutivo mientras tanto) pasan al siguiente libre de su serie, y la serie sube.
 */
function renumerar(remoto: EstadoCompartido, c: Cambios): Cambios {
  const n: Record<string, number> = { ...(objeto(remoto.consecutivos) as Record<string, number>), ...(c.consecutivos ?? {}) };
  for (const [k, v] of Object.entries(objeto(remoto.consecutivos) as Record<string, number>)) n[k] = Math.max(n[k] ?? 0, v);
  let cambio = false;
  const colecciones = { ...c.colecciones };
  for (const col of ["documentos", "proyectos", "cuentas"] as const) {
    const cc = colecciones[col];
    if (!cc?.poner?.length) continue;
    const usados = new Set(lista(remoto, col).map((x) => String(x.codigo ?? "")));
    const ids = new Set(lista(remoto, col).map((x) => String(x.id)));
    const poner = cc.poner.map((x) => {
      const serie = serieDe(col, x);
      if (ids.has(String(x.id)) || !serie || typeof x.codigo !== "string" || !usados.has(x.codigo)) return x;
      // El siguiente libre de la serie (por si el contador quedó atrás de lo ya emitido)
      let k = Math.max(n[serie] ?? 0, Number(x.consecutivo) || 0) + 1;
      while (usados.has(conConsecutivo(x.codigo, k))) k++;
      n[serie] = k;
      cambio = true;
      const nuevo = { ...x, consecutivo: k, codigo: conConsecutivo(x.codigo, k) };
      usados.add(nuevo.codigo);
      return nuevo;
    });
    colecciones[col] = { ...cc, poner };
  }
  if (!cambio) return c;
  const base = objeto(remoto.consecutivos) as Record<string, number>;
  const consecutivos = Object.fromEntries(Object.entries(n).filter(([k, v]) => v > (base[k] ?? 0)));
  return { ...c, colecciones, ...(Object.keys(consecutivos).length ? { consecutivos } : {}) };
}
