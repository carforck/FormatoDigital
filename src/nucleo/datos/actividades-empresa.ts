"use client";

/**
 * Modo empresa: acceso a la tabla `public.actividades` (0016_actividades.sql) con la sesión
 * del usuario (llave publishable + RLS). A diferencia del resto del modo empresa (blob en
 * `espacios`), el calendario vive en su tabla desde ya: así el cron del servidor lee las
 * actividades para los recordatorios y RLS decide quién ve y cambia qué.
 *
 * El proveedor de datos (`./DemoProvider.tsx`) aplica primero las reglas puras
 * (@/modulos/actividades/reglas) y luego llama a estas funciones; si la base rechaza el
 * cambio, recarga lo de la base y avisa. Sin conexión no se puede guardar (se avisa).
 */
import { COLUMNAS, aFila, desdeFila, type FilaActividad as Fila } from "@/modulos/actividades/filas";
import type { Actividad } from "@/modulos/actividades/tipos";
import type { Usuario } from "@/nucleo/tipos";

import { supabase } from "./supabase";

/** Mensaje para mostrar a partir del error de Supabase. */
function mensaje(error: { message?: string; code?: string } | null): string {
  if (!error) return "";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "Sin conexión: el calendario necesita conexión para guardar. Intenta de nuevo cuando vuelva la red.";
  if (error.code === "42501") return "La base de datos no permitió el cambio (permisos). Se recargó el calendario.";
  if (error.code === "23514") return "La actividad no cumple las reglas (técnico activo, horas válidas). Se recargó el calendario.";
  return "No se pudo guardar la actividad. Se recargó el calendario.";
}

/** Actividades visibles para el usuario (RLS) entre dos fechas, ambas incluidas. null si no se pudo leer. */
export async function listarActividades(organizacionId: string, desde: string, hasta: string): Promise<Actividad[] | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data, error } = await sb.from("actividades").select(COLUMNAS).eq("organizacion_id", organizacionId).gte("fecha", desde).lte("fecha", hasta).order("fecha").limit(2000);
  if (error || !data) return null;
  return (data as Fila[]).map(desdeFila);
}

/** Crea la actividad; devuelve la guardada (con el id de la base) o el mensaje de error. */
export async function crearActividadEmpresa(organizacionId: string, a: Actividad): Promise<Actividad | string> {
  const sb = supabase();
  if (!sb) return "El modo empresa no está configurado.";
  const { data, error } = await sb.from("actividades").insert({ ...aFila(a), id: a.id, organizacion_id: organizacionId }).select(COLUMNAS).single();
  return error || !data ? mensaje(error) || "No se pudo crear la actividad." : desdeFila(data as Fila);
}

/** Actualiza la actividad (quien asigna: todo; el técnico: solo el estado, lo exige la base). */
export async function actualizarActividadEmpresa(a: Actividad, soloEstado = false): Promise<Actividad | string> {
  const sb = supabase();
  if (!sb) return "El modo empresa no está configurado.";
  const cambios = soloEstado ? { estado: a.estado } : aFila(a);
  const { data, error } = await sb.from("actividades").update(cambios).eq("id", a.id).select(COLUMNAS).maybeSingle();
  if (error) return mensaje(error);
  return data ? desdeFila(data as Fila) : "La actividad ya no existe o no tienes acceso. Se recargó el calendario.";
}

export async function eliminarActividadEmpresa(id: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return "El modo empresa no está configurado.";
  const { error } = await sb.from("actividades").delete().eq("id", id);
  return error ? mensaje(error) : null;
}

/** Token de la sesión para las rutas del servidor (suscripción push). */
export async function tokenSesion(): Promise<string | null> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.access_token ?? null;
}

/**
 * Técnicos activos de la organización (de `miembros` y `perfiles`), para asignarles
 * actividades aunque todavía no hayan entrado a la app (el espacio solo conoce a quien ya
 * entró). null si no se pudo leer.
 */
export async function listarTecnicosEmpresa(organizacionId: string): Promise<Usuario[] | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data: miembros, error } = await sb.from("miembros").select("usuario_id, cargo").eq("organizacion_id", organizacionId).eq("rol", "tecnico").eq("activo", true);
  if (error || !miembros) return null;
  if (!miembros.length) return [];
  const ids = miembros.map((m) => m.usuario_id as string);
  const { data: perfiles } = await sb.from("perfiles").select("id, nombre, email").in("id", ids);
  return miembros.map((m) => {
    const p = perfiles?.find((x) => x.id === m.usuario_id);
    return { id: m.usuario_id as string, nombre: (p?.nombre as string) || (p?.email as string) || "Técnico", cargo: (m.cargo as string) || "", rol: "tecnico", email: (p?.email as string) || "", activo: true };
  });
}
