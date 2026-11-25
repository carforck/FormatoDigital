"use client";

/**
 * Widget «Hoy / Mañana» del inicio (/app): las actividades de hoy y de mañana (hora de
 * Colombia). El técnico ve las suyas y las avanza con un toque (Iniciar → Terminar); la
 * coordinación y la administración ven las de todo el equipo con el nombre del técnico.
 * Cada actividad abre su día en el calendario.
 */
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";

import { cn } from "@/lib/utils";
import { fechaColombia, fechaLegible, sumarDias } from "@/modulos/actividades/fechas";
import { delDia, puedeAsignarActividades, puedeCambiarEstadoActividad } from "@/modulos/actividades/reglas";
import type { Actividad } from "@/modulos/actividades/tipos";
import { useDemo } from "@/nucleo/datos/DemoProvider";

import { EstadoActividadBadge, PUNTO_ESTADO, horario } from "./piezas";

export function HoyManana() {
  const demo = useDemo();
  const u = demo.usuario!;
  const asigna = puedeAsignarActividades(u);
  const hoy = fechaColombia();
  const manana = sumarDias(hoy, 1);
  const [error, setError] = useState<string | null>(null);
  const nombreDe = (id: string) => (demo.usuarios.find((x) => x.id === id) ?? demo.tecnicosAsignables.find((x) => x.id === id))?.nombre.split(" ").slice(0, 2).join(" ") ?? "Técnico";
  const clienteDe = (id?: string) => (id ? demo.clientes.find((c) => c.id === id)?.nombre : undefined);

  const columnas = [
    { clave: "hoy", titulo: "Hoy", fecha: hoy, acts: delDia(demo.actividadesVisibles, hoy) },
    { clave: "manana", titulo: "Mañana", fecha: manana, acts: delDia(demo.actividadesVisibles, manana) },
  ];

  const siguiente = (a: Actividad) => (a.estado === "pendiente" ? { estado: "en_curso" as const, texto: "Iniciar" } : a.estado === "en_curso" ? { estado: "hecha" as const, texto: "Terminar" } : null);

  return (
    <section aria-labelledby="hoy-manana" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-hoy-manana>
      <div className="flex items-center justify-between gap-2">
        <h2 id="hoy-manana" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <CalendarDays className="h-4 w-4 text-sotec-greenDeep" aria-hidden />
          {asigna ? "Actividades del equipo" : "Mis actividades"}
        </h2>
        <Link href="/app/calendario" className="inline-flex items-center gap-1 text-xs font-medium text-sotec-greenDeep hover:underline">
          Ver calendario <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-800">
          {error}
        </p>
      )}
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {columnas.map((c) => (
          <div key={c.clave} data-columna={c.clave} className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {c.titulo} <span className="font-normal normal-case tracking-normal">· {fechaLegible(c.fecha)}</span>
            </p>
            {c.acts.length === 0 ? (
              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">Sin actividades{asigna ? " asignadas" : ""}.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {c.acts.map((a) => {
                  const paso = !asigna && puedeCambiarEstadoActividad(u, a) ? siguiente(a) : null;
                  return (
                    <li key={a.id} className="flex items-center gap-2 py-2">
                      <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", PUNTO_ESTADO[a.estado])} />
                      <Link href={`/app/calendario?vista=dia&fecha=${a.fecha}&actividad=${encodeURIComponent(a.id)}`} className="min-w-0 flex-1 rounded hover:bg-slate-50">
                        <span className={cn("block truncate text-sm font-medium text-slate-900", a.estado === "cancelada" && "line-through opacity-70")}>{a.titulo}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {[horario(a), asigna ? nombreDe(a.tecnicoId) : null, clienteDe(a.clienteId)].filter(Boolean).join(" · ")}
                        </span>
                      </Link>
                      {paso ? (
                        <button
                          type="button"
                          onClick={async () => setError(await demo.cambiarEstadoActividad(a.id, paso.estado))}
                          className="shrink-0 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          aria-label={`${paso.texto}: ${a.titulo}`}
                        >
                          {paso.texto}
                        </button>
                      ) : (
                        <EstadoActividadBadge estado={a.estado} className="hidden min-[400px]:inline-flex" />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
