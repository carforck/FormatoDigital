"use client";

/**
 * Calendario de actividades (/app/calendario): vistas de mes, semana y día, sin librerías.
 *
 * - Quien asigna (coordinación y administración) ve todo el equipo, filtra por técnico y
 *   crea, edita, reasigna o elimina; el técnico ve solo lo suyo y cambia su estado.
 * - Mes: cuadrícula accesible (role=grid) con foco itinerante; flechas mueven el día,
 *   Inicio/Fin van al lunes/domingo, RePág/AvPág cambian de mes y Enter abre la vista del día.
 *   Debajo, la agenda del día elegido (en el celular la cuadrícula solo muestra puntos).
 * - Query params (compartibles y los usa el aviso): ?vista=mes|semana|dia&fecha=AAAA-MM-DD
 *   &tecnico=<id>&actividad=<id> (abre esa actividad).
 * - Las fechas son de Colombia (@/modulos/actividades/fechas).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, UserRound } from "lucide-react";

import { PageHeader } from "@/components/ui/corporativo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DIAS_CORTOS,
  cuadriculaMes,
  diasSemana,
  esFecha,
  fechaBreve,
  fechaColombia,
  fechaLegible,
  inicioSemana,
  nombreMes,
  nombreSemana,
  sumarDias,
  sumarMeses,
} from "@/modulos/actividades/fechas";
import { delDia, puedeAsignarActividades } from "@/modulos/actividades/reglas";
import type { Actividad } from "@/modulos/actividades/tipos";
import { useDemo } from "@/nucleo/datos/DemoProvider";

import { AvisosEquipo } from "./AvisosEquipo";
import { DialogoActividad } from "./DialogoActividad";
import { PUNTO_ESTADO, TarjetaActividad } from "./piezas";

type Vista = "mes" | "semana" | "dia";
const VISTAS: { clave: Vista; nombre: string }[] = [
  { clave: "mes", nombre: "Mes" },
  { clave: "semana", nombre: "Semana" },
  { clave: "dia", nombre: "Día" },
];

/** Qué diálogo está abierto: una actividad existente o una nueva para un día. */
type Dialogo = { id: string } | { nueva: string } | null;

