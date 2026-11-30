"use client";

/**
 * Modo empresa (fase 1): acceso con usuario y contraseña de Supabase Auth y
 * estado de la app por organización en `public.espacios`. Desde 0016
 * (supabase/migrations/0016_espacio_seguro.sql) la tabla no se toca directamente:
 *   - `leerEspacio` llama a `leer_espacio`, que devuelve el estado FILTRADO por rol
 *     (sin lo comercial ni la auditoría para técnico y supervisor; el técnico solo ve
 *     sus documentos; las claves del acta solo para quien puede verlas).
 *   - `guardarEspacio` envía un PARCHE por elemento (`./cambios.ts`) a `guardar_espacio`,
 *     que valida cada cambio según el rol y devuelve lo que rechazó.
 * Quien orquesta la carga, el guardado y la sincronización es `DemoProvider`.
 *
 * Concurrencia optimista: cada guardado envía la versión que leyó; si otro equipo guardó
 * antes, responde "conflicto" y el proveedor REBASA su parche sobre lo más reciente
 * (`rebasar` de ./cambios.ts): no se descarta lo local; solo un elemento que cambió en los
 * dos lados queda aparte (`fd-empresa-conflicto`) con aviso.
 *
 * Sin conexión (app instalable, ver README «App instalable y sin conexión»): tras cada
 * carga o guardado exitoso quedan en este equipo la sesión (`fd-empresa-sesion`), la última
 * copia confirmada del espacio (`fd-empresa-respaldo`) y, aparte, su versión y el parche
 * pendiente (`fd-empresa-copia`). Si al abrir no hay red, se trabaja con esa copia más el
 * parche y se sincroniza al volver la conexión. Al cerrar sesión todo esto se borra del
 * equipo (`limpiarDatosEmpresa`); la demo no se toca.
 */

import type { Rol, Usuario } from "@/nucleo/tipos";

import type { Cambios } from "./cambios";
import { supabase } from "./supabase";

/** «demo»: datos ficticios en localStorage · «empresa»: espacio real en Supabase. */
export type Modo = "demo" | "empresa";
const KEY_MODO = "fd-modo";

/** Modo elegido en /acceso; se recuerda en el navegador. */
export function leerModo(): Modo {
  try {
    return localStorage.getItem(KEY_MODO) === "empresa" ? "empresa" : "demo";
  } catch {
    return "demo";
  }
}

