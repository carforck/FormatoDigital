/**
 * Reglas del calendario de actividades, puras (sin React ni Supabase): quién ve, asigna y
 * cambia el estado; validación del formulario; y los cambios (crear, editar, cambiar estado,
 * eliminar) con los avisos dentro de la app que produce cada uno. Las usan el proveedor de
 * datos (demo y empresa) y las pruebas; la base aplica lo mismo con RLS y un trigger
 * (0016_actividades.sql).
 *
 * - Asignan (crean, editan y eliminan): quien tiene `asignar_actividades` (coordinador y
 *   administración).
 * - El técnico ve solo las suyas y solo cambia su estado (pendiente → en curso → hecha…).
 * - Se asigna a usuarios activos con un rol de `ROLES_ASIGNABLES` (hoy, técnicos).
 */
import { puede } from "@/nucleo/permisos";
import type { Cliente, Proyecto, Rol, Usuario } from "@/nucleo/tipos";

import { esFecha, esHora, fechaLegible } from "./fechas";
import { ESTADOS_ACTIVIDAD, ETIQUETA_ESTADO_ACTIVIDAD, type Actividad, type BorradorActividad, type EstadoActividad } from "./tipos";

/** Roles a los que se les asignan actividades (cambiar aquí y en 0016 si se amplía). */
export const ROLES_ASIGNABLES: Rol[] = ["tecnico"];
/** Largo máximo del título y de la descripción (igual que la base). */
export const MAX_TITULO = 120;
export const MAX_DESCRIPCION = 2000;

/** Estados que puede poner el técnico en las suyas (cancelar es de la coordinación). */
export const ESTADOS_TECNICO: EstadoActividad[] = ["pendiente", "en_curso", "hecha"];

/** Coordinador o administración: crean, editan, reasignan y eliminan. */
export const puedeAsignarActividades = (u: Pick<Usuario, "rol"> | null | undefined) => Boolean(u && puede(u.rol, "asignar_actividades"));

/** Quien asigna ve todas; el técnico, solo las suyas; el cliente, ninguna. */
export function puedeVerActividad(u: Usuario | null | undefined, a: Pick<Actividad, "tecnicoId">): boolean {
  if (!u || !puede(u.rol, "agenda")) return false;
  return puedeAsignarActividades(u) || a.tecnicoId === u.id;
}

/** Cambia el estado quien asigna o el técnico de la actividad. */
export function puedeCambiarEstadoActividad(u: Usuario | null | undefined, a: Pick<Actividad, "tecnicoId">): boolean {
  return puedeAsignarActividades(u) || Boolean(u && puede(u.rol, "agenda") && a.tecnicoId === u.id);
}

