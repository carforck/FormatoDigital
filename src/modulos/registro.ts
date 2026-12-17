/**
 * Registro central de módulos de la plataforma.
 *
 * Cada empresa (organización) habilita los módulos que contrata; todos
 * comparten el NÚCLEO y se unen a través del PROYECTO y la ORDEN DE SERVICIO.
 * `MODULOS` es el listado informativo; `DOCUMENTOS` e `infoDoc` exponen los
 * módulos de documento con sus valores por defecto. Ver docs/ARQUITECTURA.md.
 */
import { createElement, type ComponentType } from "react";

import type { EmpresaPlantilla, FlujoDocumento, InfoFormato, ModuloDocumento, PropsPlantilla } from "./contrato";
import { moduloActas } from "./actas";
import { moduloCotizaciones } from "./cotizaciones";
import { moduloEpp } from "./epp";
import { moduloGastos } from "./gastos";
import { moduloPermisos } from "./permisos";
import { moduloReportes } from "./reportes";
import { moduloRequerimientos } from "./requerimientos";
import { ETIQUETA_ESTADO } from "@/nucleo/catalogos";
import { celularSinPrefijo, textoNit } from "@/nucleo/contacto";
import type { Accion } from "@/nucleo/permisos";
import { marcasFicticias, nombreDueño, varianteDe } from "@/nucleo/variantes";
import type { Cliente, Config, DatosDe, Documento, Estado, Proyecto, TipoDoc } from "@/nucleo/tipos";

/** Estado de un módulo en el listado de Configuración. */
export type EstadoModulo = "activo" | "en_construccion" | "planeado";

/** Ficha de un módulo para el listado de Configuración (no afecta permisos ni rutas). */
export interface InfoModulo {
  clave: string;
  nombre: string;
  descripcion: string;
  estado: EstadoModulo;
  /** Código del formato que digitaliza, si aplica. */
  formato?: string;
  /** Con qué otros módulos se relaciona. */
  relaciona: string[];
  /** Permiso que exige al personal interno (lo comercial: solo la administración). */
  requiere?: Accion;
}

