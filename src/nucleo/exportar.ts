/**
 * Exportar el mes (pedido de Magno): qué documentos entran, cómo se llaman los archivos y el
 * índice CSV del ZIP. Lo usan «Imprimir el mes» (/imprimir?mes=…, todas las hojas en un solo
 * documento) y «Descargar ZIP del mes» (un PDF por documento, generado en el navegador por
 * @/nucleo/exportar-pdf). Funciones puras: tests/unit/exportar.test.ts.
 *
 * Reglas:
 *   - Solo entran documentos que el perfil puede ver (`puedeVerDoc`): el técnico, los suyos;
 *     el cliente, los suyos aprobados o cerrados; la coordinación y la administración, todos.
 *   - Por defecto, solo aprobados y cerrados (lo que ya es definitivo).
 *   - Claves del acta: en lote van SIEMPRE enmascaradas, salvo que quien exporta las pueda ver
 *     (`puedeVerSensibles`) y lo pida explícitamente (`revelarClaves`).
 */
import { clienteDoc, datosPara, formatoDe, infoDoc } from "@/modulos/registro";
import { puedeVerDoc, puedeVerSensibles } from "@/nucleo/permisos";
import { formatoEnVariante } from "@/nucleo/variantes";
import type { Documento, Estado, TipoDoc, Usuario } from "@/nucleo/tipos";

/** Estados que se exportan si no se elige otro: lo definitivo. */
export const ESTADOS_EXPORTAR: Estado[] = ["aprobado", "cerrado"];

/** A partir de cuántos documentos se avisa que puede tardar (sobre todo en el celular). */
export const AVISO_EXPORTAR = 25;
/** Máximo de documentos por exportación: más, y se pide afinar los filtros. */
export const MAXIMO_EXPORTAR = 80;

/** Filtros de la exportación. Vacío = sin filtrar por ese campo. */
export interface FiltrosExportar {
  /** Mes «AAAA-MM» (por la fecha de creación del documento). */
  mes: string;
  tipo?: TipoDoc | "";
  clienteId?: string;
  /** Proyecto, o "ninguno" para los documentos sin proyecto. */
  proyectoId?: string;
  /** Estados incluidos; vacío o sin valor = `ESTADOS_EXPORTAR`. */
  estados?: Estado[];
}

/** «AAAA-MM» válido. */
export const esMes = (m: string | null | undefined): m is string => Boolean(m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m));

/** Fecha «AAAA-MM-DD» del documento (la de creación, la misma del listado). */
export const fechaDoc = (d: Pick<Documento, "creado">) => d.creado.slice(0, 10);

/** Meses con documentos (de más reciente a más antiguo), con cuántos hay en cada uno. */
export function mesesCon(docs: Pick<Documento, "creado">[]): { mes: string; n: number }[] {
  const m = new Map<string, number>();
  for (const d of docs) m.set(d.creado.slice(0, 7), (m.get(d.creado.slice(0, 7)) ?? 0) + 1);
  return [...m.entries()].map(([mes, n]) => ({ mes, n })).sort((a, b) => b.mes.localeCompare(a.mes));
}

/**
 * Documentos del mes que puede ver el usuario, con los filtros aplicados, en orden de fecha
 * (y consecutivo). Vuelve a aplicar `puedeVerDoc` aunque reciba la lista ya filtrada.
 */
export function seleccionarMes(u: Usuario, docs: Documento[], f: FiltrosExportar): Documento[] {
  if (!esMes(f.mes)) return [];
  const estados = f.estados?.length ? f.estados : ESTADOS_EXPORTAR;
  return docs
    .filter((d) => puedeVerDoc(u, d))
    .filter((d) => d.creado.slice(0, 7) === f.mes)
    .filter((d) => estados.includes(d.estado))
    .filter((d) => !f.tipo || d.tipo === f.tipo)
    .filter((d) => !f.clienteId || d.clienteId === f.clienteId)
    .filter((d) => !f.proyectoId || (f.proyectoId === "ninguno" ? !d.proyectoId : d.proyectoId === f.proyectoId))
    .sort((a, b) => a.creado.localeCompare(b.creado) || a.codigo.localeCompare(b.codigo));
}

/** Filtros ⇄ query de /imprimir?mes=… (para «Imprimir el mes»). */
export function queryExportar(f: FiltrosExportar, revelarClaves = false): URLSearchParams {
  const q = new URLSearchParams();
  q.set("mes", f.mes);
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.clienteId) q.set("cliente", f.clienteId);
  if (f.proyectoId) q.set("proyecto", f.proyectoId);
  if (f.estados?.length) q.set("estados", f.estados.join(","));
  if (revelarClaves) q.set("claves", "1");
  return q;
}

const ESTADOS: Estado[] = ["borrador", "en_revision", "aprobado", "rechazado", "cerrado"];

/** Lee los filtros de la query de /imprimir (ignora valores desconocidos). */
export function filtrosDeQuery(q: URLSearchParams): FiltrosExportar {
  const estados = (q.get("estados") ?? "").split(",").filter((e): e is Estado => ESTADOS.includes(e as Estado));
  return {
    mes: q.get("mes") ?? "",
    tipo: (q.get("tipo") ?? "") as TipoDoc | "",
    clienteId: q.get("cliente") ?? "",
    proyectoId: q.get("proyecto") ?? "",
    estados,
  };
}

/**
 * Parte de un nombre de archivo: sin tildes, solo letras, números y guiones (sirve en Windows,
 * iPhone, Android y dentro del ZIP), sin guiones repetidos ni en los extremos.
 */
