"use client";

/**
 * Diálogo de una actividad del calendario. Quien asigna (coordinación y administración) ve el
 * formulario para crear o editar (título, técnico, fecha, horas opcionales, cliente y proyecto
 * opcionales del directorio, descripción y estado) y puede eliminarla. El técnico ve el detalle
 * de la suya y solo cambia su estado. Accesible: foco atrapado, Esc y toque fuera cierran (useModal).
 */
import { useId, useState } from "react";
import { CalendarDays, Clock, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fondoQueCierra, useModal } from "@/components/ui/useModal";
import { cn } from "@/lib/utils";
import { fechaLegible } from "@/modulos/actividades/fechas";
import { ESTADOS_TECNICO, MAX_DESCRIPCION, MAX_TITULO, puedeAsignarActividades, puedeCambiarEstadoActividad } from "@/modulos/actividades/reglas";
import { ESTADOS_ACTIVIDAD, ETIQUETA_ESTADO_ACTIVIDAD, type Actividad, type BorradorActividad, type EstadoActividad } from "@/modulos/actividades/tipos";
import { useDemo } from "@/nucleo/datos/DemoProvider";

import { EstadoActividadBadge, horario } from "./piezas";

const CAMPO = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-sotec-greenDeep focus:ring-1 focus:ring-sotec-green/40 sm:text-sm";

