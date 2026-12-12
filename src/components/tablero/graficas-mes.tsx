"use client";

/**
 * Gráficas por mes del tablero (`/app`): una por formato de documento, cada una con una forma
 * distinta (columnas apiladas por cliente, área, línea, piruletas, franja de calor o columnas)
 * y todas navegables: cada mes (y cada cliente) es un enlace al listado de /app/documentos con
 * ese filtro. Accesibles: cada marca lleva su dato en texto (etiqueta o aria-label), las de
 * varios clientes tienen leyenda con nombre y conteo, y «Ver tabla».
 *
 * Colores: el del formato (`infoDoc(t).color`) para una serie; los de cliente (`--cliente-N`,
 * globals.css, paleta validada) en orden fijo del directorio para varias.
 */
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Table2 } from "lucide-react";

import { IconoDoc } from "@/components/ui/icono-doc";
import { cn } from "@/lib/utils";
import { formatoDe, infoDoc } from "@/modulos/registro";
import type { TipoDoc } from "@/nucleo/tipos";

/** Color del cliente según su lugar en el directorio (no según su puesto en la gráfica). */
export const colorCliente = (indice: number) => (indice >= 0 && indice < 8 ? `var(--cliente-${indice + 1})` : "var(--cliente-otros)");

const NOMBRE = (t: TipoDoc) => formatoDe(t).plural.replace(/^./, (x) => x.toUpperCase());
/** Altura máxima de una marca (en % del área): deja aire para la etiqueta de arriba. */
const TOPE = 78;

export type FormaGrafica = "columnas" | "area" | "linea" | "piruli" | "calor";
export interface PuntoMes {
  clave: string;
  etiqueta: string;
  n: number;
}

/** Encabezado de la tarjeta: ícono del formato, nombre y total; enlace al listado del formato. */
function Cabecera({ tipo, detalle, href, extra }: { tipo: TipoDoc; detalle: string; href: string; extra?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <Link href={href} className="group flex min-w-0 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: infoDoc(tipo).color }}>
          <IconoDoc tipo={tipo} className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1 font-semibold text-slate-900 group-hover:underline">
            <span className="truncate">{NOMBRE(tipo)}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-sotec-greenDeep" aria-hidden />
          </span>
          <span className="block text-xs text-slate-500">{detalle}</span>
        </span>
      </Link>
      {extra}
    </div>
  );
}

/** Fila de meses debajo del área de la gráfica. */
function Meses({ meses, activo }: { meses: { clave: string; etiqueta: string }[]; activo?: string }) {
  return (
    <div className="mt-1 flex" aria-hidden>
      {meses.map((m) => (
        <span key={m.clave} className={cn("flex-1 text-center text-[10px] capitalize", activo === m.clave ? "font-semibold text-slate-900" : "text-slate-500")}>
          {m.etiqueta}
        </span>
      ))}
    </div>
  );
}

/**
 * Un formato por mes con la forma elegida. Cada mes es un enlace (toda la columna es zona de
 * toque, más grande que la marca) al listado de ese formato en ese mes.
 */
