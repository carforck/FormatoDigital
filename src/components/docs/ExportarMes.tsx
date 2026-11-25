"use client";

/**
 * «Exportar mes» (pedido de Magno), desde /app/documentos: elige mes, formato, cliente, proyecto
 * y estados (por defecto aprobados y cerrados) entre los documentos que el perfil puede ver, y:
 *   - «Imprimir el mes»: abre /imprimir?mes=… con todas las hojas en un solo documento.
 *   - «Descargar ZIP»: un PDF por documento (<CODIGO>_<cliente>_<fecha>.pdf) e indice.csv en
 *     ControlOne_<AAAA-MM>.zip, generado aquí mismo en el navegador, con avance y «Cancelar».
 * Las claves del acta van enmascaradas salvo que quien exporta pueda verlas y marque la casilla.
 * Reglas y nombres: @/nucleo/exportar; PDF y ZIP: @/nucleo/exportar-pdf.
 */
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download, Loader2, Printer, X } from "lucide-react";

import { HojasDocumento } from "@/components/docs/HojasDocumento";
import { Button } from "@/components/ui/button";
import { fondoQueCierra, useModal } from "@/components/ui/useModal";
import { equiposAtendidos, equiposIdsDe } from "@/modulos/equipos/logica";
import { TIPOS_DOC, cantidadDoc, formatoDe } from "@/modulos/registro";
import { ETIQUETA_ESTADO } from "@/nucleo/catalogos";
import { hoy, useDemo } from "@/nucleo/datos/DemoProvider";
import {
  AVISO_EXPORTAR,
  ESTADOS_EXPORTAR,
  MAXIMO_EXPORTAR,
  csvIndice,
  filasIndice,
  mesesCon,
  nombrePdf,
  nombreZip,
  nombresUnicos,
  papelDe,
  paraLote,
  puedeRevelarAlguno,
  queryExportar,
  seleccionarMes,
  tituloMes,
  type FiltrosExportar,
} from "@/nucleo/exportar";
import { abrirImpresion } from "@/nucleo/impresion";
import type { Documento, Estado, TipoDoc } from "@/nucleo/tipos";

interface Props {
  onCerrar: () => void;
  /** Filtros del listado al abrir (se proponen los mismos). */
  inicial?: Partial<FiltrosExportar>;
}

/** «octubre de 2026». */
function nombreMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
}

type Fase = { tipo: "listo" } | { tipo: "generando"; hecho: number; total: number; actual: string } | { tipo: "hecho"; url: string; nombre: string; n: number } | { tipo: "error"; texto: string };

