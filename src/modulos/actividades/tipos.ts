/**
 * Tipos del calendario de actividades (pedido de Magno): el coordinador (supervisor) o la
 * administración asignan a un técnico una actividad para un día; el técnico la ve en su
 * calendario y en el inicio, y recibe avisos el día anterior y el mismo día a las 8:00 a. m.
 * (hora de Colombia). Refleja public.actividades (0016_actividades.sql). Puro: sin React.
 */

/** Estado de la actividad. «hecha» y «cancelada» ya no generan avisos. */
export type EstadoActividad = "pendiente" | "en_curso" | "hecha" | "cancelada";

export const ESTADOS_ACTIVIDAD: EstadoActividad[] = ["pendiente", "en_curso", "hecha", "cancelada"];

/** Nombre visible de cada estado. */
export const ETIQUETA_ESTADO_ACTIVIDAD: Record<EstadoActividad, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  hecha: "Hecha",
  cancelada: "Cancelada",
};

/** Clases de la insignia de cada estado (fondo, texto y anillo). */
export const COLOR_ESTADO_ACTIVIDAD: Record<EstadoActividad, string> = {
  pendiente: "bg-amber-50 text-amber-800 ring-amber-200",
  en_curso: "bg-sky-50 text-sky-800 ring-sky-200",
  hecha: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  cancelada: "bg-slate-100 text-slate-500 ring-slate-200 line-through",
};

/** Actividad asignada a un técnico para un día (hora de inicio y fin opcionales). */
export interface Actividad {
  id: string;
  titulo: string;
  /** Usuario técnico al que se asigna. */
  tecnicoId: string;
  /** Día de la actividad «AAAA-MM-DD» (calendario de Colombia). */
  fecha: string;
  /** «HH:mm», opcional (todo el día si falta). */
  horaInicio?: string;
  /** «HH:mm», opcional; si hay inicio, debe ser posterior. */
  horaFin?: string;
  /** Cliente del directorio (opcional). */
  clienteId?: string;
  /** Proyecto u obra (opcional; del cliente elegido). */
  proyectoId?: string;
  descripcion: string;
  estado: EstadoActividad;
  /** Quien la asignó (coordinador o administración). */
  creadoPor: string;
  /** Marcas de tiempo locales «AAAA-MM-DDTHH:mm:ss». */
  creado: string;
  actualizado: string;
}

/** Lo que llena el formulario de crear o editar. */
export type BorradorActividad = Pick<Actividad, "titulo" | "tecnicoId" | "fecha" | "horaInicio" | "horaFin" | "clienteId" | "proyectoId" | "descripcion" | "estado"> & { id?: string };