/** Recuerda el modo para la próxima visita. */
export function guardarModo(m: Modo) {
  try {
    localStorage.setItem(KEY_MODO, m);
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
}

/** Sesión del modo empresa: la organización y el usuario (con su rol) salen de `miembros` y `perfiles`. */
export interface Sesion {
  organizacionId: string;
  organizacion: string;
  usuario: Usuario;
}

/** Fila de `espacios`: el estado completo de la app (JSON) y su versión. */
export interface Espacio {
  estado: Record<string, unknown>;
  version: number;
}

/** Resultado de guardar: la versión nueva y lo que la base no aceptó para el rol (p. ej. «documentos:d-1»). */
export interface Guardado {
  version: number;
  rechazados: string[];
}

/** No se pudo confirmar la sesión por falta de red (distinto de «no hay sesión»). */
export const SIN_CONEXION = "sin-conexion" as const;

/** El navegador sabe que no hay red. */
const sinRed = () => typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * Sesión activa con su organización y rol (primera membresía activa del equipo interno).
 * null: no hay sesión o ya no tiene acceso. SIN_CONEXION: no se pudo consultar (sin red o
 * servidor caído); el proveedor usa entonces la sesión guardada en este equipo.
 */
export async function sesionActual(): Promise<Sesion | null | typeof SIN_CONEXION> {
  const sb = supabase();
  if (!sb) return null;
  if (sinRed()) return SIN_CONEXION;
  const { data, error: errorSesion } = await sb.auth.getSession();
  const user = data.session?.user;
  // Un token vencido que no se pudo renovar por falta de red no es «sin sesión»
  if (!user) return errorSesion && (errorSesion.status === 0 || errorSesion.name === "AuthRetryableFetchError") ? SIN_CONEXION : null;
  const { data: miembros, error } = await sb
    .from("miembros")
    .select("organizacion_id, rol, cargo, activo, organizaciones(nombre)")
    .eq("usuario_id", user.id)
    .eq("activo", true)
    .neq("rol", "cliente");
  if (error) return SIN_CONEXION;
  if (!miembros?.length) return null;
  const m = miembros[0] as unknown as { organizacion_id: string; rol: Rol; cargo: string; organizaciones: { nombre: string } | null };
  const { data: perfil } = await sb.from("perfiles").select("nombre, cedula").eq("id", user.id).maybeSingle();
  const sesion: Sesion = {
    organizacionId: m.organizacion_id,
    organizacion: m.organizaciones?.nombre ?? "",
    usuario: {
      id: user.id,
      nombre: perfil?.nombre || user.email || "Usuario",
      cargo: m.cargo,
      rol: m.rol,
      email: user.email ?? "",
      cedula: perfil?.cedula || undefined,
      activo: true,
    },
  };
  guardarLocal(KEY_SESION, JSON.stringify(sesion));
  return sesion;
}

/** Dominio de los usuarios internos sin correo propio: «admin» entra como admin@sotecse.com. */
const DOMINIO_USUARIOS = "sotecse.com";
const aCorreo = (usuario: string) => {
  const u = usuario.trim().toLowerCase();
  return u.includes("@") ? u : `${u}@${DOMINIO_USUARIOS}`;
};

/**
 * Inicia sesión con usuario o correo y contraseña. Un usuario sin «@» se completa
 * con el dominio de la empresa. Devuelve null si entró o el mensaje de error
 * para mostrar; si la cuenta no tiene rol interno activo, cierra la sesión.
 */
export async function iniciarSesion(correo: string, clave: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return "El acceso de la empresa no está configurado en este despliegue.";
  const { error } = await sb.auth.signInWithPassword({ email: aCorreo(correo), password: clave });
  if (error) return error.message === "Invalid login credentials" ? "Usuario o contraseña incorrectos." : "No se pudo iniciar sesión. Intenta de nuevo.";
  const ses = await sesionActual();
  if (ses === SIN_CONEXION) return "No se pudo verificar tu acceso. Revisa la conexión e intenta de nuevo.";
  if (!ses) {
    await sb.auth.signOut();
    return "Tu usuario no tiene acceso al espacio de la empresa. Pide al administrador que te asigne un rol.";
  }
  return null;
}

/** Cierra la sesión de Supabase y borra de este equipo los datos de la empresa (`limpiarDatosEmpresa`). */
export async function cerrarSesion(usuarioId?: string) {
  limpiarDatosEmpresa(usuarioId);
  await supabase()?.auth.signOut();
}

/** Lee el espacio de la organización (filtrado por rol en la base); null si no existe o no se pudo leer. */
export async function leerEspacio(organizacionId: string): Promise<Espacio | null> {
  const { data, error } = await supabase()!.rpc("leer_espacio", { p_org: organizacionId });
  if (error || !data) return null;
  const r = data as { estado?: Record<string, unknown>; version?: number };
  return { estado: r.estado ?? {}, version: Number(r.version ?? 0) };
}

/** Solo la versión (consulta liviana para saber si otro equipo guardó). */
export async function versionEspacio(organizacionId: string): Promise<number | null> {
  const { data, error } = await supabase()!.rpc("version_espacio", { p_org: organizacionId });
  return error || data === null || data === undefined ? null : Number(data);
}

/** Envía el parche si nadie más guardó desde `version`. Devuelve la versión nueva (y lo rechazado), "conflicto" o "error". */
export async function guardarEspacio(organizacionId: string, cambios: Cambios, version: number): Promise<Guardado | "conflicto" | "error"> {
  const { data, error } = await supabase()!.rpc("guardar_espacio", { p_org: organizacionId, p_version: version, p_cambios: cambios });
  if (error || !data) return "error";
  const r = data as { conflicto?: boolean; version?: number; rechazados?: string[] };
  if (r.conflicto) return "conflicto";
  return { version: Number(r.version), rechazados: Array.isArray(r.rechazados) ? r.rechazados : [] };
}

// ── Copia local para trabajar sin conexión ─────────────────────────────────────────

/** Última sesión confirmada en línea (organización, usuario y rol). */
const KEY_SESION = "fd-empresa-sesion";
/** Estado (JSON) de la última copia del espacio CONFIRMADA por el servidor en este equipo. */
const KEY_RESPALDO = "fd-empresa-respaldo";
/** Datos de esa copia (ver `CopiaLocal`), con el parche pendiente; el estado va en KEY_RESPALDO. */
const KEY_COPIA = "fd-empresa-copia";
/** Cambios propios que chocaron con los de otra persona (solo el último), por si hay que rescatarlos a mano. */
const KEY_CONFLICTO = "fd-empresa-conflicto";

/**
 * Datos de la copia local del espacio. `version` es la versión del servidor de la copia
 * confirmada; `cambios`, el parche que aún no llega al servidor (lo local = copia + parche).
 * Va atada a la organización y al usuario: otra persona que entre en el mismo equipo no la usa.
 */
interface CopiaLocal {
  organizacionId: string;
  usuarioId: string;
  version: number;
  /** Hay cambios que aún no llegan al servidor. */
  pendiente: boolean;
  /** Parche pendiente sobre la copia confirmada (versiones anteriores no lo tenían). */
  cambios?: Cambios;
  /** Fecha (ISO) en que se guardó la copia. */
  fecha: string;
}

function guardarLocal(clave: string, valor: string): boolean {
  try {
    localStorage.setItem(clave, valor);
    return true;
  } catch {
    return false; // sin almacenamiento o sin espacio (las fotos ocupan)
  }
}
function leerLocal(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function borrarLocal(clave: string) {
  try {
    localStorage.removeItem(clave);
  } catch {
    /* ignorar */
  }
}

/** Sesión guardada en este equipo tras el último ingreso en línea (null si se cerró la sesión). */
export function sesionGuardada(): Sesion | null {
  try {
    return JSON.parse(leerLocal(KEY_SESION) ?? "null") as Sesion | null;
  } catch {
    return null;
  }
}

/** Copia local del espacio de esa organización y usuario: lo confirmado, su versión y el parche pendiente. */
export function espacioLocal(organizacionId: string, usuarioId: string): (Espacio & { pendiente: boolean; cambios?: Cambios }) | null {
  try {
    const c = JSON.parse(leerLocal(KEY_COPIA) ?? "null") as CopiaLocal | null;
    const estado = leerLocal(KEY_RESPALDO);
    if (!c || !estado || c.organizacionId !== organizacionId || c.usuarioId !== usuarioId) return null;
    return { estado: JSON.parse(estado) as Record<string, unknown>, version: c.version, pendiente: c.pendiente, cambios: c.cambios };
  } catch {
    return null;
  }
}

/**
 * Guarda la copia local: `estadoJson` (la copia confirmada ya serializada) solo cuando cambia
 * lo confirmado; los datos y el parche pendiente, siempre. Devuelve false si no hay espacio.
 */
export function guardarEspacioLocal(c: Omit<CopiaLocal, "fecha">, estadoJson?: string): boolean {
  // Primero el estado y luego sus datos: si el estado no cabe, la copia anterior sigue coherente
  if (estadoJson !== undefined && !guardarLocal(KEY_RESPALDO, estadoJson)) return false;
  return guardarLocal(KEY_COPIA, JSON.stringify({ ...c, fecha: new Date().toISOString() }));
}

/** Deja aparte los cambios propios que chocaron con los de otra persona (rescate manual). */
export function guardarConflicto(json: string) {
  guardarLocal(KEY_CONFLICTO, json);
}

/**
 * Borra de este equipo todo lo de la empresa (al cerrar sesión): la sesión, la copia del
 * espacio, el parche pendiente, el rescate de conflictos y los borradores del generador de
 * ese usuario. Lo de la demo (sotec-demo-*, perfiles de prueba) y las preferencias
 * (tema, barra lateral) se conservan.
 */
export function limpiarDatosEmpresa(usuarioId?: string) {
  for (const k of [KEY_SESION, KEY_RESPALDO, KEY_COPIA, KEY_CONFLICTO]) borrarLocal(k);
  const id = usuarioId ?? null;
  try {
    for (const k of Object.keys(localStorage)) {
      if (id && k.startsWith("fd-generador-") && k.includes(`-${id}`)) localStorage.removeItem(k);
    }
  } catch {
    /* ignorar */
  }
  try {
    // Borradores para imprimir, ediciones y avisos de esta pestaña
    for (const k of Object.keys(sessionStorage)) {
      if (k.startsWith("fd-imprimir-") || k.startsWith("fd-edicion") || k.startsWith("fd-aviso") || k.startsWith("fd-generador-")) sessionStorage.removeItem(k);
    }
  } catch {
    /* ignorar */
  }
}
