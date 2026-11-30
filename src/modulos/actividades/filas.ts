/**
 * Conversión entre la fila de public.actividades (0016) y el tipo de la app. Pura: la usan el
 * navegador (src/nucleo/datos/actividades-empresa.ts) y el cron del servidor.
 */
import type { Actividad } from "./tipos";

/** Fila de public.actividades. */
export interface FilaActividad {
  id: string;
  tecnico_id: string;
  titulo: string;
  fecha: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  cliente_id: string | null;
  proyecto_id: string | null;
  descripcion: string;
  estado: Actividad["estado"];
  creado_por: string | null;
  created_at: string;
  updated_at: string;
}

export const COLUMNAS = "id, tecnico_id, titulo, fecha, hora_inicio, hora_fin, cliente_id, proyecto_id, descripcion, estado, creado_por, created_at, updated_at";

/** «HH:mm:ss» de Postgres → «HH:mm». */
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : undefined);
/** timestamptz → «AAAA-MM-DDTHH:mm:ss» (como las demás marcas de la app). */
const marca = (t: string) => t.replace(" ", "T").slice(0, 19);

export function desdeFila(f: FilaActividad): Actividad {
  return {
    id: f.id,
    tecnicoId: f.tecnico_id,
    titulo: f.titulo,
    fecha: f.fecha,
    horaInicio: hhmm(f.hora_inicio),
    horaFin: hhmm(f.hora_fin),
    clienteId: f.cliente_id ?? undefined,
    proyectoId: f.proyecto_id ?? undefined,
    descripcion: f.descripcion,
    estado: f.estado,
    creadoPor: f.creado_por ?? "",
    creado: marca(f.created_at),
    actualizado: marca(f.updated_at),
  };
}

/** Columnas editables (lo demás lo pone la base: creado_por, fechas). */
export function aFila(a: Actividad) {
  return {
    tecnico_id: a.tecnicoId,
    titulo: a.titulo,
    fecha: a.fecha,
    hora_inicio: a.horaInicio ?? null,
    hora_fin: a.horaFin ?? null,
    cliente_id: a.clienteId ?? null,
    proyecto_id: a.proyectoId ?? null,
    descripcion: a.descripcion,
    estado: a.estado,
  };
}

