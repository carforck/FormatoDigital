"use client";

/**
 * «Documentos anexos» en el detalle de un reporte técnico o una cotización: lista con
 * descarga para todos los que ven el documento (también el cliente), y anexar o quitar para
 * quien puede (`puedeAnexar`: la administración, o el autor antes de que se apruebe).
 * Reglas y límites: @/nucleo/anexos.
 */
import { useRef, useState } from "react";
import { Download, FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ACEPTA, MAX_ANEXOS, MAX_BYTES_ANEXO, anexosDe, claseAnexo, leerArchivo, tamano, validarAnexos, type Anexo } from "@/nucleo/anexos";
import { ahora, useDemo } from "@/nucleo/datos/DemoProvider";
import { puedeAnexar } from "@/nucleo/permisos";
import { nombreAnexo } from "@/nucleo/exportar";
import type { Documento } from "@/nucleo/tipos";

const ICONO = { pdf: FileText, word: FileText, excel: FileSpreadsheet, imagen: FileImage, otro: Paperclip } as const;
const TONO = { pdf: "bg-red-50 text-red-700", word: "bg-sky-50 text-sky-800", excel: "bg-emerald-50 text-emerald-700", imagen: "bg-violet-50 text-violet-700", otro: "bg-slate-100 text-slate-600" } as const;

export function Anexos({ doc }: { doc: Documento }) {
  const demo = useDemo();
  const u = demo.usuario!;
  const anexos = anexosDe(doc);
  const puede = puedeAnexar(u, doc);
  const entrada = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);

  // Sin anexos y sin poder anexar: no se muestra nada
  if (!anexos.length && !puede) return null;

  const agregar = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const archivos = Array.from(lista);
    const { validos, avisos: av } = validarAnexos(archivos, anexos);
    setAvisos(av);
    if (!validos.length) return;
    setLeyendo(true);
    try {
      let actuales = anexos;
      for (const i of validos) {
        const f = archivos[i];
        const nuevo: Anexo = { id: `an-${Date.now().toString(36)}-${i}`, nombre: f.name, mime: f.type || "application/octet-stream", bytes: f.size, src: await leerArchivo(f), fecha: ahora(), porId: u.id };
        actuales = [...actuales, nuevo];
        const motivo = demo.anexar(doc.id, actuales, "Anexó documento", f.name);
        if (motivo) {
          setAvisos((x) => [...x, motivo]);
          break;
        }
      }
    } catch (e) {
      setAvisos((x) => [...x, e instanceof Error ? e.message : "No se pudo leer el archivo"]);
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  };

  const quitar = (a: Anexo) => {
    if (!window.confirm(`¿Quitar el anexo «${a.nombre}»?`)) return;
    const motivo = demo.anexar(
      doc.id,
      anexos.filter((x) => x.id !== a.id),
      "Quitó anexo",
      a.nombre,
    );
    setAvisos(motivo ? [motivo] : []);
  };

  return (
    <section aria-labelledby="anexos" className="print:hidden rounded-lg border border-slate-200 bg-white p-3" data-anexos={anexos.length}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="anexos" className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <Paperclip className="h-3.5 w-3.5" aria-hidden /> Documentos anexos · {anexos.length}
        </h2>
        {puede && (
          <>
            <input ref={entrada} type="file" multiple accept={ACEPTA} className="sr-only" onChange={(e) => void agregar(e.target.files)} data-anexar-input aria-label="Elegir archivos para anexar" />
            <Button size="sm" variant="outline" disabled={leyendo || anexos.length >= MAX_ANEXOS} onClick={() => entrada.current?.click()} data-anexar>
              {leyendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Paperclip className="h-4 w-4" aria-hidden />} Anexar documento
            </Button>
          </>
        )}
      </div>

      {anexos.length > 0 ? (
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {anexos.map((a) => {
            const c = claseAnexo(a.nombre);
            const Icono = ICONO[c];
            return (
              <li key={a.id} className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 px-2 py-1.5">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${TONO[c]}`}>
                  <Icono className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900" title={a.nombre}>
                    {a.nombre}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {tamano(a.bytes)} · {demo.usuarios.find((x) => x.id === a.porId)?.nombre ?? "—"}
                  </span>
                </span>
                <a href={a.src} download={nombreAnexo(doc, a.nombre)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900" title="Descargar" aria-label={`Descargar ${a.nombre}`}>
                  <Download className="h-4 w-4" />
                </a>
                {puede && (
                  <button type="button" onClick={() => quitar(a)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700" title="Quitar" aria-label={`Quitar ${a.nombre}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-slate-500">
          PDF, Word, Excel o imágenes · hasta {MAX_ANEXOS} archivos de {tamano(MAX_BYTES_ANEXO)} cada uno.
        </p>
      )}

      {avisos.length > 0 && (
        <ul role="alert" className="mt-2 space-y-0.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          {avisos.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