export function parteArchivo(texto: string, max = 60): string {
  return (texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/**
 * Código del formato (nomenclatura) apto para nombres de archivo: sin «por confirmar» y vacío si
 * todavía es provisional («FO-???-??»), para no sacar archivos con un código inventado.
 */
export function codigoFormatoArchivo(codigo?: string | null): string {
  const c = (codigo ?? "").replace(/\(?\s*por confirmar\s*\)?/gi, "").trim();
  return !c || c.includes("?") ? "" : c;
}

/** Nomenclatura del formato con que sale el documento (la de su variante, si tiene). */
export const formatoArchivoDoc = (d: Pick<Documento, "tipo" | "variante">) => codigoFormatoArchivo(formatoEnVariante(formatoDe(d.tipo), d.tipo, d.variante).codigo);

/** «FO-GSST-22 · RT-011-26»: nomenclatura y consecutivo, para títulos y pies de página. */
export const etiquetaDoc = (d: Pick<Documento, "tipo" | "variante" | "codigo">) => [formatoArchivoDoc(d), d.codigo].filter(Boolean).join(" · ");

/** Prefijo de todo archivo de un documento: «FO-GSST-22_RT-011-26». */
const prefijoArchivo = (d: Pick<Documento, "tipo" | "variante" | "codigo">) => [parteArchivo(formatoArchivoDoc(d), 30), parteArchivo(d.codigo, 40) || "SIN-CODIGO"].filter(Boolean).join("_");

/** «FO-GSST-22_RT-011-26_Ladrillera-Arcillas-del-Caribe_2026-10-14.pdf». */
export function nombrePdf(d: Documento): string {
  return `${[prefijoArchivo(d), parteArchivo(clienteDoc(d)) || "sin-cliente", fechaDoc(d)].join("_")}.pdf`;
}

/** Anexo descargado o dentro del ZIP: «FO-COM-01_COT-012-26_Plano-de-instalacion.jpg». */
export function nombreAnexo(d: Pick<Documento, "tipo" | "variante" | "codigo">, nombre: string): string {
  const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/.exec(nombre) ?? ["", nombre, ""];
  return `${prefijoArchivo(d)}_${parteArchivo(m[1] ?? "") || "anexo"}${(m[2] ?? "").toLowerCase()}`;
}

/** Nombres sin repetir dentro del ZIP: al repetido se le agrega «-2», «-3»… antes de la extensión. */
export function nombresUnicos(nombres: string[]): string[] {
  const usados = new Set<string>();
  return nombres.map((n) => {
    let r = n;
    for (let i = 2; usados.has(r.toLowerCase()); i++) r = n.replace(/(\.[^.]+)?$/, (ext) => `-${i}${ext}`);
    usados.add(r.toLowerCase());
    return r;
  });
}

/** «ControlOne_2026-10.zip». */
export const nombreZip = (mes: string) => `ControlOne_${esMes(mes) ? mes : "mes"}.zip`;

/** Título del documento de «Imprimir el mes» (nombre del PDF que propone el navegador). */
export const tituloMes = (mes: string) => `ControlOne_${mes}`;

/** Una celda CSV: entre comillas si hace falta y sin fórmulas (Excel ejecuta «=», «+», «-», «@»). */
export function celdaCsv(v: string): string {
  let t = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",;\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Fila del índice del ZIP. */
export interface FilaIndice {
  codigo: string;
  tipo: string;
  cliente: string;
  fecha: string;
  estado: string;
  autor: string;
  archivo: string;
}

/** Filas del índice: código, tipo (nombre del formato), cliente, fecha, estado (con la concordancia del formato), autor y archivo. */
export function filasIndice(docs: Documento[], autor: (id: string) => string, archivos: string[]): FilaIndice[] {
  return docs.map((d, i) => ({
    codigo: d.codigo,
    tipo: formatoDe(d.tipo).corto,
    cliente: clienteDoc(d),
    fecha: fechaDoc(d),
    estado: infoDoc(d.tipo).etiquetasEstado[d.estado],
    autor: autor(d.autorId),
    archivo: archivos[i] ?? "",
  }));
}

/** indice.csv: UTF-8 con BOM (Excel muestra bien las tildes), separado por comas y con fin de línea CRLF. */
export function csvIndice(filas: FilaIndice[]): string {
  const cab = ["codigo", "tipo", "cliente", "fecha", "estado", "autor", "archivo"] as const;
  const lineas = [cab.join(","), ...filas.map((f) => cab.map((k) => celdaCsv(f[k])).join(","))];
  return `﻿${lineas.join("\r\n")}\r\n`;
}

/**
 * Contenido con el que sale un documento en un lote (impresión del mes o ZIP): las claves del
 * acta enmascaradas, salvo que se pidan (`revelarClaves`) y el perfil pueda verlas.
 */
export function paraLote(u: Usuario, d: Documento, revelarClaves: boolean): { verSensibles: boolean; datos: Documento["datos"] } {
  const verSensibles = revelarClaves && puedeVerSensibles(u, d);
  return { verSensibles, datos: datosPara(d, verSensibles) };
}

/** Si alguno de los documentos tiene datos sensibles que este perfil podría revelar (para ofrecer la casilla). */
export function puedeRevelarAlguno(u: Usuario, docs: Documento[]): boolean {
  return docs.some((d) => Boolean(infoDoc(d.tipo).sensibles) && puedeVerSensibles(u, d));
}

/** Papel de cada formato (el permiso y la legalización se diseñaron en A4; el resto, carta). */
export const papelDe = (tipo: TipoDoc): "A4" | "letter" => (tipo === "permiso" || tipo === "gasto" ? "A4" : "letter");