export function GraficaTipo({ tipo, forma = "columnas", meses, activo, hrefMes, hrefTodo }: { tipo: TipoDoc; forma?: FormaGrafica; meses: PuntoMes[]; activo?: string; hrefMes: (clave: string) => string; hrefTodo: string }) {
  const color = infoDoc(tipo).color;
  const max = Math.max(1, ...meses.map((m) => m.n));
  const total = meses.reduce((a, m) => a + m.n, 0);
  const nombre = NOMBRE(tipo);
  const h = (n: number) => (n / max) * TOPE;
  const x = (i: number) => ((i + 0.5) / meses.length) * 100;
  // Pico del período: la única etiqueta destacada en las formas de línea
  const pico = meses.reduce((a, m, i) => (m.n > meses[a].n ? i : a), 0);
  const puntos = meses.map((m, i) => `${x(i)},${100 - h(m.n)}`).join(" ");

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-grafica-tipo={tipo} data-forma={forma}>
      <Cabecera tipo={tipo} href={hrefTodo} detalle={`${total} en los últimos ${meses.length} meses`} />

      {forma === "calor" ? (
        // Franja de calor: un tono, de claro (pocos) a intenso (muchos)
        <div className="mt-4 flex flex-1 flex-col justify-end">
          <div className="flex gap-1.5" role="list" aria-label={`${nombre} por mes`}>
            {meses.map((m) => (
              <Link
                key={m.clave}
                role="listitem"
                href={hrefMes(m.clave)}
                aria-label={`${nombre} de ${m.etiqueta}: ${m.n}`}
                title={`${m.etiqueta}: ${m.n}`}
                className={cn("flex flex-1 flex-col items-center gap-1 rounded-md p-0.5 transition hover:bg-slate-50", activo === m.clave && "ring-1 ring-slate-300")}
              >
                <span
                  className="block h-16 w-full rounded"
                  style={{ background: m.n ? `color-mix(in srgb, ${color} ${Math.round(25 + (m.n / max) * 75)}%, transparent)` : "rgb(148 163 184 / 0.08)" }}
                />
                <span className={cn("text-xs tabular-nums", m.n ? "font-semibold text-slate-800" : "text-slate-400")}>{m.n}</span>
              </Link>
            ))}
          </div>
          <Meses meses={meses} activo={activo} />
          <div className="mt-2 flex items-center justify-end gap-1.5 text-[10px] text-slate-500" aria-hidden>
            menos
            {[0.25, 0.5, 0.75, 1].map((k) => (
              <i key={k} className="h-2.5 w-4 rounded-sm" style={{ background: `color-mix(in srgb, ${color} ${Math.round(k * 100)}%, transparent)` }} />
            ))}
            más
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-end">
          <div className="relative h-32">
            {/* Línea base */}
            <span className="absolute inset-x-0 bottom-0 h-px bg-slate-200" aria-hidden />
            {/* Área y línea (SVG que se estira; el trazo no se deforma) */}
            {(forma === "area" || forma === "linea") && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
                {forma === "area" && <polygon points={`${x(0)},100 ${puntos} ${x(meses.length - 1)},100`} fill={color} fillOpacity={0.18} />}
                <polyline points={puntos} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
            {meses.map((m, i) => (
              <span key={m.clave} className="pointer-events-none absolute bottom-0 top-0" style={{ left: `${x(i)}%` }} aria-hidden>
                {forma === "columnas" && <span className="absolute bottom-0 left-0 block w-6 -translate-x-1/2 origin-bottom animate-grow-y rounded-t" style={{ height: `${m.n ? Math.max(3, h(m.n)) : 0}%`, background: color }} />}
                {forma === "piruli" && m.n > 0 && <span className="absolute bottom-0 left-0 block w-0.5 -translate-x-1/2 origin-bottom animate-grow-y" style={{ height: `${h(m.n)}%`, background: color }} />}
                {(forma === "piruli" || forma === "linea" || forma === "area") && (m.n > 0 || forma !== "piruli") && (
                  <span className="absolute left-0 block h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2" style={{ bottom: `${h(m.n)}%`, background: color, borderColor: "hsl(var(--card))" }} />
                )}
                {/* Etiqueta: columnas y piruletas con su número; línea y área, solo el pico (sin un número en cada punto) */}
                {(forma === "columnas" || forma === "piruli" ? m.n > 0 : i === pico && m.n > 0) && (
                  <span className="absolute left-0 -translate-x-1/2 text-[11px] font-semibold tabular-nums text-slate-700" style={{ bottom: `calc(${h(m.n)}% + 8px)` }}>
                    {m.n}
                  </span>
                )}
              </span>
            ))}
            {/* Zonas de toque: una por mes, todo el alto */}
            <div className="absolute inset-0 flex" role="list" aria-label={`${nombre} por mes`}>
              {meses.map((m) => (
                <Link
                  key={m.clave}
                  role="listitem"
                  href={hrefMes(m.clave)}
                  aria-label={`${nombre} de ${m.etiqueta}: ${m.n}`}
                  title={`${m.etiqueta}: ${m.n} · ver ${nombre.toLowerCase()}`}
                  className={cn("h-full flex-1 rounded-md transition hover:bg-slate-500/[0.07]", activo === m.clave && "bg-slate-500/[0.07]")}
                />
              ))}
            </div>
          </div>
          <Meses meses={meses} activo={activo} />
        </div>
      )}
    </section>
  );
}