/** Módulos de la plataforma (activos, en construcción y planeados), en el orden de Configuración. */
export const MODULOS: InfoModulo[] = [
  { clave: "nucleo", nombre: "Núcleo", descripcion: "Usuarios y roles, clientes y sitios, firmas (en sitio y por enlace), archivos, envío por correo y WhatsApp, PDF, consecutivos y auditoría.", estado: "activo", relaciona: ["todos"] },
  { clave: "proyectos", nombre: "Proyectos", descripcion: "Cada obra o proyecto de un cliente reúne sus reportes, permisos, gastos, cotizaciones y cuentas de cobro, con presupuesto contra lo gastado y lo cobrado.", estado: "activo", relaciona: ["reportes", "permisos", "gastos", "cotizaciones", "cobros"] },
  { clave: "ordenes", nombre: "Órdenes de servicio", descripcion: "Eje de cada trabajo: une permisos, reportes, fotos, gastos y cuentas de cobro.", estado: "en_construccion", relaciona: ["proyectos", "permisos", "reportes", "gastos", "cobros"] },
  { clave: "permisos", nombre: "Permisos de trabajo", descripcion: "Peligros, medidas, EPP, verificación y grupo ejecutor con firmas.", estado: "activo", formato: "F-GSST-13", relaciona: ["proyectos", "ordenes"] },
  { clave: "reportes", nombre: "Reportes técnicos", descripcion: "Diagnóstico, acción y resultado; registro fotográfico como hoja anexa; firma del técnico y del cliente en sitio o por enlace.", estado: "activo", formato: "FO-GSST-22", relaciona: ["proyectos", "ordenes", "cobros"] },
  { clave: "gastos", nombre: "Legalización de gastos", descripcion: "Transporte, alimentación, hospedaje y materiales con la foto de cada factura, Vo.Bo. de administración y reembolso.", estado: "activo", formato: "FO-GSST-25", relaciona: ["proyectos", "ordenes", "cobros"] },
  { clave: "epp", nombre: "Entrega de EPP", descripcion: "Registro de entrega de elementos de protección personal a cada trabajador: elementos, cantidad, talla y motivo, con la firma de recibido del trabajador y la de quien entrega. Interno.", estado: "activo", formato: "por confirmar", relaciona: ["proyectos", "permisos"] },
  { clave: "cotizaciones", nombre: "Cotizaciones", descripcion: "Propuesta económica al cliente por proyecto: la administración la aprueba y la envía al portal, y el cliente la acepta con su firma. Solo la administración (comercial).", estado: "activo", relaciona: ["proyectos", "cobros"], requiere: "cotizar" },
  { clave: "cobros", nombre: "Cuentas de cobro", descripcion: "La empresa le cobra a su cliente por el servicio, con ítems tomados de los reportes técnicos, IVA y valor en letras. Solo la administración (comercial).", estado: "activo", relaciona: ["proyectos", "ordenes", "reportes"], requiere: "cobros" },
  {
    clave: "requerimientos",
    nombre: "Requerimientos",
    descripcion: "El técnico pide los materiales, equipos o servicios que necesita un cliente o proyecto, con la tabla de ítems de la cotización y sin lo comercial (precios, IVA, condiciones); lo envía a revisión y la administración lo convierte en cotización con un clic. Interno: el cliente no lo ve.",
    estado: "activo",
    formato: "por confirmar",
    relaciona: ["proyectos", "cotizaciones"],
  },
  {
    clave: "actas",
    get nombre() {
      return `Acta de entrega (${nombreDueño("acta")})`;
    },
    get descripcion() {
      return `Formato propio de ${nombreDueño("acta")} «Programación y acta de entrega del sistema de seguridad electrónica»: contacto, panel y comunicación, materiales, zonificación, usuarios con clave, horarios y capacitación, con el recibido firmado del cliente. Las claves del panel quedan enmascaradas: solo el autor, la coordinación y la administración las ven.`;
    },
    estado: "activo",
    get formato() {
      return `${varianteDe("fortox").formatos.acta?.codigo} (${nombreDueño("acta")})`;
    },
    relaciona: ["proyectos", "clientes"],
  },
  {
    clave: "equipos",
    nombre: "Equipos",
    descripcion: "Inventario simple de cada cliente por sistema (CCTV, alarmas, control de acceso, incendio, cómputo y redes, cerca eléctrica). El técnico marca en el reporte los equipos atendidos o crea uno nuevo; la ficha de cada equipo muestra su historial de reportes, también en el portal del cliente.",
    estado: "activo",
    relaciona: ["proyectos", "reportes"],
  },
];

/** Módulos de documentos diligenciables disponibles en el generador. */
export const DOCUMENTOS: { [T in TipoDoc]: ModuloDocumento<DatosDe<T>> } = {
  reporte: moduloReportes,
  permiso: moduloPermisos,
  gasto: moduloGastos,
  cotizacion: moduloCotizaciones,
  epp: moduloEpp,
  requerimiento: moduloRequerimientos,
  acta: moduloActas,
};

/** Orden en el menú, el tablero, los filtros y los proyectos. */
export const TIPOS_DOC: TipoDoc[] = ["reporte", "permiso", "gasto", "cotizacion", "epp", "requerimiento", "acta"];

// Paleta de series (globals.css), en el orden de TIPOS_DOC
const PALETA = ["var(--serie-a)", "var(--serie-b)", "var(--serie-c)", "var(--serie-d)", "var(--serie-e)", "var(--serie-f)", "var(--serie-g)"];

