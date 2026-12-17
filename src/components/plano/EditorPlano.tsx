"use client";

/**
 * Editor del plano de instalación (pedido de Magno): pantalla completa sobre el formato.
 * 1. Se sube o se toma la foto del plano.
 * 2. Se elige en la paleta un equipo (y se toca el plano para colocarlo) o un cable (y se toca
 *    punto a punto su recorrido; «Terminar cable»). Con «Mover» se arrastran los equipos; una
 *    cámara se gira con su asa. Lo seleccionado se borra o se le pone una nota.
 * 3. «Guardar plano» genera la imagen con la leyenda (./dibujo.ts) y la entrega a quien lo abrió
 *    (el anexo del documento), junto con el dibujo para volver a editarlo.
 * Modelo y reglas: @/nucleo/plano.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as EventoPuntero } from "react";
import { createPortal } from "react-dom";
import { Camera, Check, ImagePlus, Loader2, Minus, MousePointer2, Plus, Redo2, Spline, Trash2, Undo2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { comprimirImagen } from "@/nucleo/imagenes";
import {
  TIPOS_CABLE,
  TIPOS_EQUIPO,
  enPlano,
  leyenda,
  metrosCable,
  planoVacio,
  siguienteEtiqueta,
  tipoCable,
  tipoEquipo,
  borrarEquipo,
  moverEquipo,
  type Plano,
  type Punto,
  type PuntoCable,
} from "@/nucleo/plano";
import { cn } from "@/lib/utils";

import { asaGiro, cono, exportarPlano, icono, medidas, pastilla, trazoCable } from "./dibujo";

type Modo = { k: "mover" } | { k: "equipo"; tipo: string } | { k: "cable"; tipo: string };
type Seleccion = { k: "equipo"; id: string } | { k: "cable"; id: string } | null;
type Arrastre = { k: "mover"; id: string; movido: boolean } | { k: "girar"; id: string } | null;

const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const FAMILIAS: { clave: string; nombre: string }[] = [
  { clave: "video", nombre: "Video" },
  { clave: "intrusion", nombre: "Alarma" },
  { clave: "acceso", nombre: "Acceso" },
  { clave: "red", nombre: "Red" },
];

export interface PlanoGuardado {
  src: string;
  bytes: number;
  plano: Plano;
}

export function EditorPlano({ inicial, titulo, onGuardar, onCerrar }: { inicial?: Plano; titulo?: string; onGuardar: (r: PlanoGuardado) => void; onCerrar: () => void }) {
  const [plano, setPlano] = useState<Plano | null>(inicial ?? null);
  const [atras, setAtras] = useState<Plano[]>([]);
  const [adelante, setAdelante] = useState<Plano[]>([]);
  const [modo, setModo] = useState<Modo>({ k: "equipo", tipo: "domo" });
  const [sel, setSel] = useState<Seleccion>(null);
  const [enCurso, setEnCurso] = useState<PuntoCable[] | null>(null);
  const [zoom, setZoom] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [caja, setCaja] = useState({ w: 0, h: 0 });
  const area = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const arrastre = useRef<Arrastre>(null);
  // Al soltar un arrastre el navegador dispara un clic: no debe colocar otro equipo
  const recienArrastrado = useRef(false);
  const foto = useRef<HTMLInputElement>(null);
  const camara = useRef<HTMLInputElement>(null);

  // Tamaño disponible para el plano (se ajusta al girar el celular o cambiar la ventana)
  const sinPlano = plano === null;
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setCaja({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sinPlano]);

  // Sin desplazar la página de fondo mientras el editor está abierto
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);

  /** Cambia el plano guardando el estado anterior para «Deshacer». */
  const cambiar = useCallback(
    (f: (p: Plano) => Plano) => {
      setPlano((p) => {
        if (!p) return p;
        setAtras((a) => [...a.slice(-49), p]);
        setAdelante([]);
        return f(p);
      });
    },
    [],
  );

  const deshacer = () => {
    if (enCurso?.length) return setEnCurso(enCurso.length > 1 ? enCurso.slice(0, -1) : null);
    const prev = atras[atras.length - 1];
    if (!prev || !plano) return;
    setAdelante((x) => [plano, ...x]);
    setAtras((a) => a.slice(0, -1));
    setPlano(prev);
    setSel(null);
  };
  const rehacer = () => {
    const sig = adelante[0];
    if (!sig || !plano) return;
    setAtras((a) => [...a, plano]);
    setAdelante((x) => x.slice(1));
    setPlano(sig);
  };

  const elegirFoto = async (lista: FileList | null) => {
    const f = lista?.[0];
    if (!f) return;
    setCargando(true);
    setAviso("");
    try {
      const src = await comprimirImagen(f, 1600, 0.82);
      const img = await new Promise<HTMLImageElement>((ok, mal) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => mal(new Error("No se pudo abrir la imagen"));
        i.src = src;
      });
      setPlano(planoVacio(src, img.naturalWidth, img.naturalHeight));
      setAtras([]);
      setAdelante([]);
    } catch {
      setAviso("No se pudo abrir esa imagen. Prueba con una foto JPG o PNG del plano (si es PDF, toma una captura de pantalla).");
    } finally {
      setCargando(false);
      if (foto.current) foto.current.value = "";
      if (camara.current) camara.current.value = "";
    }
  };

  // Tamaño en pantalla: la foto cabe completa en el área y el zoom la agranda (con desplazamiento)
  const escalaBase = plano && caja.w && caja.h ? Math.min(caja.w / plano.ancho, caja.h / plano.alto) : 0;
  const escala = escalaBase * zoom;
  const u = escala ? 1 / escala : 1; // unidades del viewBox por px de pantalla
  const m = medidas(u);

  const punto = (e: { clientX: number; clientY: number }): Punto | null => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return enPlano({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  const tocarPlano = (e: EventoPuntero<SVGSVGElement>) => {
    if (!plano || arrastre.current) return;
    if (recienArrastrado.current) {
      recienArrastrado.current = false;
      return;
    }
    const p = punto(e);
    if (!p) return;
    if (modo.k === "equipo") {
      const t = tipoEquipo(modo.tipo)!;
      const id = uid("eq");
      cambiar((x) => ({ ...x, equipos: [...x.equipos, { id, tipo: t.clave, x: p.x, y: p.y, etiqueta: siguienteEtiqueta(t.prefijo, x.equipos), ...(t.conVision ? { angulo: 0 } : {}) }] }));
      setSel({ k: "equipo", id });
    } else if (modo.k === "cable") {
      setEnCurso((c) => [...(c ?? []), p]);
      setSel(null);
    } else {
      setSel(null);
    }
  };

  const terminarCable = useCallback(() => {
    if (!enCurso || modo.k !== "cable") return;
    if (enCurso.length >= 2) {
      const id = uid("cb");
      const tipo = modo.tipo;
      const puntos = enCurso;
      cambiar((x) => ({ ...x, cables: [...x.cables, { id, tipo, puntos }] }));
      setSel({ k: "cable", id });
    }
    setEnCurso(null);
  }, [enCurso, modo, cambiar]);

  const borrarSeleccion = useCallback(() => {
    if (!sel) return;
    cambiar((x) => (sel.k === "equipo" ? borrarEquipo(x, sel.id) : { ...x, cables: x.cables.filter((c) => c.id !== sel.id) }));
    setSel(null);
  }, [sel, cambiar]);

  // Teclado: Supr borra, Esc cancela, Enter termina el cable, Ctrl+Z deshace
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.key === "Escape") {
        if (enCurso) setEnCurso(null);
        else if (sel) setSel(null);
      } else if (e.key === "Enter" && enCurso) terminarCable();
      else if ((e.key === "Delete" || e.key === "Backspace") && sel) borrarSeleccion();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) rehacer();
        else deshacer();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const empezarArrastre = (e: EventoPuntero, a: NonNullable<Arrastre>) => {
    e.stopPropagation();
    if (enCurso) return;
    arrastre.current = a;
    setSel({ k: "equipo", id: a.id });
    if (plano) {
      // Un solo paso de «Deshacer» por arrastre
      setAtras((x) => [...x.slice(-49), plano]);
      setAdelante([]);
    }
    svg.current?.setPointerCapture(e.pointerId);
  };

  const moverPuntero = (e: EventoPuntero<SVGSVGElement>) => {
    const a = arrastre.current;
    if (!a || !plano) return;
    const p = punto(e);
    if (!p) return;
    if (a.k === "mover") {
      a.movido = true;
      setPlano((x) => x && moverEquipo(x, a.id, p));
    } else {
      setPlano((x) => {
        if (!x) return x;
        return {
          ...x,
          equipos: x.equipos.map((q) => {
            if (q.id !== a.id) return q;
            const ang = (Math.atan2((p.y - q.y) * x.alto, (p.x - q.x) * x.ancho) * 180) / Math.PI;
            return { ...q, angulo: Math.round((ang + 360) % 360) };
          }),
        };
      });
    }
  };

  const soltar = (e: EventoPuntero<SVGSVGElement>) => {
    if (!arrastre.current) return;
    arrastre.current = null;
    recienArrastrado.current = true;
    setTimeout(() => (recienArrastrado.current = false), 300);
    if (svg.current?.hasPointerCapture(e.pointerId)) svg.current.releasePointerCapture(e.pointerId);
  };

  const filas = useMemo(() => (plano ? leyenda(plano) : []), [plano]);
  const eqSel = sel?.k === "equipo" ? plano?.equipos.find((e) => e.id === sel.id) : undefined;
  const cbSel = sel?.k === "cable" ? plano?.cables.find((c) => c.id === sel.id) : undefined;

  const guardar = async () => {
    if (!plano) return;
    setGuardando(true);
    setAviso("");
    try {
      const src = await exportarPlano(plano, { titulo: titulo ? `Plano de instalación · ${titulo}` : "Plano de instalación" });
      const bytes = Math.round(((src.length - src.indexOf(",") - 1) * 3) / 4);
      onGuardar({ src, bytes, plano });
    } catch (err) {
      setAviso(err instanceof Error ? err.message : "No se pudo generar la imagen del plano");
    } finally {
      setGuardando(false);
    }
  };

  const pista = enCurso
    ? `Toca el plano para seguir el recorrido (${enCurso.length} punto${enCurso.length === 1 ? "" : "s"}). «Terminar cable» al llegar.`
    : modo.k === "equipo"
      ? `Toca el plano donde va: ${tipoEquipo(modo.tipo)?.nombre.toLowerCase()}. Arrastra un equipo para moverlo.`
      : modo.k === "cable"
        ? `Toca punto a punto el recorrido del ${tipoCable(modo.tipo)?.nombre.toLowerCase()}.`
        : "Arrastra un equipo para moverlo; tócalo para borrarlo o ponerle una nota. Gira las cámaras con su asa.";

  const botonModo = (activo: boolean) =>
    cn(
      "flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors",
      activo ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
    );

  // En un portal: abierto desde el chat del asistente no queda atrapado en su contenedor
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Editor del plano de instalación" className="fixed inset-0 z-[70] flex flex-col bg-slate-100 text-slate-900" data-editor-plano>
      {/* Barra superior */}
      <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">Plano de instalación</p>
          {titulo && <p className="truncate text-[11px] text-slate-500">{titulo}</p>}
        </div>
        {plano && (
          <>
            <Button type="button" variant="ghost" size="icon" onClick={deshacer} disabled={!atras.length && !enCurso?.length} aria-label="Deshacer" title="Deshacer (Ctrl+Z)">
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={rehacer} disabled={!adelante.length} aria-label="Rehacer" title="Rehacer" className="hidden sm:inline-flex">
              <Redo2 className="h-4 w-4" />
            </Button>
          </>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onCerrar}>
          <X className="h-4 w-4" /> <span className="hidden sm:inline">Cancelar</span>
        </Button>
        {plano && (
          <Button type="button" size="sm" onClick={() => void guardar()} disabled={guardando || !!enCurso} data-plano-guardar>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Guardar plano
          </Button>
        )}
      </header>

      {!plano ? (
        // Paso 1: la foto del plano
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
            <ImagePlus className="mx-auto h-10 w-10 text-slate-400" aria-hidden />
            <div>
              <p className="font-medium">Sube la foto del plano</p>
              <p className="mt-1 text-sm text-slate-500">Una foto o imagen del plano del sitio (JPG o PNG). Después marcas encima dónde van las cámaras, los equipos y los cables.</p>
            </div>
            <input ref={foto} type="file" accept="image/*" className="sr-only" onChange={(e) => void elegirFoto(e.target.files)} data-plano-foto aria-label="Elegir la imagen del plano" />
            <input ref={camara} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void elegirFoto(e.target.files)} aria-label="Tomar foto del plano" />
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button type="button" onClick={() => foto.current?.click()} disabled={cargando}>
                {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Elegir imagen
              </Button>
              <Button type="button" variant="outline" onClick={() => camara.current?.click()} disabled={cargando} className="sm:hidden">
                <Camera className="h-4 w-4" /> Tomar foto
              </Button>
            </div>
            {aviso && (
              <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {aviso}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Paleta: abajo en el celular (desliza de lado), a la izquierda en escritorio */}
          <aside className="order-2 shrink-0 border-t border-slate-200 bg-white lg:order-1 lg:w-64 lg:overflow-y-auto lg:border-r lg:border-t-0">
            <div className="flex gap-1.5 overflow-x-auto p-2 lg:flex-col lg:overflow-visible lg:p-3" role="toolbar" aria-label="Herramientas del plano">
              <button type="button" className={botonModo(modo.k === "mover")} onClick={() => (setModo({ k: "mover" }), setEnCurso(null))} aria-pressed={modo.k === "mover"}>
                <MousePointer2 className="h-4 w-4" /> Mover
              </button>
              {FAMILIAS.map((f) => (
                <div key={f.clave} className="flex shrink-0 gap-1.5 lg:flex-col">
                  <p className="hidden pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500 lg:block">{f.nombre}</p>
                  {TIPOS_EQUIPO.filter((t) => t.familia === f.clave).map((t) => (
                    <button
                      key={t.clave}
                      type="button"
                      className={botonModo(modo.k === "equipo" && modo.tipo === t.clave)}
                      onClick={() => (setModo({ k: "equipo", tipo: t.clave }), setEnCurso(null))}
                      aria-pressed={modo.k === "equipo" && modo.tipo === t.clave}
                      data-plano-equipo={t.clave}
                    >
                      <IconoEquipo tipo={t.clave} color={t.color} className="h-6 w-6 shrink-0" />
                      <span className="whitespace-nowrap">{t.nombre}</span>
                    </button>
                  ))}
                </div>
              ))}
              <div className="flex shrink-0 gap-1.5 lg:flex-col">
                <p className="hidden pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500 lg:block">Cables</p>
                {TIPOS_CABLE.map((t) => (
                  <button
                    key={t.clave}
                    type="button"
                    className={botonModo(modo.k === "cable" && modo.tipo === t.clave)}
                    onClick={() => {
                      if (enCurso && modo.k === "cable" && modo.tipo !== t.clave) terminarCable();
                      setModo({ k: "cable", tipo: t.clave });
                    }}
                    aria-pressed={modo.k === "cable" && modo.tipo === t.clave}
                    data-plano-cable={t.clave}
                  >
                    <svg viewBox="0 0 20 8" className="h-3 w-5 shrink-0" aria-hidden>
                      <line x1="1" y1="4" x2="19" y2="4" stroke={t.color} strokeWidth="3" strokeDasharray={t.punteado ? "4 3" : undefined} strokeLinecap="round" />
                    </svg>
                    <span className="whitespace-nowrap">{t.nombre}</span>
                  </button>
                ))}
              </div>
            </div>
            {/* Leyenda y escala (en escritorio; en el celular va en la franja de abajo del plano) */}
            <div className="hidden space-y-3 border-t border-slate-100 p-3 lg:block">
              <Leyenda filas={filas} />
              <Escala plano={plano} cambiar={cambiar} />
            </div>
          </aside>

          {/* Plano */}
          <main className="relative order-1 flex min-h-0 flex-1 flex-col lg:order-2">
            <p className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600" aria-live="polite" data-plano-pista>
              {pista}
            </p>
            <div ref={area} className="relative min-h-0 flex-1 overflow-auto bg-slate-200 p-2">
              {escala > 0 && (
                <div className="relative mx-auto" style={{ width: plano.ancho * escala, height: plano.alto * escala, marginTop: Math.max(0, (caja.h - plano.alto * escala) / 2) }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={plano.fondo} alt="Plano del sitio" className="pointer-events-none absolute inset-0 h-full w-full select-none" draggable={false} />
                  <svg
                    ref={svg}
                    viewBox={`0 0 ${plano.ancho} ${plano.alto}`}
                    className={cn("absolute inset-0 h-full w-full", modo.k === "mover" ? "cursor-default" : "cursor-crosshair")}
                    style={{ touchAction: modo.k === "mover" ? "pan-x pan-y" : "none" }}
                    onPointerUp={(e) => {
                      if (arrastre.current) soltar(e);
                    }}
                    onPointerMove={moverPuntero}
                    onPointerCancel={soltar}
                    onClick={(e) => tocarPlano(e as unknown as EventoPuntero<SVGSVGElement>)}
                    onDoubleClick={() => terminarCable()}
                    data-plano-lienzo
                  >
                    {/* Cables */}
                    {plano.cables.map((c) => {
                      const t = tipoCable(c.tipo);
                      if (!t) return null;
                      const d = trazoCable(c.puntos, plano.ancho, plano.alto);
                      const activo = sel?.k === "cable" && sel.id === c.id;
                      return (
                        <g key={c.id} data-plano-tramo={c.tipo}>
                          <path d={d} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={m.cable + 3 * u} strokeLinejoin="round" strokeLinecap="round" />
                          <path d={d} fill="none" stroke={t.color} strokeWidth={activo ? m.cable * 1.6 : m.cable} strokeDasharray={t.punteado ? `${10 * u} ${7 * u}` : undefined} strokeLinejoin="round" strokeLinecap="round" />
                          {/* Zona de toque ancha para seleccionarlo */}
                          <path
                            d={d}
                            fill="none"
                            stroke="transparent"
                            strokeWidth={m.toque}
                            onClick={(e) => {
                              if (modo.k !== "mover") return;
                              e.stopPropagation();
                              setSel({ k: "cable", id: c.id });
                            }}
                            style={{ cursor: modo.k === "mover" ? "pointer" : undefined }}
                          />
                        </g>
                      );
                    })}
                    {/* Cable en curso */}
                    {enCurso && modo.k === "cable" && (
                      <g pointerEvents="none">
                        <path d={trazoCable(enCurso, plano.ancho, plano.alto)} fill="none" stroke={tipoCable(modo.tipo)?.color} strokeWidth={m.cable} strokeDasharray={`${6 * u} ${4 * u}`} strokeLinecap="round" />
                        {enCurso.map((p, i) => (
                          <circle key={i} cx={p.x * plano.ancho} cy={p.y * plano.alto} r={4 * u} fill="#fff" stroke={tipoCable(modo.tipo)?.color} strokeWidth={2 * u} />
                        ))}
                      </g>
                    )}
                    {/* Conos de visión */}
                    {plano.equipos.map((e) => {
                      const t = tipoEquipo(e.tipo);
                      if (!t?.conVision) return null;
                      return <path key={`v-${e.id}`} d={cono(e, plano.ancho, plano.alto, m.alcance)} fill={t.color} fillOpacity={0.18} stroke={t.color} strokeOpacity={0.6} strokeWidth={1.2 * u} pointerEvents="none" />;
                    })}
                    {/* Equipos */}
                    {plano.equipos.map((e) => {
                      const t = tipoEquipo(e.tipo);
                      if (!t) return null;
                      const cx = e.x * plano.ancho;
                      const cy = e.y * plano.alto;
                      const activo = eqSel?.id === e.id;
                      const asa = t.conVision ? asaGiro(e, plano.ancho, plano.alto, m.alcance) : null;
                      return (
                        <g key={e.id} data-plano-marcador={e.etiqueta}>
                          {activo && <circle cx={cx} cy={cy} r={m.radio + 5 * u} fill="none" stroke="#0f172a" strokeWidth={2 * u} strokeDasharray={`${4 * u} ${3 * u}`} />}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={m.radio}
                            fill={t.color}
                            stroke="#fff"
                            strokeWidth={m.borde}
                            style={{ cursor: modo.k === "cable" ? "copy" : "grab", touchAction: "none" }}
                            onPointerDown={(ev) => {
                              // Trazando un cable, el equipo no se arrastra: el toque engancha el cable en él
                              if (modo.k !== "cable") empezarArrastre(ev, { k: "mover", id: e.id, movido: false });
                            }}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              if (modo.k === "cable") setEnCurso((c) => [...(c ?? []), { x: e.x, y: e.y, equipoId: e.id }]);
                            }}
                          />
                          {(() => {
                            const ic = icono(e.tipo, cx, cy, m.radio);
                            const pl = pastilla(e.etiqueta, cx, cy, m.radio, u);
                            return (
                              <g pointerEvents="none">
                                <path d={ic.d} transform={`translate(${ic.x} ${ic.y}) scale(${ic.escala})`} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
                                <rect x={pl.x} y={pl.y} width={pl.ancho} height={pl.alto} rx={pl.alto / 2} fill="#0f172a" stroke="#fff" strokeWidth={1.5 * u} />
                                <text x={pl.x + pl.ancho / 2} y={pl.y + pl.alto / 2 + 0.5 * u} textAnchor="middle" dominantBaseline="central" fontSize={pl.letra} fontWeight={700} fill="#fff">
                                  {e.etiqueta}
                                </text>
                              </g>
                            );
                          })()}
                          {e.nota && (
                            <text x={cx} y={cy + m.radio + 12 * u} textAnchor="middle" dominantBaseline="central" fontSize={m.letra} fontWeight={600} fill="#0f172a" stroke="#fff" strokeWidth={3 * u} paintOrder="stroke" pointerEvents="none">
                              {e.nota}
                            </text>
                          )}
                          {activo && asa && (
                            <g>
                              <line x1={cx} y1={cy} x2={asa.x} y2={asa.y} stroke="#0f172a" strokeWidth={1.5 * u} strokeDasharray={`${3 * u} ${3 * u}`} pointerEvents="none" />
                              <circle
                                cx={asa.x}
                                cy={asa.y}
                                r={m.asa}
                                fill="#fff"
                                stroke="#0f172a"
                                strokeWidth={2 * u}
                                style={{ cursor: "grab", touchAction: "none" }}
                                onPointerDown={(ev) => empezarArrastre(ev, { k: "girar", id: e.id })}
                                onClick={(ev) => ev.stopPropagation()}
                                aria-label={`Girar ${e.etiqueta}`}
                                data-plano-asa
                              />
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            {/* Zoom */}
            <div className="absolute right-3 top-10 flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              <button type="button" className="flex h-9 w-9 items-center justify-center hover:bg-slate-100 disabled:opacity-40" onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))} disabled={zoom >= 4} aria-label="Acercar">
                <Plus className="h-4 w-4" />
              </button>
              <button type="button" className="flex h-9 w-9 items-center justify-center border-t border-slate-200 hover:bg-slate-100 disabled:opacity-40" onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))} disabled={zoom <= 1} aria-label="Alejar">
                <Minus className="h-4 w-4" />
              </button>
            </div>

            {/* Barra contextual: cable en curso o lo seleccionado */}
            {(enCurso || eqSel || cbSel) && (
              <div className="absolute inset-x-2 bottom-2 mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg" data-plano-panel>
                {enCurso ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Spline className="h-4 w-4 text-slate-500" aria-hidden />
                    <span className="flex-1 text-xs text-slate-700">
                      {tipoCable(modo.k === "cable" ? modo.tipo : "")?.nombre} · {enCurso.length} punto{enCurso.length === 1 ? "" : "s"}
                    </span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEnCurso(null)}>
                      Cancelar
                    </Button>
                    <Button type="button" size="sm" onClick={terminarCable} disabled={enCurso.length < 2} data-plano-terminar>
                      <Check className="h-4 w-4" /> Terminar cable
                    </Button>
                  </div>
                ) : eqSel ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <IconoEquipo tipo={eqSel.tipo} color={tipoEquipo(eqSel.tipo)?.color ?? "#0f172a"} className="h-7 w-7 shrink-0" />
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-white">{eqSel.etiqueta}</span>
                      <span className="flex-1 truncate text-sm font-medium">{tipoEquipo(eqSel.tipo)?.nombre}</span>
                      <Button type="button" variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" onClick={borrarSeleccion} data-plano-borrar>
                        <Trash2 className="h-4 w-4" /> Borrar
                      </Button>
                      <Button type="button" variant="ghost" size="icon" onClick={() => setSel(null)} aria-label="Cerrar">
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                    <input
                      type="text"
                      value={eqSel.nota ?? ""}
                      maxLength={40}
                      placeholder="Nota (opcional): «Entrada principal»"
                      onFocus={() => plano && setAtras((a) => [...a.slice(-49), plano])}
                      onChange={(e) => setPlano((x) => x && { ...x, equipos: x.equipos.map((q) => (q.id === eqSel.id ? { ...q, nota: e.target.value || undefined } : q)) })}
                      className="h-9 w-full rounded-md border border-slate-300 px-2 text-sm"
                      aria-label={`Nota de ${eqSel.etiqueta}`}
                    />
                    {tipoEquipo(eqSel.tipo)?.conVision && (
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        Hacia dónde mira
                        <input
                          type="range"
                          min={0}
                          max={359}
                          value={eqSel.angulo ?? 0}
                          onPointerDown={() => plano && setAtras((a) => [...a.slice(-49), plano])}
                          onChange={(e) => setPlano((x) => x && { ...x, equipos: x.equipos.map((q) => (q.id === eqSel.id ? { ...q, angulo: Number(e.target.value) } : q)) })}
                          className="flex-1 accent-slate-900"
                        />
                      </label>
                    )}
                  </div>
                ) : cbSel ? (
                  <div className="flex items-center gap-2">
                    <svg viewBox="0 0 20 8" className="h-3 w-5 shrink-0" aria-hidden>
                      <line x1="1" y1="4" x2="19" y2="4" stroke={tipoCable(cbSel.tipo)?.color} strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    <span className="flex-1 truncate text-sm">
                      {tipoCable(cbSel.tipo)?.nombre}
                      {(() => {
                        const mt = metrosCable(cbSel, plano);
                        return mt !== null ? ` · ≈ ${Math.ceil(mt)} m` : "";
                      })()}
                    </span>
                    <Button type="button" variant="ghost" size="sm" className="text-red-700 hover:bg-red-50" onClick={borrarSeleccion}>
                      <Trash2 className="h-4 w-4" /> Borrar
                    </Button>
                    <Button type="button" variant="ghost" size="icon" onClick={() => setSel(null)} aria-label="Cerrar">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
            {aviso && (
              <p role="alert" className="absolute inset-x-2 top-10 mx-auto max-w-lg rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {aviso}
              </p>
            )}
          </main>

          {/* Leyenda y escala en el celular */}
          <details className="order-3 border-t border-slate-200 bg-white px-3 py-2 lg:hidden">
            <summary className="cursor-pointer text-xs font-medium text-slate-700">
              Leyenda · {plano.equipos.length} equipo{plano.equipos.length === 1 ? "" : "s"}, {plano.cables.length} cable{plano.cables.length === 1 ? "" : "s"}
            </summary>
            <div className="space-y-3 pt-2">
              <Leyenda filas={filas} />
              <Escala plano={plano} cambiar={cambiar} />
            </div>
          </details>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Ícono del equipo en su círculo de color (paleta, leyenda y panel). */
function IconoEquipo({ tipo, color, className }: { tipo: string; color: string; className?: string }) {
  const ic = icono(tipo, 12, 12, 10.5);
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx={12} cy={12} r={11} fill={color} />
      <path d={ic.d} transform={`translate(${ic.x} ${ic.y}) scale(${ic.escala})`} fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Leyenda({ filas }: { filas: ReturnType<typeof leyenda> }) {
  return (
    <div data-plano-leyenda>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Leyenda</p>
      {filas.length ? (
        <ul className="mt-1 space-y-1">
          {filas.map((f) => (
            <li key={f.clave} className="flex items-center gap-2 text-xs text-slate-700">
              {f.tipo === "equipo" ? (
                <IconoEquipo tipo={f.clave} color={f.color} className="h-5 w-5 shrink-0" />
              ) : (
                <svg viewBox="0 0 20 8" className="h-3 w-5 shrink-0" aria-hidden>
                  <line x1="1" y1="4" x2="19" y2="4" stroke={f.color} strokeWidth="3" strokeDasharray={tipoCable(f.clave)?.punteado ? "4 3" : undefined} strokeLinecap="round" />
                </svg>
              )}
              <span className="flex-1">{f.nombre}</span>
              <span className="font-medium tabular-nums">{f.tipo === "equipo" ? `× ${f.cantidad}` : f.metros !== undefined ? `≈ ${f.metros} m` : `${f.cantidad} tramo${f.cantidad === 1 ? "" : "s"}`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-slate-500">Aún no hay equipos ni cables.</p>
      )}
    </div>
  );
}

function Escala({ plano, cambiar }: { plano: Plano; cambiar: (f: (p: Plano) => Plano) => void }) {
  return (
    <label className="block text-xs text-slate-600">
      Ancho real del plano (opcional)
      <span className="mt-1 flex items-center gap-1.5">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step="0.5"
          value={plano.metrosAncho ?? ""}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            cambiar((p) => ({ ...p, metrosAncho: v > 0 ? v : undefined }));
          }}
          className="h-8 w-24 rounded-md border border-slate-300 px-2 text-sm"
          aria-label="Metros que mide el ancho del plano"
          data-plano-escala
        />
        metros · para estimar los metros de cable
      </span>
    </label>
  );
}
