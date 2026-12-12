"use client";

/**
 * Mini calendario del tablero (/app, arriba a la derecha): el mes con un punto en los días que
 * tienen actividades (las que el perfil puede ver). Un toque en un día abre ese día en
 * /app/calendario; las flechas cambian de mes sin salir del tablero.
 */
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { DIAS_CORTOS, cuadriculaMes, fechaColombia, nombreMes, sumarMeses } from "@/modulos/actividades/fechas";
import { abierta } from "@/modulos/actividades/reglas";
import { useDemo } from "@/nucleo/datos/DemoProvider";

export function MiniCalendario({ className }: { className?: string }) {
  const demo = useDemo();
  const hoy = fechaColombia();
  const [fecha, setFecha] = useState(hoy);
  const mes = fecha.slice(0, 7);
  const semanas = cuadriculaMes(fecha);

  // Actividades por día (abiertas y totales) del mes visible
  const porDia = new Map<string, { total: number; abiertas: number }>();
  for (const a of demo.actividadesVisibles) {
    if (a.estado === "cancelada") continue;
    const c = porDia.get(a.fecha) ?? { total: 0, abiertas: 0 };
    c.total++;
    if (abierta(a)) c.abiertas++;
    porDia.set(a.fecha, c);
  }
  const delMes = Array.from(porDia.entries()).filter(([f]) => f.startsWith(mes));
  const pendientesMes = delMes.reduce((n, [, c]) => n + c.abiertas, 0);
  const hoyN = porDia.get(hoy)?.total ?? 0;

  return (
    <section aria-label="Calendario" className={cn("rounded-xl border border-slate-200 bg-white p-3 shadow-sm", className)}>
      <div className="flex items-center justify-between gap-2">
        <Link href={`/app/calendario?fecha=${fecha}`} className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-sotec-greenDeep">
          <CalendarDays className="h-4 w-4 shrink-0 text-sotec-greenDeep" aria-hidden />
          <span className="truncate">{nombreMes(fecha).replace(/^./, (x) => x.toUpperCase())}</span>
        </Link>
        <div className="flex items-center">
          <button type="button" onClick={() => setFecha((f) => sumarMeses(f, -1))} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Mes anterior">
            <ChevronLeft className="h-4 w-4" />
          </button>
          {mes !== hoy.slice(0, 7) && (
            <button type="button" onClick={() => setFecha(hoy)} className="rounded-md px-1.5 py-1 text-xs font-medium text-sotec-greenDeep hover:bg-slate-100">
              Hoy
            </button>
          )}
          <button type="button" onClick={() => setFecha((f) => sumarMeses(f, 1))} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Mes siguiente">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-7 text-center text-[10px] font-medium uppercase text-slate-400" aria-hidden>
        {DIAS_CORTOS.map((d) => (
          <span key={d}>{d.slice(0, 2)}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-y-0.5 text-center">
        {semanas.flat().map((f) => {
          const c = porDia.get(f);
          const esHoy = f === hoy;
          const fuera = !f.startsWith(mes);
          return (
            <Link
              key={f}
              href={`/app/calendario?vista=dia&fecha=${f}`}
              aria-label={`${f}${c ? ` · ${c.total} actividad(es)` : ""}`}
              className={cn(
                "relative mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs tabular-nums transition hover:bg-sotec-soft",
                fuera ? "text-slate-300" : "text-slate-700",
                esHoy && "bg-sotec font-semibold text-white hover:bg-black",
              )}
            >
              {Number(f.slice(8))}
              {c && <span className={cn("absolute bottom-0.5 h-1 w-1 rounded-full", esHoy ? "bg-sotec-green" : c.abiertas ? "bg-amber-400" : "bg-emerald-500")} aria-hidden />}
            </Link>
          );
        })}
      </div>

      <Link href="/app/calendario" className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-600 hover:bg-sotec-soft">
        <span>
          {hoyN ? `${hoyN} hoy` : "Nada hoy"} · {pendientesMes} pendiente(s) en el mes
        </span>
        <ArrowRight className="h-3.5 w-3.5 text-sotec-greenDeep" aria-hidden />
      </Link>
    </section>
  );
}