export function ExportarMes({ onCerrar, inicial }: Props) {
  const demo = useDemo();
  const router = useRouter();
  const u = demo.usuario!;
  const idTitulo = useId();
  const meses = mesesCon(demo.visibles);
  const actualMes = hoy().slice(0, 7);
  const [mes, setMes] = useState(inicial?.mes || (meses.some((m) => m.mes === actualMes) ? actualMes : (meses[0]?.mes ?? actualMes)));
  const [tipo, setTipo] = useState<TipoDoc | "">(inicial?.tipo ?? "");
  const [clienteId, setClienteId] = useState(inicial?.clienteId ?? "");
  const [proyectoId, setProyectoId] = useState(inicial?.proyectoId ?? "");
  const [estados, setEstados] = useState<Estado[]>(ESTADOS_EXPORTAR);
  const [revelar, setRevelar] = useState(false);
  const [fase, setFase] = useState<Fase>({ tipo: "listo" });
  const generando = fase.tipo === "generando";

  // Escenario oculto donde se dibuja cada documento antes de pasarlo a PDF
  const [enEscena, setEnEscena] = useState<{ doc: Documento; verSensibles: boolean } | null>(null);
  const escena = useRef<HTMLDivElement>(null);
  const cancelado = useRef(false);
  const urlHecha = useRef<string | null>(null);

  const cerrar = () => {
    cancelado.current = true;
    onCerrar();
  };
  const dialogo = useModal<HTMLDivElement>(cerrar);
  const fondo = fondoQueCierra(generando ? () => {} : cerrar);
  // La URL del ZIP se libera al cerrar
  useEffect(
    () => () => {
      cancelado.current = true;
      if (urlHecha.current) URL.revokeObjectURL(urlHecha.current);
    },
    [],
  );

  const filtros: FiltrosExportar = { mes, tipo, clienteId, proyectoId, estados };
  const seleccion = seleccionarMes(u, demo.visibles, filtros);
  const demasiados = seleccion.length > MAXIMO_EXPORTAR;
  const ofrecerClaves = puedeRevelarAlguno(u, seleccion);
  const tipos = TIPOS_DOC.filter((t) => demo.visibles.some((d) => d.tipo === t));
  const proyectos = demo.proyectosVisibles.filter((p) => !clienteId || p.clienteId === clienteId);
  const autor = (id: string) => demo.usuarios.find((x) => x.id === id)?.nombre ?? "—";
  const sel = "w-full rounded-md border border-slate-200 bg-white px-2 py-2 text-sm";

  const imprimir = () => {
    cancelado.current = true;
    abrirImpresion(router, { lote: queryExportar(filtros, revelar && ofrecerClaves), titulo: tituloMes(mes) });
  };

  /** Dibuja el documento en el escenario y espera a que esté listo (fotos y fuentes). */
  const dibujar = async (doc: Documento, verSensibles: boolean): Promise<HTMLElement> => {
    setEnEscena({ doc, verSensibles });
    const { esperarImagenes } = await import("@/nucleo/exportar-pdf");
    const inicio = Date.now();
    for (;;) {
      const el = escena.current?.querySelector<HTMLElement>(`[data-escena="${CSS.escape(doc.id)}"]`);
      if (el?.querySelector(".doc-print")) {
        await esperarImagenes(el);
        return el;
      }
      if (Date.now() - inicio > 10000) throw new Error(`No se pudo dibujar ${doc.codigo}`);
      await new Promise((r) => setTimeout(r, 30));
    }
  };

  const descargarZip = async () => {
    if (!seleccion.length || demasiados) return;
    cancelado.current = false;
    const docs = seleccion;
    const nombres = nombresUnicos(docs.map(nombrePdf));
    const archivos: { nombre: string; datos: ArrayBuffer }[] = [];
    try {
      const { pdfDeHojas, armarZip, descargar, Cancelado } = await import("@/nucleo/exportar-pdf");
      try {
        for (let i = 0; i < docs.length; i++) {
          if (cancelado.current) throw new Cancelado();
          const d = docs[i];
          setFase({ tipo: "generando", hecho: i, total: docs.length, actual: d.codigo });
          const el = await dibujar(d, paraLote(u, d, revelar && ofrecerClaves).verSensibles);
          archivos.push({ nombre: nombres[i], datos: await pdfDeHojas(el, papelDe(d.tipo), () => cancelado.current) });
        }
        setFase({ tipo: "generando", hecho: docs.length, total: docs.length, actual: "indice.csv" });
        const blob = await armarZip(archivos, csvIndice(filasIndice(docs, autor, nombres)));
        if (cancelado.current) throw new Cancelado();
        const nombre = nombreZip(mes);
        if (urlHecha.current) URL.revokeObjectURL(urlHecha.current);
        urlHecha.current = descargar(blob, nombre);
        setFase({ tipo: "hecho", url: urlHecha.current, nombre, n: docs.length });
      } catch (e) {
        if (e instanceof Cancelado) setFase({ tipo: "listo" });
        else throw e;
      }
    } catch (e) {
      setFase({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo generar el ZIP" });
    } finally {
      setEnEscena(null);
    }
  };

  const cambiarEstado = (e: Estado) => setEstados((x) => (x.includes(e) ? x.filter((y) => y !== e) : [...x, e]));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" {...fondo}>
      <div ref={dialogo} role="dialog" aria-modal="true" aria-labelledby={idTitulo} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl outline-none sm:rounded-2xl" data-exportar-mes>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p id={idTitulo} className="font-semibold text-slate-900">
              Exportar mes
            </p>
            <p className="text-sm text-slate-500">Imprime o descarga en PDF los documentos del mes que puedes ver.</p>
          </div>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded p-1 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <fieldset disabled={generando} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-xs text-slate-500">Mes</span>
            <select className={sel} value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes">
              {!meses.some((m) => m.mes === mes) && <option value={mes}>{nombreMes(mes)}</option>}
              {meses.map((m) => (
                <option key={m.mes} value={m.mes}>
                  {nombreMes(m.mes)} ({m.n})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-xs text-slate-500">Formato</span>
            <select className={sel} value={tipo} onChange={(e) => setTipo(e.target.value as TipoDoc | "")} aria-label="Formato">
              <option value="">Todos los formatos</option>
              {tipos.map((t) => (
                <option key={t} value={t}>
                  {formatoDe(t).corto}
                </option>
              ))}
            </select>
          </label>
          {u.rol !== "cliente" && (
            <label className="block text-sm">
              <span className="text-xs text-slate-500">Cliente</span>
              <select
                className={sel}
                value={clienteId}
                onChange={(e) => {
                  setClienteId(e.target.value);
                  if (proyectoId && proyectoId !== "ninguno" && e.target.value && demo.proyectos.find((p) => p.id === proyectoId)?.clienteId !== e.target.value) setProyectoId("");
                }}
                aria-label="Cliente"
              >
                <option value="">Todos los clientes</option>
                {demo.clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm">
            <span className="text-xs text-slate-500">Proyecto</span>
            <select className={sel} value={proyectoId} onChange={(e) => setProyectoId(e.target.value)} aria-label="Proyecto">
              <option value="">Todos los proyectos</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} · {p.nombre}
                </option>
              ))}
              <option value="ninguno">Sin proyecto</option>
            </select>
          </label>
          <div className="sm:col-span-2">
            <p className="text-xs text-slate-500">Estados</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {(Object.keys(ETIQUETA_ESTADO) as Estado[]).map((e) => (
                <label key={e} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-xs has-[:checked]:border-sotec-greenDeep has-[:checked]:bg-sotec-soft">
                  <input type="checkbox" checked={estados.includes(e)} onChange={() => cambiarEstado(e)} className="h-3.5 w-3.5 accent-[#3F7A12]" />
                  {ETIQUETA_ESTADO[e]}
                </label>
              ))}
            </div>
          </div>
          {ofrecerClaves && (
            <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900 sm:col-span-2">
              <input type="checkbox" checked={revelar} onChange={(e) => setRevelar(e.target.checked)} className="mt-0.5" data-revelar-claves />
              <span>
                Incluir las claves del acta sin enmascarar. Por defecto salen como ●●●●; márcalo solo si el lote es para entregarlo a quien debe tenerlas.
              </span>
            </label>
          )}
        </fieldset>

        <p className="mt-3 text-sm text-slate-700" data-exportar-cuenta={seleccion.length}>
          {seleccion.length === 0 ? "No hay documentos con esos filtros." : `${seleccion.length} ${seleccion.length === 1 ? "documento" : "documentos"} de ${nombreMes(mes)}: ${resumen(seleccion)}.`}
        </p>
        {demasiados && (
          <p role="alert" className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Son más de {MAXIMO_EXPORTAR}: afina los filtros (formato, cliente o proyecto) para exportarlos en partes.
          </p>
        )}
        {!demasiados && seleccion.length > AVISO_EXPORTAR && (
          <p role="status" className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Son muchos documentos: el ZIP puede tardar varios minutos, sobre todo en el celular. Mantén la pantalla abierta.
          </p>
        )}

        {fase.tipo === "generando" && (
          <div className="mt-3 space-y-1.5" aria-live="polite">
            <div className="h-2 w-full overflow-hidden rounded bg-slate-200" role="progressbar" aria-label="Avance del ZIP" aria-valuemin={0} aria-valuemax={fase.total} aria-valuenow={fase.hecho}>
              <div className="h-2 rounded bg-sotec-greenDeep transition-[width]" style={{ width: `${Math.round((fase.hecho / Math.max(1, fase.total)) * 100)}%` }} />
            </div>
            <p className="flex items-center gap-1.5 text-xs text-slate-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Generando {Math.min(fase.hecho + 1, fase.total)} de {fase.total} · <span className="font-mono">{fase.actual}</span>
            </p>
          </div>
        )}
        {fase.tipo === "hecho" && (
          <p role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-zip-listo>
            Listo: {fase.nombre} con {fase.n} PDF e indice.csv.{" "}
            <a href={fase.url} download={fase.nombre} className="font-medium underline">
              Descargar de nuevo
            </a>
          </p>
        )}
        {fase.tipo === "error" && (
          <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {fase.texto}
          </p>
        )}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {generando ? (
            <Button
              variant="outline"
              onClick={() => {
                cancelado.current = true;
              }}
            >
              Cancelar
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={imprimir} disabled={!seleccion.length || demasiados}>
                <Printer className="h-4 w-4" aria-hidden /> Imprimir el mes
              </Button>
              <Button onClick={() => void descargarZip()} disabled={!seleccion.length || demasiados} className="bg-sotec text-white hover:bg-black">
                <Download className="h-4 w-4" aria-hidden /> Descargar ZIP
              </Button>
            </>
          )}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          El ZIP trae un PDF por documento ({"<código>_<cliente>_<fecha>.pdf"}) e indice.csv; se genera en este dispositivo. Para un PDF con texto seleccionable, usa «Imprimir el mes» y «Guardar como PDF».
        </p>
      </div>

      {/* Escenario: fuera de la pantalla, con el ancho de la hoja; aquí se dibuja cada documento para el PDF */}
      <div ref={escena} aria-hidden className="pointer-events-none fixed top-0" style={{ left: -10000, width: 816 }} data-escena-exportar>
        {enEscena && (
          <div key={enEscena.doc.id} data-escena={enEscena.doc.id} className="bg-white">
            <HojasDocumento doc={enEscena.doc} verSensibles={enEscena.verSensibles} config={demo.config} equipos={equiposAtendidos(equiposIdsDe(enEscena.doc), demo.equiposVisibles)} />
          </div>
        )}
      </div>
    </div>
  );
}

/** «2 reportes, 1 cotización». */
function resumen(docs: Documento[]): string {
  return TIPOS_DOC.map((t) => [t, docs.filter((d) => d.tipo === t).length] as const)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => cantidadDoc(t, n))
    .join(", ");
}
