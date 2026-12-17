"use client";

/**
 * «Documentos anexos» mientras se crea o edita un reporte técnico o una cotización (Generador):
 * siempre a la vista encima del formato, sin depender del paso del asistente. Edita
 * `datos.anexos` del documento en curso; los que ya estaban guardados se quitan desde el
 * detalle (la edición nunca los borra). Reglas y límites: @/nucleo/anexos.
 */
import { useRef, useState } from "react";
import { FileImage, FileSpreadsheet, FileText, Loader2, Map as IconoPlano, Paperclip, PenLine, X } from "lucide-react";

import { EditorPlano, type PlanoGuardado } from "@/components/plano/EditorPlano";
import { Button } from "@/components/ui/button";
import { ACEPTA, MAX_ANEXOS, MAX_BYTES_ANEXO, claseAnexo, leerArchivo, tamano, validarAnexos, type Anexo } from "@/nucleo/anexos";
import { ahora, useDemo } from "@/nucleo/datos/DemoProvider";
import { nombrePlano, resumenPlano } from "@/nucleo/plano";

const ICONO = { pdf: FileText, word: FileText, excel: FileSpreadsheet, imagen: FileImage, otro: Paperclip } as const;

export function EditorAnexos({
  anexos,
  guardados,
  onCambiar,
  titulo,
}: {
  anexos: Anexo[];
  /** Ids ya guardados en el documento (no se quitan aquí). */
  guardados: Set<string>;
  onCambiar: (a: Anexo[]) => void;
  /** Cliente o sitio, para el título del plano de instalación. */
  titulo?: string;
}) {
  const demo = useDemo();
  const entrada = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  /** Plano abierto en el editor: «nuevo» o el id del anexo que se vuelve a editar. */
  const [plano, setPlano] = useState<"nuevo" | string | null>(null);
  const editando = plano && plano !== "nuevo" ? anexos.find((a) => a.id === plano) : undefined;

  const guardarPlano = ({ src, bytes, plano: dibujo }: PlanoGuardado) => {
    if (editando) onCambiar(anexos.map((a) => (a.id === editando.id ? { ...a, src, bytes, plano: dibujo, fecha: ahora(), porId: demo.usuario?.id ?? a.porId } : a)));
    else onCambiar([...anexos, { id: `an-${Date.now().toString(36)}-p`, nombre: nombrePlano(anexos), mime: "image/jpeg", bytes, src, fecha: ahora(), porId: demo.usuario?.id ?? "", plano: dibujo }]);
    setPlano(null);
  };

  const agregar = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const archivos = Array.from(lista);
    const { validos, avisos: av } = validarAnexos(archivos, anexos);
    setAvisos(av);
    setLeyendo(true);
    try {
      const leidos: Anexo[] = [];
      for (const i of validos) {
        const f = archivos[i];
        leidos.push({ id: `an-${Date.now().toString(36)}-${i}`, nombre: f.name, mime: f.type || "application/octet-stream", bytes: f.size, src: await leerArchivo(f), fecha: ahora(), porId: demo.usuario?.id ?? "" });
      }
      if (leidos.length) onCambiar([...anexos, ...leidos]);
    } catch (e) {
      setAvisos((x) => [...x, e instanceof Error ? e.message : "No se pudo leer el archivo"]);
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  };

  return (
    <section aria-labelledby="titulo-anexos" className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 print:hidden" data-editor-anexos={anexos.length}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-anexos" className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <Paperclip className="h-3.5 w-3.5" aria-hidden /> Documentos anexos · {anexos.length}
        </h2>
        <input ref={entrada} type="file" multiple accept={ACEPTA} className="sr-only" onChange={(e) => void agregar(e.target.files)} data-editor-anexos-input aria-label="Elegir archivos para anexar" />
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant="outline" disabled={anexos.length >= MAX_ANEXOS} onClick={() => setPlano("nuevo")} data-dibujar-plano>
            <IconoPlano className="h-4 w-4" aria-hidden /> Dibujar plano
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={leyendo || anexos.length >= MAX_ANEXOS} onClick={() => entrada.current?.click()}>
            {leyendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Paperclip className="h-4 w-4" aria-hidden />} Anexar documento
          </Button>
        </div>
      </div>
      {anexos.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {anexos.map((a) => {
            const Icono = a.plano ? IconoPlano : ICONO[claseAnexo(a.nombre)];
            return (
              <li key={a.id} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700" title={a.plano ? resumenPlano(a.plano) : undefined}>
                <Icono className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
                <span className="truncate" title={a.nombre}>
                  {a.nombre}
                </span>
                <span className="shrink-0 text-slate-400">{tamano(a.bytes)}</span>
                {a.plano && (
                  <button type="button" onClick={() => setPlano(a.id)} className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label={`Editar ${a.nombre}`} data-editar-plano>
                    <PenLine className="h-3.5 w-3.5" />
                  </button>
                )}
                {!guardados.has(a.id) && (
                  <button type="button" onClick={() => onCambiar(anexos.filter((x) => x.id !== a.id))} className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-700" aria-label={`Quitar ${a.nombre}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-[11px] text-slate-500">
          Dibuja sobre la foto del plano dónde van las cámaras, los equipos y los cables, o anexa PDF, Word, Excel o imágenes · hasta {MAX_ANEXOS} de {tamano(MAX_BYTES_ANEXO)}. Al descargar el PDF del documento van unidos al final.
        </p>
      )}
      {avisos.length > 0 && (
        <ul role="alert" className="space-y-0.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          {avisos.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {plano && <EditorPlano inicial={editando?.plano} titulo={titulo} onGuardar={guardarPlano} onCerrar={() => setPlano(null)} />}
    </section>
  );
}