/** Lo que el resto de la aplicación lee de un módulo, con los valores por defecto ya puestos. */
export interface InfoDoc {
  clave: TipoDoc;
  formato: InfoFormato;
  prefijo: string;
  Plantilla: ComponentType<PropsPlantilla<unknown>>;
  clienteDe: (datos: unknown) => string;
  campoCliente: string;
  /** Campo del NIT del cliente en el formato (cotización), si lo tiene. */
  campoNit?: string;
  /** Datos del cliente escritos en el formato (registro automático en el directorio); sin esto, no se registra. */
  datosCliente?: (datos: unknown) => Partial<Omit<Cliente, "id" | "activo">>;
  alElegirProyecto?: (p: Proyecto, c: Cliente | undefined) => { cambio: Record<string, unknown>; mensaje?: string };
  visibleCliente: boolean;
  /** Permiso que exige el módulo al personal interno (ver `puedeUsarTipo`). */
  requiere?: Accion;
  color: string;
  flujo: FlujoDocumento<Record<string, unknown>>;
  etiquetasEstado: Record<Estado, string>;
  duplicar: (datos: unknown, hoy: string) => unknown;
  valor?: (datos: unknown) => number;
  aplicarFirma: (campo: string, imagen: string, datos: unknown) => Record<string, unknown>;
  /** Si el formato registra equipos atendidos y después de qué paso del asistente se preguntan. */
  equipos?: { despuesDe: string };
  /** Datos sensibles (claves): quitarlos o enmascararlos (ver `ModuloDocumento.sensibles`). */
  sensibles?: { quitar: (datos: unknown) => unknown; ocultar: (datos: unknown) => unknown };
}

// Plantilla por defecto para un módulo que aún no tiene réplica del formato
function SinPlantilla() {
  return createElement(
    "p",
    { className: "mx-auto max-w-[816px] rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500" },
    "Vista previa del formato no disponible todavía.",
  );
}

// Los módulos son estáticos: se resuelve una vez por tipo y se reutiliza
// (con la marca vigente: la demo cambia el nombre del dueño de un formato propio)
const cache = new Map<string, InfoDoc>();

/** Información completa de un tipo de documento (módulo + valores por defecto). */
export function infoDoc(tipo: TipoDoc): InfoDoc {
  const clave = `${tipo}:${marcasFicticias() ? "demo" : "real"}`;
  const hit = cache.get(clave);
  if (hit) return hit;
  const m = DOCUMENTOS[tipo] as unknown as ModuloDocumento<Record<string, unknown>>;
  const nombre = tipo.charAt(0).toUpperCase() + tipo.slice(1);
  const info: InfoDoc = {
    clave: tipo,
    formato: m.formato ?? { codigo: tipo.toUpperCase(), nombre, version: "01", fecha: "", corto: nombre, el: "el", nuevo: "Nuevo", plural: `${tipo}s` },
    prefijo: m.prefijo ?? tipo.slice(0, 2).toUpperCase(),
    Plantilla: (m.Plantilla ?? SinPlantilla) as ComponentType<PropsPlantilla<unknown>>,
    clienteDe: (d) => (m.clienteDe ? m.clienteDe(d as Record<string, unknown>) : String((d as Record<string, unknown>)?.cliente ?? "")),
    campoCliente: m.campoCliente ?? "cliente",
    campoNit: m.campoNit,
    datosCliente: m.datosCliente as InfoDoc["datosCliente"],
    alElegirProyecto: m.alElegirProyecto as InfoDoc["alElegirProyecto"],
    visibleCliente: m.visibleCliente ?? false,
    requiere: m.requiere,
    color: m.color ?? PALETA[Math.max(0, TIPOS_DOC.indexOf(tipo)) % PALETA.length],
    flujo: m.flujo ?? { aprobar: "Aprobar", firmaAlAprobar: false, cierre: "revisor", cerrar: "Cerrar", eventoCierre: "Cerró el documento" },
    etiquetasEstado: { ...ETIQUETA_ESTADO, ...m.etiquetasEstado },
    duplicar: (d, hoy) => (m.duplicar ? m.duplicar(d as Record<string, unknown>, hoy) : d),
    valor: m.valor as InfoDoc["valor"],
    aplicarFirma: (campo, imagen, d) => (m.aplicarFirma ? m.aplicarFirma(campo, imagen, d as Record<string, unknown>) : { [campo]: imagen }),
    equipos: m.equipos,
    sensibles: m.sensibles as InfoDoc["sensibles"],
  };
  cache.set(clave, info);
  return info;
}