export function Calendario() {
  const demo = useDemo();
  const u = demo.usuario!;
  const asigna = puedeAsignarActividades(u);
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const hoy = fechaColombia();

  const [vista, setVista] = useState<Vista>(() => (["mes", "semana", "dia"].includes(params.get("vista") ?? "") ? (params.get("vista") as Vista) : "mes"));
  const [fecha, setFecha] = useState(() => (esFecha(params.get("fecha")) ? params.get("fecha")! : hoy));
  const [tecnico, setTecnico] = useState(() => (asigna ? params.get("tecnico") ?? "" : ""));
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Tras mover el día con el teclado, el foco sigue al día nuevo
  const enfocar = useRef(false);
  const grid = useRef<HTMLDivElement | null>(null);

  // La URL refleja la vista (se puede compartir y volver con el navegador)
  useEffect(() => {
    const q = new URLSearchParams();
    if (vista !== "mes") q.set("vista", vista);
    if (fecha !== hoy) q.set("fecha", fecha);
    if (tecnico) q.set("tecnico", tecnico);
    const nueva = q.toString();
    if (nueva !== new URLSearchParams(window.location.search).toString()) router.replace(nueva ? `${path}?${nueva}` : path, { scroll: false });
  }, [vista, fecha, tecnico, hoy, path, router]);

  // Enlace a una actividad (aviso de la campana o del celular): abre su día y su detalle
  const pedida = params.get("actividad");
  const atendida = useRef<string | null>(null);
  useEffect(() => {
    if (!pedida || atendida.current === pedida) return;
    const a = demo.actividadesVisibles.find((x) => x.id === pedida);
    if (a) {
      atendida.current = pedida;
      setFecha(a.fecha);
      setDialogo({ id: a.id });
    } else if (demo.listo && demo.actividades.length) {
      atendida.current = pedida;
      setAviso("Esa actividad ya no existe o no está asignada a ti.");
    }
  }, [pedida, demo.actividadesVisibles, demo.listo, demo.actividades.length]);

  // Modo empresa: trae el rango que se está mirando si aún no está cargado
  const { asegurarActividades } = demo;
  useEffect(() => {
    const desde = inicioSemana(`${sumarMeses(fecha, -1).slice(0, 7)}-01`);
    asegurarActividades(desde, sumarDias(desde, 120));
  }, [fecha, asegurarActividades]);

  const lista = useMemo(() => demo.actividadesVisibles.filter((a) => !tecnico || a.tecnicoId === tecnico), [demo.actividadesVisibles, tecnico]);
  const porDia = useMemo(() => {
    const m = new Map<string, Actividad[]>();
    for (const a of lista) m.set(a.fecha, [...(m.get(a.fecha) ?? []), a]);
    return m;
  }, [lista]);
  const del = useCallback((f: string) => delDia(porDia.get(f) ?? [], f), [porDia]);

  const nombreDe = (id: string) => (demo.usuarios.find((x) => x.id === id) ?? demo.tecnicosAsignables.find((x) => x.id === id))?.nombre.split(" ").slice(0, 2).join(" ") ?? "Técnico";
  const clienteDe = (id?: string) => (id ? demo.clientes.find((c) => c.id === id)?.nombre : undefined);
  const tarjeta = (a: Actividad, compacta = false) => (
    <TarjetaActividad key={a.id} a={a} compacta={compacta} tecnico={asigna ? nombreDe(a.tecnicoId) : undefined} cliente={clienteDe(a.clienteId)} onAbrir={() => setDialogo({ id: a.id })} />
  );

  const mover = (n: number) => setFecha((f) => (vista === "mes" ? sumarMeses(f, n) : vista === "semana" ? sumarDias(f, 7 * n) : sumarDias(f, n)));
  const titulo = vista === "mes" ? nombreMes(fecha) : vista === "semana" ? nombreSemana(fecha) : fechaLegible(fecha, true);

  // Teclado de la cuadrícula del mes (patrón «date grid» de WAI-ARIA)
  const teclas = (e: React.KeyboardEvent) => {
    const saltos: Record<string, () => string> = {
      ArrowLeft: () => sumarDias(fecha, -1),
      ArrowRight: () => sumarDias(fecha, 1),
      ArrowUp: () => sumarDias(fecha, -7),
      ArrowDown: () => sumarDias(fecha, 7),
      Home: () => inicioSemana(fecha),
      End: () => sumarDias(inicioSemana(fecha), 6),
      PageUp: () => sumarMeses(fecha, -1),
      PageDown: () => sumarMeses(fecha, 1),
    };
    if (saltos[e.key]) {
      e.preventDefault();
      enfocar.current = true;
      setFecha(saltos[e.key]());
    } else if (e.key === "Enter" && (e.target as HTMLElement).dataset.fecha) {
      e.preventDefault();
      setVista("dia");
    }
  };
  useEffect(() => {
    if (!enfocar.current) return;
    enfocar.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`button[data-fecha="${fecha}"]`)?.focus();
  }, [fecha]);

  const actividadAbierta = dialogo && "id" in dialogo ? demo.actividades.find((a) => a.id === dialogo.id) : undefined;
  const tecnicos = demo.tecnicosAsignables;
  const delElegido = del(fecha);

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Calendario"
        etiqueta="Actividades"
        descripcion={asigna ? "Asigna actividades a los técnicos por día; se les avisa el día anterior y el mismo día a las 8:00 a. m." : "Tus actividades asignadas por la coordinación. Marca su estado a medida que avanzas."}
        acciones={
          asigna ? (
            <Button onClick={() => setDialogo({ nueva: fecha < hoy ? hoy : fecha })}>
              <Plus className="h-4 w-4" /> Nueva actividad
            </Button>
          ) : undefined
        }
      />

      {aviso && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {aviso}
        </p>
      )}

      {/* Barra: hoy, anterior/siguiente, título, vista y filtro de técnico */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => setFecha(hoy)} aria-label="Ir a hoy">
            Hoy
          </Button>
          <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => mover(-1)} aria-label={vista === "mes" ? "Mes anterior" : vista === "semana" ? "Semana anterior" : "Día anterior"}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => mover(1)} aria-label={vista === "mes" ? "Mes siguiente" : vista === "semana" ? "Semana siguiente" : "Día siguiente"}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <h2 className="min-w-0 flex-1 basis-40 text-base font-semibold text-slate-900 sm:text-lg" aria-live="polite" data-titulo-calendario>
          {titulo}
        </h2>
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm" role="group" aria-label="Vista del calendario">
          {VISTAS.map((v) => (
            <button key={v.clave} type="button" onClick={() => setVista(v.clave)} aria-pressed={vista === v.clave} className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition sm:text-sm", vista === v.clave ? "bg-sotec text-white" : "text-slate-600 hover:bg-slate-100")}>
              {v.nombre}
            </button>
          ))}
        </div>
        {asigna && (
          <label className="flex min-w-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white py-0.5 pl-2.5 pr-1 shadow-sm">
            <UserRound className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
            <span className="sr-only">Técnico</span>
            <select value={tecnico} onChange={(e) => setTecnico(e.target.value)} className="min-w-0 max-w-[200px] bg-transparent py-1 text-xs font-medium text-slate-700 outline-none sm:text-sm" aria-label="Filtrar por técnico">
              <option value="">Todos los técnicos</option>
              {tecnicos.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {vista === "mes" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div ref={grid} role="grid" aria-label={`Actividades de ${nombreMes(fecha).toLowerCase()}`} onKeyDown={teclas} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div role="row" className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
              {DIAS_CORTOS.map((d) => (
                <div key={d} role="columnheader" className="py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {d}
                </div>
              ))}
            </div>
            {cuadriculaMes(fecha).map((semana) => (
              <div key={semana[0]} role="row" className="grid grid-cols-7 border-b border-slate-100 last:border-b-0">
                {semana.map((f) => {
                  const acts = del(f);
                  const otroMes = f.slice(0, 7) !== fecha.slice(0, 7);
                  const elegido = f === fecha;
                  return (
                    <div key={f} role="gridcell" aria-selected={elegido} className="min-w-0 border-r border-slate-100 last:border-r-0">
                      <button
                        type="button"
                        data-fecha={f}
                        tabIndex={elegido ? 0 : -1}
                        onClick={() => setFecha(f)}
                        onDoubleClick={() => setVista("dia")}
                        aria-label={`${fechaLegible(f)}${f === hoy ? " (hoy)" : ""}: ${acts.length ? `${acts.length} actividad${acts.length === 1 ? "" : "es"}` : "sin actividades"}`}
                        className={cn(
                          "flex h-16 w-full min-w-0 flex-col items-stretch gap-0.5 p-1 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sotec-greenDeep sm:h-24 lg:h-28",
                          elegido && "bg-sotec-soft",
                          otroMes && "opacity-50",
                        )}
                      >
                        <span className={cn("ml-auto flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums", f === hoy ? "bg-sotec font-semibold text-white" : "text-slate-700")}>{Number(f.slice(8))}</span>
                        {/* Celular: puntos; tableta y escritorio: hasta 2 títulos y «+N» */}
                        <span className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
                          {acts.slice(0, 4).map((a) => (
                            <span key={a.id} className={cn("h-1.5 w-1.5 rounded-full", PUNTO_ESTADO[a.estado])} />
                          ))}
                        </span>
                        <span className="hidden min-w-0 space-y-0.5 sm:block" aria-hidden>
                          {acts.slice(0, 2).map((a) => (
                            <span key={a.id} className={cn("flex min-w-0 items-center gap-1 rounded bg-slate-100 px-1 text-[11px] leading-4 text-slate-700", a.estado === "cancelada" && "line-through opacity-60")}>
                              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PUNTO_ESTADO[a.estado])} />
                              <span className="truncate">{a.horaInicio ? `${a.horaInicio} ` : ""}{a.titulo}</span>
                            </span>
                          ))}
                          {acts.length > 2 && <span className="block text-[11px] text-slate-500">+{acts.length - 2} más</span>}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {/* Agenda del día elegido */}
          <section aria-labelledby="agenda-dia" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 id="agenda-dia" className="text-sm font-semibold text-slate-900">
                {fechaLegible(fecha)}
                {fecha === hoy && <span className="ml-1 text-xs font-normal text-sotec-greenDeep">· hoy</span>}
              </h3>
              <button type="button" onClick={() => setVista("dia")} className="text-xs font-medium text-sotec-greenDeep hover:underline">
                Ver el día
              </button>
            </div>
            <ListaDia acts={delElegido} tarjeta={tarjeta} vacio={asigna ? () => setDialogo({ nueva: fecha }) : undefined} />
          </section>
        </div>
      )}

      {vista === "semana" && (
        <div className="grid gap-3 lg:grid-cols-7">
          {diasSemana(fecha).map((f) => (
            <section key={f} aria-label={fechaLegible(f)} className={cn("min-w-0 rounded-xl border bg-white p-2 shadow-sm", f === hoy ? "border-sotec-greenDeep" : "border-slate-200")}>
              <button type="button" onClick={() => (setFecha(f), setVista("dia"))} className="flex w-full items-baseline justify-between gap-1 rounded-md px-1 py-1 text-left hover:bg-slate-50">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{DIAS_CORTOS[(new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7]}</span>
                <span className={cn("text-sm font-semibold tabular-nums", f === hoy ? "text-sotec-greenDeep" : "text-slate-900")}>{fechaBreve(f)}</span>
              </button>
              <div className="mt-1 space-y-1.5">
                {del(f).map((a) => tarjeta(a, true))}
                {!del(f).length && <p className="px-1 py-2 text-xs text-slate-400">Sin actividades</p>}
              </div>
            </section>
          ))}
        </div>
      )}

      {vista === "dia" && (
        <section aria-label={fechaLegible(fecha, true)} className="space-y-2">
          <ListaDia acts={delElegido} tarjeta={tarjeta} vacio={asigna ? () => setDialogo({ nueva: fecha }) : undefined} />
        </section>
      )}

      <AvisosEquipo />

      {dialogo && (
        <DialogoActividad
          key={"id" in dialogo ? dialogo.id : `nueva-${dialogo.nueva}`}
          actividad={actividadAbierta}
          fecha={"nueva" in dialogo ? dialogo.nueva : actividadAbierta?.fecha ?? fecha}
          tecnicoId={tecnico || undefined}
          onCerrar={(guardada) => {
            setDialogo(null);
            if (guardada && esFecha(guardada.fecha)) setFecha(guardada.fecha);
          }}
        />
      )}
    </div>
  );
}

/** Actividades de un día en tarjetas; vacío: mensaje y, para quien asigna, «Asignar actividad». */
function ListaDia({ acts, tarjeta, vacio }: { acts: Actividad[]; tarjeta: (a: Actividad) => React.ReactNode; vacio?: () => void }) {
  if (!acts.length)
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center">
        <CalendarDays className="mx-auto h-6 w-6 text-slate-300" aria-hidden />
        <p className="mt-2 text-sm text-slate-500">Sin actividades este día.</p>
        {vacio && (
          <button type="button" onClick={vacio} className="mt-2 text-sm font-medium text-sotec-greenDeep hover:underline">
            Asignar actividad
          </button>
        )}
      </div>
    );
  return <div className="space-y-2" data-lista-dia>{acts.map((a) => tarjeta(a))}</div>;
}

