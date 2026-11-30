"use client";

/**
 * Piezas del calendario de actividades: insignia de estado, horario legible y la tarjeta de
 * una actividad (botón que abre el detalle). Las usan la pantalla /app/calendario y el widget
 * «Hoy / Mañana» del inicio.
 */
import { Building2, Clock, UserRound } from "lucide-react";

import { cn } from "@/lib/utils";
import { horaLegible } from "@/modulos/actividades/fechas";
import { COLOR_ESTADO_ACTIVIDAD, ETIQUETA_ESTADO_ACTIVIDAD, type Actividad, type EstadoActividad } from "@/modulos/actividades/tipos";

/** Color del estado: barra de la tarjeta y punto de la vista de mes. */
export const PUNTO_ESTADO: Record<EstadoActividad, string> = {
  pendiente: "bg-amber-400",
  en_curso: "bg-sky-500",
  hecha: "bg-emerald-500",
  cancelada: "bg-slate-300",
};

export function EstadoActividadBadge({ estado, className }: { estado: EstadoActividad; className?: string }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset", COLOR_ESTADO_ACTIVIDAD[estado], className)}>{ETIQUETA_ESTADO_ACTIVIDAD[estado]}</span>;
}

/** «8:00 a. m. – 10:00 a. m.», «Desde las 9:00 a. m.» o «Todo el día». */
export function horario(a: Pick<Actividad, "horaInicio" | "horaFin">): string {
  if (!a.horaInicio) return "Todo el día";
  return a.horaFin ? `${horaLegible(a.horaInicio)} – ${horaLegible(a.horaFin)}` : `Desde las ${horaLegible(a.horaInicio)}`;
}

/** Tarjeta de una actividad: horario, título, técnico (si se pide), cliente y estado. */
export function TarjetaActividad({
  a,
  tecnico,
  cliente,
  onAbrir,
  compacta,
}: {
  a: Actividad;
  /** Nombre del técnico (solo quien asigna lo ve). */
  tecnico?: string;
  cliente?: string;
  onAbrir: () => void;
  compacta?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      data-actividad={a.id}
      className={cn(
        "relative w-full rounded-lg border border-slate-200 bg-white text-left shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sotec-greenDeep",
        compacta ? "py-2 pl-3.5 pr-2" : "py-3 pl-4 pr-3",
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-2 left-1.5 w-1 rounded-full", PUNTO_ESTADO[a.estado])} />
      <span className="flex items-start justify-between gap-2">
        <span className={cn("min-w-0 font-medium text-slate-900", compacta ? "text-xs" : "text-sm", a.estado === "cancelada" && "line-through opacity-70")}>{a.titulo}</span>
        {!compacta && <EstadoActividadBadge estado={a.estado} />}
      </span>
      <span className={cn("mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-500", compacta ? "text-[11px]" : "text-xs")}>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3" aria-hidden /> {horario(a)}
        </span>
        {tecnico && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <UserRound className="h-3 w-3" aria-hidden /> <span className="truncate">{tecnico}</span>
          </span>
        )}
        {cliente && !compacta && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <Building2 className="h-3 w-3" aria-hidden /> <span className="truncate">{cliente}</span>
          </span>
        )}
        {compacta && <span className="sr-only">{ETIQUETA_ESTADO_ACTIVIDAD[a.estado]}</span>}
      </span>
    </button>
  );
}