export interface SerieCliente {
  /** Id del cliente; null = «Otros» (fuera de los 8 colores o sin cliente del directorio). */
  id: string | null;
  nombre: string;
  color: string;
  valores: number[];
}

/**
 * Columnas apiladas por cliente (reportes por mes y por cliente). Cada segmento abre el listado
 * del formato de ese cliente en ese mes; cada entrada de la leyenda, el de ese cliente.
 */
export function ColumnasClientes({ tipo, meses, series, activo, hrefSegmento, hrefSerie, hrefTodo }: { tipo: TipoDoc; meses: { clave: string; etiqueta: string }[]; series: SerieCliente[]; activo?: string; hrefSegmento: (id: string | null, mes: string) => string; hrefSerie: (id: string | null) => string; hrefTodo: string }) {
  const [resaltado, setResaltado] = useState<string | null | undefined>(undefined);
  const [tabla, setTabla] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const totales = meses.map((_, i) => series.reduce((a, s) => a + s.valores[i], 0));
  const max = Math.max(1, ...totales);
  const total = totales.reduce((a, b) => a + b, 0);
  const nombre = NOMBRE(tipo);
  const clave = (id: string | null) => id ?? "otros";
  const atenuado = (id: string | null) => resaltado !== undefined && resaltado !== id;

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm" data-grafica-tipo={tipo} data-forma="apiladas">
      <Cabecera
        tipo={tipo}
        href={hrefTodo}
        detalle={`${total} en los últimos ${meses.length} meses · por mes y por cliente`}
        extra={
          <button type="button" onClick={() => setTabla(!tabla)} aria-pressed={tabla} className="flex shrink-0 items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
            <Table2 className="h-3.5 w-3.5" aria-hidden /> {tabla ? "Ver gráfica" : "Ver tabla"}
          </button>
        }
      />

      {tabla ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1 font-medium">Cliente</th>
                {meses.map((m) => (
                  <th key={m.clave} className="py-1 text-right font-medium capitalize">
                    {m.etiqueta}
                  </th>
                ))}
                <th className="py-1 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {series.map((s) => (
                <tr key={clave(s.id)}>
                  <td className="py-1.5">
                    <Link href={hrefSerie(s.id)} className="flex items-center gap-1.5 hover:underline">
                      <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} /> {s.nombre}
                    </Link>
                  </td>
                  {s.valores.map((v, i) => (
                    <td key={meses[i].clave} className="py-1.5 text-right tabular-nums">
                      {v ? <Link href={hrefSegmento(s.id, meses[i].clave)} className="hover:underline">{v}</Link> : <span className="text-slate-300">0</span>}
                    </td>
                  ))}
                  <td className="py-1.5 text-right font-semibold tabular-nums">{s.valores.reduce((a, b) => a + b, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="relative mt-4 flex h-40 gap-2 border-b border-slate-200" onMouseLeave={() => setInfo(null)}>
            {meses.map((m, i) => (
              <div key={m.clave} className={cn("relative flex h-full flex-1 flex-col items-center justify-end rounded-t-md", activo === m.clave && "bg-slate-500/[0.07]")}>
                {totales[i] > 0 && (
                  <span className="mb-1 text-[11px] font-semibold tabular-nums text-slate-700" aria-hidden>
                    {totales[i]}
                  </span>
                )}
                <div className="flex w-full max-w-[36px] flex-col-reverse gap-[2px] origin-bottom animate-grow-y" style={{ height: `${(totales[i] / max) * TOPE}%` }}>
                  {series.map((s, k) => {
                    const v = s.valores[i];
                    if (!v) return null;
                    // El segmento de arriba lleva las puntas redondeadas
                    const arriba = series.slice(k + 1).every((o) => !o.valores[i]);
                    return (
                      <Link
                        key={clave(s.id)}
                        href={hrefSegmento(s.id, m.clave)}
                        aria-label={`${s.nombre}, ${m.etiqueta}: ${v} ${v === 1 ? "documento" : "documentos"}`}
                        onMouseEnter={() => (setResaltado(s.id), setInfo(`${s.nombre} · ${m.etiqueta}: ${v}`))}
                        onMouseLeave={() => setResaltado(undefined)}
                        onFocus={() => (setResaltado(s.id), setInfo(`${s.nombre} · ${m.etiqueta}: ${v}`))}
                        onBlur={() => setResaltado(undefined)}
                        className={cn("block min-h-[4px] w-full transition-opacity hover:brightness-110", arriba && "rounded-t", atenuado(s.id) && "opacity-30")}
                        style={{ flexGrow: v, flexBasis: 0, background: s.color }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <Meses meses={meses} activo={activo} />
          <p className="mt-1 h-4 text-center text-xs text-slate-600" aria-live="polite">
            {info ?? <span className="text-slate-400">Toca un color para ver solo los de ese cliente</span>}
          </p>
        </>
      )}

      {/* Leyenda: nombre y total de cada cliente; abre su listado */}
      <ul className="mt-3 flex flex-wrap gap-x-1 gap-y-1 border-t border-slate-100 pt-3" aria-label="Clientes">
        {series.map((s) => {
          const t = s.valores.reduce((a, b) => a + b, 0);
          return (
            <li key={clave(s.id)}>
              <Link
                href={hrefSerie(s.id)}
                onMouseEnter={() => setResaltado(s.id)}
                onMouseLeave={() => setResaltado(undefined)}
                onFocus={() => setResaltado(s.id)}
                onBlur={() => setResaltado(undefined)}
                className={cn("flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-slate-700 transition hover:bg-slate-100", atenuado(s.id) && "opacity-50")}
                data-cliente-leyenda={s.id ?? "otros"}
              >
                <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
                <span className="max-w-[180px] truncate">{s.nombre}</span>
                <span className="font-semibold tabular-nums">{t}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Barras horizontales por cliente, con el color de cada cliente; cada fila abre su listado. */
export function BarrasClientes({ filas }: { filas: { clave: string; nombre: string; valor: number; color: string; href: string }[] }) {
  const total = filas.reduce((a, f) => a + f.valor, 0);
  const max = Math.max(1, ...filas.map((f) => f.valor));
  return (
    <ul className="space-y-1">
      {filas.map((f) => (
        <li key={f.clave}>
          <Link href={f.href} className="group block rounded-md px-1.5 py-1.5 transition hover:bg-slate-50" data-cliente-barra={f.clave}>
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="flex min-w-0 items-center gap-1.5 text-slate-800 group-hover:underline">
                <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: f.color }} />
                <span className="truncate">{f.nombre}</span>
              </span>
              <span className="shrink-0 tabular-nums text-slate-500">
                <strong className="text-slate-900">{f.valor}</strong> · {total ? Math.round((f.valor / total) * 100) : 0} %
              </span>
            </span>
            <span className="mt-1 block h-2 rounded-full bg-slate-100">
              <span className="block h-2 origin-left animate-grow-x rounded-full" style={{ width: `${(f.valor / max) * 100}%`, background: f.color }} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