/** Control documental del formato (código, nombre, versión, nombre corto). */
export const formatoDe = (tipo: TipoDoc) => infoDoc(tipo).formato;

/** «1 cotización», «3 reportes»: cantidad con la concordancia del formato. */
export const cantidadDoc = (tipo: TipoDoc, n: number) => `${n} ${n === 1 ? formatoDe(tipo).corto.toLowerCase() : formatoDe(tipo).plural}`;

/** Cliente u obra al que pertenece un documento (cada formato lo nombra distinto). */
export function clienteDoc(d: Documento): string {
  return infoDoc(d.tipo).clienteDe(d.datos);
}

/** Texto principal de un documento para listados, según su módulo. */
export function tituloDoc(d: Documento): string {
  return (DOCUMENTOS[d.tipo] as unknown as ModuloDocumento<unknown>).titulo(d.datos);
}

/**
 * Texto en el que se busca un documento (listado de Documentos): código, cliente, título y
 * contenido, SIN los datos sensibles del formato (una clave escrita no encuentra el documento).
 */
export function textoBusqueda(d: Documento): string {
  const s = infoDoc(d.tipo).sensibles;
  return `${d.codigo} ${clienteDoc(d)} ${tituloDoc(d)} ${JSON.stringify(s ? s.quitar(d.datos) : d.datos)}`.toLowerCase();
}

/** Contenido que puede ver o imprimir un perfil: tal cual, o con los datos sensibles enmascarados. */
export function datosPara(d: Pick<Documento, "tipo" | "datos">, verSensibles: boolean): Documento["datos"] {
  const s = infoDoc(d.tipo).sensibles;
  return (s && !verSensibles ? s.ocultar(d.datos) : d.datos) as Documento["datos"];
}

/** Valor monetario del documento (cotizado, gastado…) o null si el formato no lo maneja. */
export function valorDoc(d: Documento): number | null {
  const f = infoDoc(d.tipo).valor;
  return f ? f(d.datos) : null;
}

/** Etiqueta del estado con la concordancia del formato («Aprobada», «Aceptada»). */
export const etiquetaEstado = (tipo: TipoDoc, estado: Estado) => infoDoc(tipo).etiquetasEstado[estado];

/**
 * Prefijo del consecutivo: el configurado por la organización (`prefijos`, o los
 * campos antiguos `prefijoReporte`/`prefijoPermiso`/`prefijoGasto`) o el del módulo.
 */
export function prefijoDe(config: Config, tipo: TipoDoc): string {
  const propio = { reporte: config.prefijoReporte, permiso: config.prefijoPermiso, gasto: config.prefijoGasto } as Partial<Record<TipoDoc, string>>;
  return config.prefijos?.[tipo] || propio[tipo] || infoDoc(tipo).prefijo;
}

/** Ruta del generador de un tipo de documento. */
export const rutaNuevo = (tipo: TipoDoc, query = "") => `/app/nuevo/${tipo}${query ? `?${query}` : ""}`;

/** Módulo de un tipo de documento con sus datos tipados (sin los valores por defecto de `infoDoc`). */
export function moduloDe<T extends TipoDoc>(tipo: T): ModuloDocumento<DatosDe<T>> {
  return DOCUMENTOS[tipo];
}

/** Datos de la organización (Configuración) para las plantillas: NIT y celular tal cual (vacío = no salen); sin correo, el de la plantilla. */
export function empresaDe(config: Config): Partial<EmpresaPlantilla> {
  // Sin «NIT NIT …» ni «Cel. Cel. …» si el prefijo se escribió en el campo
  // Vacío en Configuración = no sale en el pie (sin el NIT ni el celular de ejemplo de la plantilla)
  const e: Partial<EmpresaPlantilla> = { nombre: config.empresa, nit: textoNit(config.nit), telefonos: celularSinPrefijo(config.telefono) };
  if (config.correo?.trim()) e.correo = config.correo.trim();
  return e;
}
