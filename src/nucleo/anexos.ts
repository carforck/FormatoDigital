/**
 * Documentos anexos de un formato (reporte técnico y cotización): PDF, Word, Excel o imágenes
 * que se adjuntan al documento y se descargan desde su detalle y en el ZIP de la exportación.
 *
 * Se guardan con el documento (`datos.anexos`, data URL) igual que las fotos del registro
 * fotográfico, por eso hay límites de cantidad y tamaño. `src` queda abierto a ser la ruta del
 * bucket privado «archivos» (0004_storage) si los anexos se pasan a Storage.
 * Funciones puras: tests/unit/anexos.test.ts.
 */
import type { Plano } from "@/nucleo/plano";
import type { TipoDoc } from "@/nucleo/tipos";

export interface Anexo {
  id: string;
  /** Nombre del archivo tal como lo subió el usuario (se muestra y se usa al descargar). */
  nombre: string;
  /** Tipo MIME. */
  mime: string;
  /** Tamaño original en bytes. */
  bytes: number;
  /** data URL del archivo (o, a futuro, ruta en Storage). */
  src: string;
  /** Fecha y hora ISO en que se anexó, y quién. */
  fecha: string;
  porId: string;
  /** Plano de instalación dibujado en la app (@/nucleo/plano): `src` es su imagen y esto, el dibujo para volver a editarlo. */
  plano?: Plano;
}

/** Formatos que admiten anexos. */
export const TIPOS_CON_ANEXOS: TipoDoc[] = ["reporte", "cotizacion", "requerimiento"];
export const admiteAnexos = (t: TipoDoc) => TIPOS_CON_ANEXOS.includes(t);

/** Máximo de anexos por documento y de tamaño por archivo (se guardan con el documento). */
export const MAX_ANEXOS = 5;
export const MAX_BYTES_ANEXO = 3 * 1024 * 1024;

/** Extensiones y tipos admitidos: PDF, Word, Excel e imágenes. */
export const EXTENSIONES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
/** Para el `accept` del selector de archivos. */
export const ACEPTA = Object.keys(EXTENSIONES)
  .map((e) => `.${e}`)
  .join(",");

export const extension = (nombre: string) => (nombre.includes(".") ? nombre.split(".").pop()!.toLowerCase() : "");

/** Clase del archivo para el ícono y el texto. */
export function claseAnexo(nombre: string): "pdf" | "word" | "excel" | "imagen" | "otro" {
  const e = extension(nombre);
  if (e === "pdf") return "pdf";
  if (e === "doc" || e === "docx") return "word";
  if (e === "xls" || e === "xlsx") return "excel";
  if (["jpg", "jpeg", "png", "webp"].includes(e)) return "imagen";
  return "otro";
}

/** «850 KB», «2,4 MB». */
export function tamano(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("es-CO", { maximumFractionDigits: 1 })} MB`;
}

/**
 * Revisa los archivos elegidos contra lo que ya tiene el documento: devuelve los que se pueden
 * anexar y el motivo de cada uno que no (tipo, tamaño, repetido o por encima del máximo).
 */
export function validarAnexos(archivos: { name: string; size: number }[], actuales: Pick<Anexo, "nombre">[]): { validos: number[]; avisos: string[] } {
  const validos: number[] = [];
  const avisos: string[] = [];
  const nombres = new Set(actuales.map((a) => a.nombre.toLowerCase()));
  archivos.forEach((f, i) => {
    if (!EXTENSIONES[extension(f.name)]) avisos.push(`${f.name}: solo se anexan PDF, Word, Excel o imágenes.`);
    else if (f.size > MAX_BYTES_ANEXO) avisos.push(`${f.name} pesa más de ${tamano(MAX_BYTES_ANEXO)}, el máximo por archivo.`);
    else if (f.size === 0) avisos.push(`${f.name} está vacío.`);
    else if (nombres.has(f.name.toLowerCase())) avisos.push(`${f.name} ya está anexado.`);
    else if (actuales.length + validos.length >= MAX_ANEXOS) avisos.push(`${f.name}: máximo ${MAX_ANEXOS} anexos por documento.`);
    else {
      validos.push(i);
      nombres.add(f.name.toLowerCase());
    }
  });
  return { validos, avisos };
}

/** Lee un archivo como data URL (en el navegador). */
export function leerArchivo(f: File): Promise<string> {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mal(new Error(`No se pudo leer ${f.name}`));
    r.readAsDataURL(f);
  });
}

/** Contenido binario de un anexo (para el ZIP). */
export function bytesDeDataUrl(src: string): Uint8Array {
  const base64 = src.slice(src.indexOf(",") + 1);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Anexos de un documento (vacío si el formato no tiene o aún no hay). */
export const anexosDe = (d: { datos: unknown }): Anexo[] => {
  const a = (d.datos as { anexos?: unknown })?.anexos;
  return Array.isArray(a) ? (a as Anexo[]) : [];
};
