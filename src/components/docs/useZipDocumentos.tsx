"use client";

/**
 * Motor del ZIP de documentos (un PDF por documento, sus anexos e indice.csv), compartido por «Exportar mes»
 * y por la descarga de todo o de la selección en el listado de documentos.
 *
 * Cada documento se dibuja en un escenario fuera de la pantalla (`escena`, que el componente que
 * usa el hook debe montar), se pasa a PDF con html2canvas + jsPDF y se arma el ZIP en el navegador.
 * Los documentos anexos (reporte, cotización) van en anexos/<CÓDIGO>/.
 * Las claves del acta van enmascaradas salvo que se pida revelarlas y el perfil pueda verlas.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { HojasDocumento } from "@/components/docs/HojasDocumento";
import { equiposAtendidos, equiposIdsDe } from "@/modulos/equipos/logica";
import { anexosDe, bytesDeDataUrl } from "@/nucleo/anexos";
import { useDemo } from "@/nucleo/datos/DemoProvider";
import { csvIndice, etiquetaDoc, filasIndice, nombreAnexo, nombrePdf, nombresUnicos, papelDe, paraLote } from "@/nucleo/exportar";
import type { Documento } from "@/nucleo/tipos";

export type FaseZip = { tipo: "listo" } | { tipo: "generando"; hecho: number; total: number; actual: string } | { tipo: "hecho"; url: string; nombre: string; n: number } | { tipo: "error"; texto: string };

export function useZipDocumentos(): {
  fase: FaseZip;
  generando: boolean;
  /** Genera y descarga el ZIP con `docs` (en ese orden) con el nombre `nombre`. */
  generar: (docs: Documento[], nombre: string, revelarClaves?: boolean) => Promise<void>;
  /** Descarga el PDF de un documento con sus anexos unidos al final. */
  pdfConAnexos: (d: Documento) => Promise<void>;
  cancelar: () => void;
  reiniciar: () => void;
  /** Escenario oculto donde se dibuja cada documento: móntalo dentro del componente. */
  escena: ReactNode;
} {
  const demo = useDemo();
  const u = demo.usuario!;
  const [fase, setFase] = useState<FaseZip>({ tipo: "listo" });
  const [enEscena, setEnEscena] = useState<{ doc: Documento; verSensibles: boolean } | null>(null);
  const escenaRef = useRef<HTMLDivElement>(null);
  const cancelado = useRef(false);
  const urlHecha = useRef<string | null>(null);
  const autor = (id: string) => demo.usuarios.find((x) => x.id === id)?.nombre ?? "—";

  // Al desmontar: se cancela lo que esté en curso y se libera la URL del ZIP
  useEffect(
    () => () => {
      cancelado.current = true;
      if (urlHecha.current) URL.revokeObjectURL(urlHecha.current);
    },
    [],
  );

  /** Dibuja el documento en el escenario y espera a que esté listo (fotos y fuentes). */
  const dibujar = async (doc: Documento, verSensibles: boolean): Promise<HTMLElement> => {
    setEnEscena({ doc, verSensibles });
    const { esperarImagenes } = await import("@/nucleo/exportar-pdf");
    const inicio = Date.now();
    for (;;) {
      const el = escenaRef.current?.querySelector<HTMLElement>(`[data-escena="${CSS.escape(doc.id)}"]`);
      if (el?.querySelector(".doc-print")) {
        await esperarImagenes(el);
        return el;
      }
      if (Date.now() - inicio > 10000) throw new Error(`No se pudo dibujar ${doc.codigo}`);
      await new Promise((r) => setTimeout(r, 30));
    }
  };

  /** PDF de un documento (sus hojas dibujadas) con los anexos unidos al final. */
  const pdfDocumento = async (d: Documento, revelarClaves: boolean) => {
    const { pdfDeHojas, unirAnexos } = await import("@/nucleo/exportar-pdf");
    const el = await dibujar(d, paraLote(u, d, revelarClaves).verSensibles);
    const etiqueta = etiquetaDoc(d);
    const base = await pdfDeHojas(el, papelDe(d.tipo), () => cancelado.current, etiqueta);
    return unirAnexos(base, anexosDe(d), papelDe(d.tipo), etiqueta);
  };

  /** Descarga el PDF de un documento con sus anexos («PDF con anexos» del detalle y del listado). */
  const pdfConAnexos = async (d: Documento) => {
    if (fase.tipo === "generando") return;
    cancelado.current = false;
    try {
      setFase({ tipo: "generando", hecho: 0, total: 1, actual: d.codigo });
      const { descargar } = await import("@/nucleo/exportar-pdf");
      const { pdf } = await pdfDocumento(d, false);
      const nombre = nombrePdf(d);
      if (urlHecha.current) URL.revokeObjectURL(urlHecha.current);
      urlHecha.current = descargar(new Blob([pdf], { type: "application/pdf" }), nombre);
      setFase({ tipo: "listo" });
    } catch (e) {
      setFase({ tipo: "error", texto: e instanceof Error ? e.message : "No se pudo generar el PDF" });
    } finally {
      setEnEscena(null);
    }
  };

  const generar = async (docs: Documento[], nombre: string, revelarClaves = false) => {
    if (!docs.length) return;
    cancelado.current = false;
    const nombres = nombresUnicos(docs.map(nombrePdf));
    const archivos: { nombre: string; datos: ArrayBuffer }[] = [];
    try {
      const { armarZip, descargar, Cancelado } = await import("@/nucleo/exportar-pdf");
      try {
        for (let i = 0; i < docs.length; i++) {
          if (cancelado.current) throw new Cancelado();
          const d = docs[i];
          setFase({ tipo: "generando", hecho: i, total: docs.length, actual: d.codigo });
          // PDF del documento con sus anexos unidos; Word, Excel o lo que no se pudo unir va también suelto
          const { pdf, sinUnir } = await pdfDocumento(d, revelarClaves);
          archivos.push({ nombre: nombres[i], datos: pdf });
          for (const a of sinUnir) {
            if (a.src.startsWith("data:")) archivos.push({ nombre: `anexos/${d.codigo}/${nombreAnexo(d, a.nombre)}`, datos: bytesDeDataUrl(a.src).buffer as ArrayBuffer });
          }
        }
        setFase({ tipo: "generando", hecho: docs.length, total: docs.length, actual: "indice.csv" });
        const blob = await armarZip(archivos, csvIndice(filasIndice(docs, autor, nombres)));
        if (cancelado.current) throw new Cancelado();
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

  const escena = (
    // Fuera de la pantalla, con el ancho de la hoja carta
    <div ref={escenaRef} aria-hidden className="pointer-events-none fixed top-0" style={{ left: -10000, width: 816 }} data-escena-exportar>
      {enEscena && (
        <div key={enEscena.doc.id} data-escena={enEscena.doc.id} className="bg-white">
          <HojasDocumento doc={enEscena.doc} verSensibles={enEscena.verSensibles} config={demo.config} equipos={equiposAtendidos(equiposIdsDe(enEscena.doc), demo.equiposVisibles)} />
        </div>
      )}
    </div>
  );

  return {
    fase,
    generando: fase.tipo === "generando",
    generar,
    pdfConAnexos,
    cancelar: () => {
      cancelado.current = true;
    },
    reiniciar: () => setFase({ tipo: "listo" }),
    escena,
  };
}

/** Avance, listo o error del ZIP (la misma presentación en todas las pantallas). */
export function EstadoZip({ fase }: { fase: FaseZip }) {
  if (fase.tipo === "generando")
    return (
      <div className="space-y-1.5" aria-live="polite">
        <div className="h-2 w-full overflow-hidden rounded bg-slate-200" role="progressbar" aria-label="Avance del ZIP" aria-valuemin={0} aria-valuemax={fase.total} aria-valuenow={fase.hecho}>
          <div className="h-2 rounded bg-sotec-greenDeep transition-[width]" style={{ width: `${Math.round((fase.hecho / Math.max(1, fase.total)) * 100)}%` }} />
        </div>
        <p className="text-xs text-slate-600">
          Generando {Math.min(fase.hecho + 1, fase.total)} de {fase.total} · <span className="font-mono">{fase.actual}</span>
        </p>
      </div>
    );
  if (fase.tipo === "hecho")
    return (
      <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-zip-listo>
        Listo: {fase.nombre} con {fase.n} PDF e indice.csv.{" "}
        <a href={fase.url} download={fase.nombre} className="font-medium underline">
          Descargar de nuevo
        </a>
      </p>
    );
  if (fase.tipo === "error")
    return (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
        {fase.texto}
      </p>
    );
  return null;
}