/** Usuarios a los que se les puede asignar (activos y con rol asignable), por nombre. */
export function asignables(usuarios: Usuario[]): Usuario[] {
  return usuarios.filter((u) => u.activo && ROLES_ASIGNABLES.includes(u.rol)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Datos del directorio que se necesitan para validar. */
export interface Directorio {
  usuarios: Usuario[];
  clientes: Cliente[];
  proyectos: Proyecto[];
}

/** Motivo por el que el borrador no se puede guardar, o null si está bien. */
export function validarActividad(b: BorradorActividad, dir: Directorio): string | null {
  const titulo = b.titulo.trim();
  if (!titulo) return "Escribe el título de la actividad.";
  if (titulo.length > MAX_TITULO) return `El título admite hasta ${MAX_TITULO} caracteres.`;
  if (b.descripcion.length > MAX_DESCRIPCION) return `La descripción admite hasta ${MAX_DESCRIPCION} caracteres.`;
  const tec = dir.usuarios.find((u) => u.id === b.tecnicoId);
  if (!tec || !tec.activo || !ROLES_ASIGNABLES.includes(tec.rol)) return "Elige el técnico al que se asigna.";
  if (!esFecha(b.fecha)) return "Elige una fecha válida.";
  if (b.horaInicio && !esHora(b.horaInicio)) return "La hora de inicio no es válida.";
  if (b.horaFin && !esHora(b.horaFin)) return "La hora de fin no es válida.";
  if (b.horaFin && !b.horaInicio) return "Si pones hora de fin, pon también la de inicio.";
  if (b.horaInicio && b.horaFin && b.horaFin <= b.horaInicio) return "La hora de fin debe ser posterior a la de inicio.";
  if (!ESTADOS_ACTIVIDAD.includes(b.estado)) return "Estado no válido.";
  if (b.clienteId && !dir.clientes.some((c) => c.id === b.clienteId)) return "El cliente ya no está en el directorio.";
  if (b.proyectoId) {
    const p = dir.proyectos.find((x) => x.id === b.proyectoId);
    if (!p) return "El proyecto ya no existe.";
    if (b.clienteId && p.clienteId !== b.clienteId) return "El proyecto no es del cliente elegido.";
  }
  return null;
}

/** Aviso dentro de la app que produce un cambio (`para`: id de usuario). */
export interface AvisoActividad {
  para: string;
  texto: string;
  actividadId: string;
}

/** Resultado de un cambio: la lista nueva, la actividad afectada y sus avisos; o el error. */
export interface CambioActividad {
  actividades: Actividad[];
  actividad?: Actividad;
  avisos: AvisoActividad[];
  /** Entrada de auditoría [acción, detalle]. */
  auditoria?: [string, string];
  error?: string;
}

/** Contexto de cada cambio: quién lo hace, el directorio, la marca de tiempo y un id nuevo. */
export interface ContextoActividad extends Directorio {
  usuario: Usuario | null | undefined;
  ahora: string;
  /** Id para una actividad nueva. */
  nuevoId: () => string;
}

const corto = (u?: Usuario) => u?.nombre.split(" ").slice(0, 2).join(" ") ?? "Alguien";
const limpio = (b: BorradorActividad) => ({
  titulo: b.titulo.trim().replace(/\s+/g, " "),
  tecnicoId: b.tecnicoId,
  fecha: b.fecha,
  horaInicio: b.horaInicio || undefined,
  horaFin: b.horaFin || undefined,
  clienteId: b.clienteId || undefined,
  proyectoId: b.proyectoId || undefined,
  descripcion: b.descripcion.trim(),
  estado: b.estado,
});

/** Crea (sin `id`) o edita (con `id`) una actividad. Solo quien asigna. */
export function guardarActividad(lista: Actividad[], b: BorradorActividad, ctx: ContextoActividad): CambioActividad {
  const u = ctx.usuario;
  if (!puedeAsignarActividades(u)) return { actividades: lista, avisos: [], error: "Solo la coordinación o la administración asignan actividades." };
  const error = validarActividad(b, ctx);
  if (error) return { actividades: lista, avisos: [], error };
  const datos = limpio(b);
  const cuando = fechaLegible(datos.fecha);
  const existente = b.id ? lista.find((a) => a.id === b.id) : undefined;
  if (b.id && !existente) return { actividades: lista, avisos: [], error: "La actividad ya no existe (otra persona la eliminó)." };

  if (!existente) {
    const nueva: Actividad = { id: ctx.nuevoId(), ...datos, creadoPor: u!.id, creado: ctx.ahora, actualizado: ctx.ahora };
    const avisos = nueva.tecnicoId === u!.id ? [] : [{ para: nueva.tecnicoId, actividadId: nueva.id, texto: `${corto(u!)} te asignó «${nueva.titulo}» para el ${cuando.toLowerCase()}` }];
    return { actividades: [...lista, nueva], actividad: nueva, avisos, auditoria: ["Asignó actividad", `${nueva.titulo} · ${nueva.fecha}`] };
  }

  const editada: Actividad = { ...existente, ...datos, actualizado: ctx.ahora };
  const avisos: AvisoActividad[] = [];
  if (existente.tecnicoId !== editada.tecnicoId) {
    // Reasignada: el nuevo técnico la recibe y el anterior sabe que ya no es suya
    avisos.push({ para: editada.tecnicoId, actividadId: editada.id, texto: `${corto(u!)} te asignó «${editada.titulo}» para el ${cuando.toLowerCase()}` });
    avisos.push({ para: existente.tecnicoId, actividadId: editada.id, texto: `«${existente.titulo}» del ${fechaLegible(existente.fecha).toLowerCase()} se asignó a otra persona` });
  } else if (existente.fecha !== editada.fecha || existente.horaInicio !== editada.horaInicio || existente.horaFin !== editada.horaFin) {
    avisos.push({ para: editada.tecnicoId, actividadId: editada.id, texto: `${corto(u!)} cambió «${editada.titulo}» para el ${cuando.toLowerCase()}${editada.horaInicio ? ` a las ${editada.horaInicio}` : ""}` });
  } else if (existente.estado !== editada.estado && editada.estado === "cancelada") {
    avisos.push({ para: editada.tecnicoId, actividadId: editada.id, texto: `${corto(u!)} canceló «${editada.titulo}» del ${cuando.toLowerCase()}` });
  }
  return {
    actividades: lista.map((a) => (a.id === editada.id ? editada : a)),
    actividad: editada,
    avisos: avisos.filter((x) => x.para !== u!.id),
    auditoria: ["Editó actividad", `${editada.titulo} · ${editada.fecha}`],
  };
}

/**
 * Cambia el estado: quien asigna o el técnico de la actividad. Si lo cambia el técnico,
 * se avisa a quien la asignó.
 */
export function cambiarEstadoActividad(lista: Actividad[], id: string, estado: EstadoActividad, ctx: Pick<ContextoActividad, "usuario" | "ahora" | "usuarios">): CambioActividad {
  const a = lista.find((x) => x.id === id);
  const u = ctx.usuario;
  if (!a) return { actividades: lista, avisos: [], error: "La actividad ya no existe." };
  if (!puedeCambiarEstadoActividad(u, a)) return { actividades: lista, avisos: [], error: "Solo el técnico asignado o la coordinación cambian el estado." };
  if (!ESTADOS_ACTIVIDAD.includes(estado)) return { actividades: lista, avisos: [], error: "Estado no válido." };
  if (!puedeAsignarActividades(u) && !ESTADOS_TECNICO.includes(estado)) return { actividades: lista, avisos: [], error: "Cancelar una actividad lo hace la coordinación." };
  if (a.estado === estado) return { actividades: lista, actividad: a, avisos: [] };
  const nueva = { ...a, estado, actualizado: ctx.ahora };
  const avisos = a.tecnicoId === u!.id && a.creadoPor !== u!.id ? [{ para: a.creadoPor, actividadId: a.id, texto: `${corto(u!)} marcó «${a.titulo}» como ${ETIQUETA_ESTADO_ACTIVIDAD[estado].toLowerCase()}` }] : [];
  return { actividades: lista.map((x) => (x.id === id ? nueva : x)), actividad: nueva, avisos, auditoria: ["Cambió estado de actividad", `${a.titulo} → ${ETIQUETA_ESTADO_ACTIVIDAD[estado]}`] };
}

/** Elimina una actividad (solo quien asigna); el técnico recibe el aviso si aún no estaba hecha. */
export function eliminarActividad(lista: Actividad[], id: string, ctx: Pick<ContextoActividad, "usuario" | "ahora">): CambioActividad {
  const a = lista.find((x) => x.id === id);
  const u = ctx.usuario;
  if (!a) return { actividades: lista, avisos: [], error: "La actividad ya no existe." };
  if (!puedeAsignarActividades(u)) return { actividades: lista, avisos: [], error: "Solo la coordinación o la administración eliminan actividades." };
  const avisos = a.tecnicoId !== u!.id && (a.estado === "pendiente" || a.estado === "en_curso") ? [{ para: a.tecnicoId, actividadId: a.id, texto: `${corto(u!)} quitó «${a.titulo}» del ${fechaLegible(a.fecha).toLowerCase()}` }] : [];
  return { actividades: lista.filter((x) => x.id !== id), avisos, auditoria: ["Eliminó actividad", `${a.titulo} · ${a.fecha}`] };
}

/** Orden dentro de un día: primero las de todo el día, luego por hora de inicio y por título. */
export function ordenar(a: Actividad, b: Actividad): number {
  return a.fecha.localeCompare(b.fecha) || (a.horaInicio ?? "").localeCompare(b.horaInicio ?? "") || a.titulo.localeCompare(b.titulo, "es");
}

/** Actividades de un día, ordenadas. */
export function delDia(lista: Actividad[], fecha: string): Actividad[] {
  return lista.filter((a) => a.fecha === fecha).sort(ordenar);
}

/** Abierta: todavía genera avisos y cuenta como pendiente. */
export const abierta = (a: Pick<Actividad, "estado">) => a.estado === "pendiente" || a.estado === "en_curso";