/** `actividad`: la existente (editar o ver) · sin ella: nueva para `fecha` (y `tecnicoId` si hay filtro). */
export function DialogoActividad({ actividad, fecha, tecnicoId, onCerrar }: { actividad?: Actividad; fecha: string; tecnicoId?: string; onCerrar: (guardada?: Actividad | BorradorActividad) => void }) {
  const demo = useDemo();
  const u = demo.usuario;
  const asigna = puedeAsignarActividades(u);
  const cerrar = () => onCerrar();
  const ref = useModal<HTMLDivElement>(cerrar);
  const idTitulo = useId();
  const [b, setB] = useState<BorradorActividad>(() =>
    actividad
      ? { ...actividad }
      : { titulo: "", tecnicoId: tecnicoId ?? (demo.tecnicosAsignables.length === 1 ? demo.tecnicosAsignables[0].id : ""), fecha, horaInicio: "", horaFin: "", clienteId: "", proyectoId: "", descripcion: "", estado: "pendiente" },
  );
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const set = <K extends keyof BorradorActividad>(k: K, v: BorradorActividad[K]) => setB((x) => ({ ...x, [k]: v }));

  const tecnicos = demo.tecnicosAsignables;
  const tecnicoActual = demo.usuarios.find((x) => x.id === b.tecnicoId) ?? tecnicos.find((x) => x.id === b.tecnicoId);
  // Clientes activos (y el ya elegido aunque esté inactivo); proyectos del cliente no cerrados (y el ya elegido)
  const clientes = demo.clientes.filter((c) => c.activo !== false || c.id === b.clienteId);
  const proyectos = demo.proyectosVisibles.filter((p) => (!b.clienteId || p.clienteId === b.clienteId) && (p.estado !== "cerrado" || p.id === b.proyectoId));
  const cliente = demo.clientes.find((c) => c.id === b.clienteId);
  const proyecto = demo.proyectos.find((p) => p.id === b.proyectoId);

  const resultado = async (p: Promise<string | null>, despues?: Actividad | BorradorActividad) => {
    setOcupado(true);
    const e = await p;
    setOcupado(false);
    if (e) setError(e);
    else onCerrar(despues);
  };

  // ── Técnico (o cualquiera sin permiso de asignar): detalle y estado ──
  if (!asigna && actividad) {
    const puedeEstado = puedeCambiarEstadoActividad(u, actividad);
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" {...fondoQueCierra(cerrar)}>
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={idTitulo} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl outline-none sm:rounded-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-sotec-greenDeep">Actividad asignada</p>
              <h2 id={idTitulo} className="mt-0.5 text-lg font-semibold text-slate-900">
                {actividad.titulo}
              </h2>
            </div>
            <button onClick={cerrar} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
              <X className="h-5 w-5" />
            </button>
          </div>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex items-center gap-2 text-slate-700">
              <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden />
              <dt className="sr-only">Fecha</dt>
              <dd>{fechaLegible(actividad.fecha, true)}</dd>
            </div>
            <div className="flex items-center gap-2 text-slate-700">
              <Clock className="h-4 w-4 text-slate-400" aria-hidden />
              <dt className="sr-only">Horario</dt>
              <dd>{horario(actividad)}</dd>
            </div>
            {cliente && (
              <div>
                <dt className="text-xs text-slate-500">Cliente</dt>
                <dd className="text-slate-800">{cliente.nombre}{proyecto ? ` · ${proyecto.codigo} ${proyecto.nombre}` : ""}</dd>
              </div>
            )}
            {actividad.descripcion && (
              <div>
                <dt className="text-xs text-slate-500">Descripción</dt>
                <dd className="whitespace-pre-line text-slate-800">{actividad.descripcion}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-slate-500">Asignada por</dt>
              <dd className="text-slate-800">{demo.usuarios.find((x) => x.id === actividad.creadoPor)?.nombre ?? "Coordinación"}</dd>
            </div>
          </dl>
          <div className="mt-4">
            <p className="text-xs font-medium text-slate-500">Estado</p>
            {puedeEstado && actividad.estado !== "cancelada" ? (
              <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Cambiar estado">
                {ESTADOS_TECNICO.map((e) => (
                  <button
                    key={e}
                    type="button"
                    disabled={ocupado}
                    aria-pressed={actividad.estado === e}
                    onClick={() => void resultado(demo.cambiarEstadoActividad(actividad.id, e))}
                    className={cn("rounded-full border px-3 py-1.5 text-sm font-medium transition", actividad.estado === e ? "border-sotec bg-sotec text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
                  >
                    {ETIQUETA_ESTADO_ACTIVIDAD[e]}
                  </button>
                ))}
              </div>
            ) : (
              <EstadoActividadBadge estado={actividad.estado} className="mt-1.5" />
            )}
          </div>
          {error && (
            <p role="alert" className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }

  // ── Quien asigna: crear o editar ──
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" {...fondoQueCierra(cerrar)}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={idTitulo} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl outline-none sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id={idTitulo} className="text-lg font-semibold text-slate-900">
            {actividad ? "Editar actividad" : "Nueva actividad"}
          </h2>
          <button onClick={cerrar} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            void resultado(demo.guardarActividad(b), b);
          }}
        >
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Título</span>
            <input name="titulo" value={b.titulo} maxLength={MAX_TITULO} onChange={(e) => set("titulo", e.target.value)} className={CAMPO} placeholder="Ej: Mantenimiento preventivo CCTV" required />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Técnico</span>
            <select name="tecnico" value={b.tecnicoId} onChange={(e) => set("tecnicoId", e.target.value)} className={CAMPO} required>
              <option value="">Elige el técnico…</option>
              {tecnicos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
              {tecnicoActual && !tecnicos.some((t) => t.id === tecnicoActual.id) && <option value={tecnicoActual.id}>{tecnicoActual.nombre} (inactivo)</option>}
            </select>
            {!tecnicos.length && <span className="mt-1 block text-xs text-amber-800">No hay técnicos activos. Créalos en Usuarios y roles.</span>}
          </label>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Fecha</span>
              <input type="date" name="fecha" value={b.fecha} onChange={(e) => set("fecha", e.target.value)} className={CAMPO} required />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Inicio <span className="font-normal text-slate-500">(opcional)</span></span>
              <input type="time" name="horaInicio" value={b.horaInicio ?? ""} onChange={(e) => set("horaInicio", e.target.value)} className={CAMPO} />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Fin <span className="font-normal text-slate-500">(opcional)</span></span>
              <input type="time" name="horaFin" value={b.horaFin ?? ""} onChange={(e) => set("horaFin", e.target.value)} className={CAMPO} />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Cliente <span className="font-normal text-slate-500">(opcional)</span></span>
              <select
                name="cliente"
                value={b.clienteId ?? ""}
                onChange={(e) => setB((x) => ({ ...x, clienteId: e.target.value, proyectoId: demo.proyectos.find((p) => p.id === x.proyectoId)?.clienteId === e.target.value ? x.proyectoId : "" }))}
                className={CAMPO}
              >
                <option value="">Sin cliente</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Proyecto <span className="font-normal text-slate-500">(opcional)</span></span>
              <select
                name="proyecto"
                value={b.proyectoId ?? ""}
                onChange={(e) => {
                  const p = demo.proyectos.find((x) => x.id === e.target.value);
                  setB((x) => ({ ...x, proyectoId: e.target.value, clienteId: p ? p.clienteId : x.clienteId }));
                }}
                className={CAMPO}
              >
                <option value="">Sin proyecto</option>
                {proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} · {p.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Descripción <span className="font-normal text-slate-500">(opcional)</span></span>
            <textarea name="descripcion" rows={3} maxLength={MAX_DESCRIPCION} value={b.descripcion} onChange={(e) => set("descripcion", e.target.value)} className={CAMPO} placeholder="Qué hay que hacer, materiales, contacto en sitio…" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Estado</span>
            <select name="estado" value={b.estado} onChange={(e) => set("estado", e.target.value as EstadoActividad)} className={CAMPO}>
              {ESTADOS_ACTIVIDAD.map((e) => (
                <option key={e} value={e}>
                  {ETIQUETA_ESTADO_ACTIVIDAD[e]}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs text-slate-500">El técnico recibe el aviso en la app y, si activó las notificaciones, en su celular el día anterior y el mismo día a las 8:00 a. m.</p>
          {error && (
            <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {actividad ? (
              confirmarBorrado ? (
                <span className="flex items-center gap-2 text-sm">
                  <span className="text-slate-600">¿Eliminarla?</span>
                  <Button type="button" variant="destructive" size="sm" disabled={ocupado} onClick={() => void resultado(demo.eliminarActividad(actividad.id))}>
                    Sí, eliminar
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmarBorrado(false)}>
                    No
                  </Button>
                </span>
              ) : (
                <Button type="button" variant="ghost" size="sm" className="text-rose-700" onClick={() => setConfirmarBorrado(true)}>
                  <Trash2 className="h-4 w-4" /> Eliminar
                </Button>
              )
            ) : (
              <span />
            )}
            <span className="flex gap-2">
              <Button type="button" variant="ghost" onClick={cerrar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={ocupado}>
                {actividad ? "Guardar cambios" : "Asignar actividad"}
              </Button>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
