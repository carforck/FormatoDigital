"use client";

/**
 * Paso «Documentos anexos» del asistente (cotización y reporte técnico): se eligen PDF, Word,
 * Excel o imágenes al crear el documento; al descargar su PDF van unidos al final. Los que el
 * documento ya tenía se muestran (se quitan desde el detalle); los elegidos aquí se pueden
 * quitar antes de continuar. Reglas y límites: @/nucleo/anexos.
 */
import { useRef, useState } from "react";
import { FileImage, FileSpreadsheet, FileText, Loader2, Map as IconoPlano, Paperclip, X } from "lucide-react";

import type { ValorPaso } from "@/components/chat/ChatAsistente";
import { EditorPlano } from "@/components/plano/EditorPlano";
import { Button } from "@/components/ui/button";
import { ACEPTA, MAX_ANEXOS, MAX_BYTES_ANEXO, claseAnexo, leerArchivo, tamano, validarAnexos, type Anexo } from "@/nucleo/anexos";
import { ahora, useDemo } from "@/nucleo/datos/DemoProvider";
import { nombrePlano } from "@/nucleo/plano";

const ICONO = { pdf: FileText, word: FileText, excel: FileSpreadsheet, imagen: FileImage, otro: Paperclip } as const;

export function PasoAnexos({ actuales = [], avanzar, titulo }: { actuales?: Anexo[]; avanzar: (v: ValorPaso, eco: string) => void; /** Cliente, para el título del plano. */ titulo?: string }) {
  const demo = useDemo();
  const entrada = useRef<HTMLInputElement>(null);
  const [nuevos, setNuevos] = useState<Anexo[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [dibujando, setDibujando] = useState(false);
  const todos = [...actuales, ...nuevos];

  const agregar = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const archivos = Array.from(lista);
    const { validos, avisos: av } = validarAnexos(archivos, todos);
    setAvisos(av);
    setLeyendo(true);
    try {
      const leidos: Anexo[] = [];
      for (const i of validos) {
        const f = archivos[i];
        leidos.push({ id: `an-${Date.now().toString(36)}-${i}`, nombre: f.name, mime: f.type || "application/octet-stream", bytes: f.size, src: await leerArchivo(f), fecha: ahora(), porId: demo.usuario?.id ?? "" });
      }
      setNuevos((x) => [...x, ...leidos]);
    } catch (e) {
      setAvisos((x) => [...x, e instanceof Error ? e.message : "No se pudo leer el archivo"]);
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  };

  const fila = (a: Anexo, quitar?: () => void) => {
    const Icono = a.plano ? IconoPlano : ICONO[claseAnexo(a.nombre)];
    return (
      <li key={a.id} className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5">
        <Icono className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm text-slate-800" title={a.nombre}>
          {a.nombre}
        </span>
        <span className="shrink-0 text-[11px] text-slate-500">{tamano(a.bytes)}</span>
        {quitar && (
          <button type="button" onClick={quitar} className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-700" aria-label={`Quitar ${a.nombre}`}>
            <X className="h-4 w-4" />
          </button>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-2" data-paso-anexos>
      {todos.length > 0 && (
        <ul className="space-y-1.5">
          {actuales.map((a) => fila(a))}
          {nuevos.map((a) => fila(a, () => setNuevos((x) => x.filter((y) => y.id !== a.id))))}
        </ul>
      )}
      <input ref={entrada} type="file" multiple accept={ACEPTA} className="sr-only" onChange={(e) => void agregar(e.target.files)} data-paso-anexos-input aria-label="Elegir archivos para anexar" />
      <Button type="button" variant="outline" size="sm" className="w-full" disabled={todos.length >= MAX_ANEXOS} onClick={() => setDibujando(true)} data-paso-dibujar-plano>
        <IconoPlano className="h-4 w-4" aria-hidden /> Dibujar plano de instalación
      </Button>
      <Button type="button" variant="outline" size="sm" className="w-full" disabled={leyendo || todos.length >= MAX_ANEXOS} onClick={() => entrada.current?.click()}>
        {leyendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Paperclip className="h-4 w-4" aria-hidden />} {todos.length ? "Anexar otro documento" : "Anexar documento"}
      </Button>
      <p className="text-[11px] text-slate-500">
        PDF, Word, Excel o imágenes · hasta {MAX_ANEXOS} de {tamano(MAX_BYTES_ANEXO)}. Los PDF e imágenes salen al final del PDF del documento; Word y Excel van adjuntos dentro del PDF.
      </p>
      {avisos.length > 0 && (
        <ul role="alert" className="space-y-0.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
          {avisos.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {dibujando && (
        <EditorPlano
          titulo={titulo}
          onCerrar={() => setDibujando(false)}
          onGuardar={({ src, bytes, plano }) => {
            setNuevos((x) => [...x, { id: `an-${Date.now().toString(36)}-p`, nombre: nombrePlano([...actuales, ...x]), mime: "image/jpeg", bytes, src, fecha: ahora(), porId: demo.usuario?.id ?? "", plano }]);
            setDibujando(false);
          }}
        />
      )}
      <Button type="button" size="sm" className="w-full" disabled={leyendo} onClick={() => avanzar(nuevos, nuevos.length ? `${nuevos.length} documento(s) anexado(s)` : todos.length ? `Sigue con ${todos.length} anexo(s)` : "Sin anexos")} data-paso-anexos-continuar>
        {nuevos.length ? `Continuar con ${nuevos.length} anexo(s)` : "Continuar sin anexar"}
      </Button>
    </div>
  );
}
