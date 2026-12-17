/**
 * Variantes de formato (marca o plantilla con la que sale un documento).
 *
 * SOTEC es la variante por defecto: el formato de cada módulo tal cual. Otra variante
 * (p. ej. FORTOX: SOTEC le presta servicios a Fortox y esos reportes salen en el
 * formato de Fortox) cambia solo la presentación —logo, empresa, código y versión del
 * formato, colores, pie y, si hace falta, etiquetas de campos— y aplica solo a los
 * tipos de documento que declare en `formatos`; los datos del documento no cambian.
 *
 * Cómo se elige (ver `resolverVariante`):
 *   1. Lo que elige quien diligencia: el asistente pregunta «¿Con qué formato sale el reporte?»
 *      (y el formulario tiene su selector «Formato»); se guarda en el documento.
 *   2. Si no eligió: el «Tipo de proyecto» del proyecto (Configuración · tipos de proyecto).
 *   3. Si no (o proyecto antiguo sin tipo): el «Formato por defecto» del cliente.
 *   4. Si no, el nombre del cliente: «Sevin Ltda.» → Sevin, «Oficina Fortox» → Fortox (`clientes`).
 *   5. Si no: SOTEC.
 * Cada paso cuenta solo si su variante cubre el tipo de documento: un proyecto «Servicios Fortox»
 * no cambia la Entrega de EPP, así que para ella sigue mandando el cliente (La Clay); y un
 * proyecto «Obra La Clay» no cambia sus reportes técnicos.
 * El documento guarda la variante con la que se creó (`Documento.variante`): cambiar
 * después el tipo del proyecto o del cliente no cambia los documentos ya guardados.
 * Un documento antiguo sin `variante` sale como SOTEC.
 *
 * ══ FORTOX ══════════════════════════════════════════════════════════════════════
 * Formato oficial «Reporte de mantenimiento de seguridad electrónica» (FORMA 7PA/F1-15),
 * tomado del PDF que envió Fortox (insumos/formato-reporte-tecnico-fortox.pdf, fuera del
 * repo). Su hoja es distinta a la de SOTEC, así que el reporte la dibuja aparte
 * (`hoja: "fortox"`, ver src/modulos/reportes/HojaFortox.tsx); logo en public/variantes.
 *
 * ══ SEVIN ═══════════════════════════════════════════════════════════════════════
 * «Informe de servicios» GSE-FO-03, versión 03, octubre 2023 (insumos/GSE-FO-03-informe-de-
 * servicio-sevin-v3.pdf). Hoja propia: src/modulos/reportes/HojaSevin.tsx.
 *
 * Además, la «Programación y acta de entrega del sistema de seguridad electrónica» (FORMA
 * 7PA/F1-13, insumos/fortox-7PA-F1-13-acta-de-entrega.pdf) es un formato PROPIO de Fortox
 * (`propio: true` en `formatos.acta`): el tipo de documento «acta» solo existe con esta
 * variante, no hay versión SOTEC (hoja: src/modulos/actas/HojaActaFortox.tsx).
 *
 * ══ FORMATOS PROPIOS DE UN CLIENTE ══════════════════════════════════════════════
 * SOTEC diligencia los formatos de sus clientes (Fortox, Sevin, La Clay…). Cuando un formato
 * no tiene versión SOTEC, su tipo de documento se declara en la variante del cliente con
 * `propio: true` y el resto sale solo de aquí (ver `propietarioDe`):
 *   - la variante dueña es SIEMPRE la del documento (`resolverVariante`, `varianteParaTipo`);
 *     SOTEC no lo cubre y el asistente no pregunta «¿Con qué formato sale…?»;
 *   - el menú y «Nuevo» lo nombran con el dueño: «Acta de entrega (Fortox)» (`nombreTipo`);
 *   - el generador avisa «Este formato es de Fortox» si el cliente o el proyecto no son de
 *     Fortox (`esDelPropietario`), pero deja seguir.
 * Registrar otro = un módulo nuevo en src/modulos/ + `formatos: { <tipo>: { …, propio: true } }`
 * en la variante del cliente. Nada más cambia.
 *
 * ══ LA CLAY ═════════════════════════════════════════════════════════════════════
 * «Matriz Entrega de EPP's» de Ladrillera La Clay S.A.S. (Sistema Integrado de Gestión,
 * versión 0, fecha de edición 5/05/2026; el código viene en blanco en el papel). Solo cambia
 * la Entrega de EPP (no el reporte): hoja propia src/modulos/epp/HojaLaClay.tsx.
 * ════════════════════════════════════════════════════════════════════════════════
 */
import type { InfoFormato } from "@/modulos/contrato";
import type { Cliente, Config, Proyecto, TipoDoc } from "@/nucleo/tipos";

/** Cómo sale un tipo de documento en una variante (lo que no se indica queda como en el módulo). */
export interface FormatoVariante extends Partial<Pick<InfoFormato, "codigo" | "nombre" | "version" | "fecha">> {
  /** Etiquetas de campos que cambian en esta variante: «texto del formato SOTEC» → «texto de la variante». */
  etiquetas?: Record<string, string>;
  /**
   * Prefijo propio del consecutivo en esta variante (numeración aparte, p. ej. "RTF-001-26").
   * Sin él, el documento sigue la misma serie del módulo (RT-…), que es lo predeterminado.
   */
  prefijo?: string;
  /**
   * Formato propio del cliente: el tipo de documento solo existe en esta variante (no hay
   * versión SOTEC). Ver «Formatos propios de un cliente» arriba y `propietarioDe`.
   */
  propio?: boolean;
}

/** Hojas propias de las variantes (formatos que no son el de SOTEC con otra marca). */
export type HojaVariante = "fortox" | "sevin" | "laclay";

/** Marca y plantilla con la que sale un documento. */
export interface VarianteFormato {
  /** Clave estable (se guarda en el documento, el proyecto y el cliente). */
  clave: string;
  /** Marca que va en el encabezado y en el logo de texto («SOTEC», «FORTOX»). */
  marca: string;
  /** Texto del chip en el generador y en el detalle: «Formato: Servicios Fortox». */
  etiqueta: string;
  /** Logo (ruta en `public/`); sin él, la variante sale con su marca como logo de texto. */
  logo?: string;
  /** Fondo de las franjas de título del formato (`.hdr`). Por defecto, el verde de SOTEC. */
  colorEncabezado?: string;
  /** Color del logo de texto. */
  colorMarca?: string;
  /** Pie de la hoja principal y de las hojas anexas (por defecto, el del módulo). */
  pie?: string;
  pieAnexo?: string;
  /** Tipos de documento que salen con esta variante; los demás salen como SOTEC. La base cubre todos. */
  formatos: Partial<Record<TipoDoc, FormatoVariante>>;
  /** Datos de marca aún por confirmar: se avisa en el aplicativo (no en el papel). */
  provisional?: boolean;
  /** Hoja propia de la variante cuando su formato no es el de SOTEC con otra marca (p. ej. "fortox"). */
  hoja?: HojaVariante;
  /** Palabras del nombre del cliente que, sin otra indicación, eligen esta variante («sevin»). */
  clientes?: string[];
  /** Datos fijos que imprime la hoja propia: NIT, sedes con su PBX y la leyenda de vigilancia. */
  nit?: string;
  sedes?: [string, string][];
  vigilado?: string;
}

/** Clave de la variante por defecto. */
export const VARIANTE_BASE = "sotec";

/** SOTEC: el formato de cada módulo, sin cambios. */
const VARIANTE_SOTEC: VarianteFormato = { clave: VARIANTE_BASE, marca: "SOTEC", etiqueta: "Servicios SOTEC", formatos: {} };

/** FORTOX: su formato de reporte de mantenimiento (FORMA 7PA/F1-15), con hoja propia. */
const VARIANTE_FORTOX: VarianteFormato = {
  clave: "fortox",
  marca: "FORTOX",
  etiqueta: "Servicios Fortox",
  logo: "/variantes/fortox-logo.png",
  colorEncabezado: "#FABF8F", // franjas salmón del formato de Fortox
  colorMarca: "#0B2D5B",
  hoja: "fortox",
  clientes: ["fortox"],
  nit: "860.046.201-2",
  vigilado: "VIGILADO Supervigilancia R.2016100093177 de 02-11-2016.",
  sedes: [
    ["Bogotá", "(1) 7477878"],
    ["Cali", "(2) 4874747"],
    ["Medellín", "(4) 6048718"],
    ["Pereira", "(6) 3401290"],
    ["Buenaventura", "(2) 2978607"],
    ["Barranquilla", "(5) 3854969"],
    ["Bucaramanga", "(7) 6976753"],
  ],
  formatos: {
    // Fortox no maneja versión ni fecha del formato: solo la FORMA
    reporte: { nombre: "Reporte de mantenimiento de seguridad electrónica", codigo: "7PA/F1-15", version: "—", fecha: "—" },
    // Formato propio de Fortox (sin versión SOTEC): su acta de entrega del sistema instalado
    acta: { nombre: "Programación y acta de entrega del sistema de seguridad electrónica", codigo: "7PA/F1-13", version: "—", fecha: "—", propio: true },
  },
};

/** SEVIN: su «Informe de servicios» GSE-FO-03 (versión 03, octubre 2023), con hoja propia. */
const VARIANTE_SEVIN: VarianteFormato = {
  clave: "sevin",
  marca: "SEVIN",
  etiqueta: "Servicios Sevin",
  logo: "/variantes/sevin-logo.png",
  colorEncabezado: "#002060", // azul oscuro de las franjas del formato de Sevin
  colorMarca: "#002060",
  hoja: "sevin",
  clientes: ["sevin"],
  formatos: {
    reporte: { nombre: "Informe de servicios", codigo: "GSE-FO-03", version: "03", fecha: "Octubre 2023" },
  },
};

/** LA CLAY: su «Matriz Entrega de EPP's» (Sistema Integrado de Gestión, versión 0), con hoja propia. */
const VARIANTE_LACLAY: VarianteFormato = {
  clave: "laclay",
  marca: "LA CLAY",
  etiqueta: "Ladrillera La Clay",
  logo: "/variantes/laclay-logo.png",
  colorEncabezado: "#A6A6A6", // franja gris de los títulos de la matriz
  colorMarca: "#E36C0A",
  hoja: "laclay",
  clientes: ["la clay", "laclay"],
  formatos: {
    // El papel trae el código en blanco
    epp: { nombre: "Matriz Entrega de EPP's", codigo: "", version: "0", fecha: "5/05/2026" },
  },
};

/** Variantes con los datos reales de cada cliente (las del modo empresa). */
const VARIANTES_REALES: VarianteFormato[] = [VARIANTE_SOTEC, VARIANTE_FORTOX, VARIANTE_SEVIN, VARIANTE_LACLAY];

/**
 * Las mismas variantes con datos inventados, para la demo pública (pedido: «que en la demo los
 * datos sean random, no reales»): misma hoja y mismas claves, pero otra marca, NIT, sedes,
 * códigos de formato y palabras del cliente. El logo ya sale como el de la app (`LogoFormato`).
 */
const VARIANTES_FICTICIAS: VarianteFormato[] = [
  VARIANTE_SOTEC,
  {
    ...VARIANTE_FORTOX,
    marca: "VIGÍA",
    logo: undefined,
    etiqueta: "Servicios Vigía",
    clientes: ["vigia"],
    nit: "900.555.010-1",
    vigilado: "Leyenda de vigilancia de ejemplo · Resolución 0000 de 2020.",
    sedes: [
      ["Bogotá", "(601) 555 0101"],
      ["Cali", "(602) 555 0102"],
      ["Medellín", "(604) 555 0103"],
      ["Cartagena", "(605) 555 0104"],
    ],
    formatos: {
      reporte: { ...VARIANTE_FORTOX.formatos.reporte, codigo: "VG-MS-15" },
      acta: { ...VARIANTE_FORTOX.formatos.acta, codigo: "VG-AE-13" },
    },
  },
  {
    ...VARIANTE_SEVIN,
    marca: "ÓRBITA",
    logo: undefined,
    etiqueta: "Servicios Órbita",
    clientes: ["orbita"],
    formatos: { reporte: { ...VARIANTE_SEVIN.formatos.reporte, codigo: "OR-FO-03", fecha: "Enero 2025" } },
  },
  {
    ...VARIANTE_LACLAY,
    marca: "DEL NORTE",
    logo: undefined,
    etiqueta: "Ladrillera Del Norte",
    clientes: ["del norte"],
    formatos: { epp: { ...VARIANTE_LACLAY.formatos.epp, fecha: "1/02/2026" } },
  },
];

/** Variantes disponibles, en el orden de los selectores (las reales o, en la demo, las ficticias). */
export const VARIANTES: VarianteFormato[] = [...VARIANTES_REALES];

/** Texto en minúsculas, sin tildes ni signos, para comparar nombres. */
const plano = (t: string) => ` ${t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9ñ]+/g, " ")} `;

/** Variante que corresponde al nombre de un cliente («Sevin Ltda.» → sevin); undefined si ninguna. */
export function varianteDeNombreCliente(nombre?: string): string | undefined {
  if (!nombre?.trim()) return undefined;
  const n = plano(nombre);
  return VARIANTES.find((v) => v.clientes?.some((c) => n.includes(plano(c))))?.clave;
}

/** Variante por su clave; una clave desconocida o vacía es SOTEC (documentos antiguos). */
export function varianteDe(clave?: string | null): VarianteFormato {
  return VARIANTES.find((v) => v.clave === clave) ?? VARIANTE_SOTEC;
}

/** Variante dueña de un formato propio (sin versión SOTEC, `propio: true`); undefined si el tipo es de SOTEC. */
export function propietarioDe(tipo: TipoDoc): VarianteFormato | undefined {
  return VARIANTES.find((v) => v.formatos[tipo]?.propio);
}

/** Nombre del dueño para mostrar («FORTOX» → «Fortox», «LA CLAY» → «La Clay»). */
export const nombreVariante = (v: VarianteFormato) => v.marca.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());

/** Nombre del tipo en menús y «Nuevo»: el corto y, si es un formato propio, su dueño («Acta de entrega (Fortox)»). */
export function nombreTipo(tipo: TipoDoc, corto: string): string {
  const dueño = propietarioDe(tipo);
  return dueño ? `${corto} (${nombreVariante(dueño)})` : corto;
}

/**
 * Si la variante cambia ese tipo de documento. La base los cubre todos, menos los formatos
 * propios de un cliente (esos solo los cubre su dueño).
 */
export const cubre = (v: VarianteFormato, tipo: TipoDoc) => (v.clave === VARIANTE_BASE ? !propietarioDe(tipo) : Boolean(v.formatos[tipo]));

/** Variante con la que sale un tipo de documento: la pedida si lo cubre; si no, la dueña del formato o SOTEC. */
export function varianteParaTipo(tipo: TipoDoc, clave?: string | null): VarianteFormato {
  const v = varianteDe(clave);
  return cubre(v, tipo) ? v : (propietarioDe(tipo) ?? VARIANTE_SOTEC);
}

/** Control documental del formato en una variante (lo que la variante no define, del módulo). */
export function formatoEnVariante(base: InfoFormato, tipo: TipoDoc, clave?: string | null): InfoFormato {
  const f = varianteParaTipo(tipo, clave).formatos[tipo];
  if (!f) return base;
  return { ...base, codigo: f.codigo ?? base.codigo, nombre: f.nombre ?? base.nombre, version: f.version ?? base.version, fecha: f.fecha ?? base.fecha };
}

/** Etiqueta de un campo en la variante («Cliente» u otra si la variante la cambia). */
export const etiquetaEnVariante = (tipo: TipoDoc, clave: string | null | undefined, texto: string) => varianteParaTipo(tipo, clave).formatos[tipo]?.etiquetas?.[texto] ?? texto;

/** Prefijo propio del consecutivo en la variante (undefined = misma serie del módulo). */
export const prefijoVariante = (tipo: TipoDoc, clave?: string | null) => varianteParaTipo(tipo, clave).formatos[tipo]?.prefijo || undefined;

/** Clave del contador de consecutivos: la serie del módulo o, con prefijo propio, la de la variante. */
export function serieConsecutivo(tipo: TipoDoc, clave: string | null | undefined, anio: string): string {
  return prefijoVariante(tipo, clave) ? `${tipo}.${varianteParaTipo(tipo, clave).clave}-${anio}` : `${tipo}-${anio}`;
}

// ── Tipos de proyecto (Configuración) ───────────────────────────────────────────

/** Tipo de proyecto: cada uno define con qué variante de formato salen sus documentos. */
export interface TipoProyecto {
  /** Nombre visible y clave (se guarda en `Proyecto.tipo`). */
  nombre: string;
  /** Clave de la variante de formato. */
  variante: string;
}

/** Tipo de proyecto por defecto (los proyectos nuevos y los antiguos sin tipo). */
export const TIPO_PROYECTO_BASE = "Servicios SOTEC";

const TIPOS_REALES: TipoProyecto[] = [
  { nombre: TIPO_PROYECTO_BASE, variante: VARIANTE_BASE },
  { nombre: "Servicios Fortox", variante: "fortox" },
  { nombre: "Servicios Sevin", variante: "sevin" },
  { nombre: "Obra La Clay", variante: "laclay" },
];
const TIPOS_FICTICIOS: TipoProyecto[] = [
  { nombre: TIPO_PROYECTO_BASE, variante: VARIANTE_BASE },
  { nombre: "Servicios Vigía", variante: "fortox" },
  { nombre: "Servicios Órbita", variante: "sevin" },
  { nombre: "Obra Del Norte", variante: "laclay" },
];

/** Tipos de proyecto de fábrica; la administración agrega más en Configuración. */
export const TIPOS_PROYECTO_BASE: TipoProyecto[] = [...TIPOS_REALES];

/** Si están puestas las marcas ficticias de la demo (para rehacer lo que se calculó con las otras). */
export const marcasFicticias = () => VARIANTES[1] !== VARIANTES_REALES[1];

/** Nombre del cliente dueño de un formato propio («Fortox»; en la demo, «Vigía»); "" si es de SOTEC. */
export function nombreDueño(tipo: TipoDoc): string {
  const d = propietarioDe(tipo);
  return d ? nombreVariante(d) : "";
}

/**
 * Demo pública: cambia, en su sitio, las variantes y los tipos de proyecto de fábrica por los de
 * datos inventados (`true`) o vuelve a los reales (`false`, el modo empresa). Lo llama el
 * proveedor de datos al saber el modo, antes de dibujar documentos.
 */
export function usarMarcasFicticias(si: boolean): void {
  const v = si ? VARIANTES_FICTICIAS : VARIANTES_REALES;
  if (VARIANTES[1] === v[1]) return;
  VARIANTES.splice(0, VARIANTES.length, ...v);
  TIPOS_PROYECTO_BASE.splice(0, TIPOS_PROYECTO_BASE.length, ...(si ? TIPOS_FICTICIOS : TIPOS_REALES));
}

/** Tipos de proyecto de la organización (los de Configuración o, si no hay, los de fábrica). */
export function tiposProyectoDe(config: Pick<Config, "tiposProyecto">): TipoProyecto[] {
  const propios = config.tiposProyecto?.filter((t) => t.nombre.trim()) ?? [];
  return propios.length ? propios : TIPOS_PROYECTO_BASE;
}

/** Variante de un tipo de proyecto por su nombre (sin importar mayúsculas); undefined si no existe. */
export function varianteDeTipoProyecto(config: Pick<Config, "tiposProyecto">, tipo?: string): string | undefined {
  const t = tipo?.trim().toLowerCase();
  if (!t) return undefined;
  return tiposProyectoDe(config).find((x) => x.nombre.trim().toLowerCase() === t)?.variante;
}

/**
 * Variante con la que sale un documento nuevo o en borrador: la elegida en el documento;
 * si no, la del tipo del proyecto; si no, la del cliente (formato por defecto o su nombre);
 * si no, SOTEC. Siempre se devuelve una que cubra el tipo de documento (FORTOX no cambia,
 * p. ej., los gastos): la que no lo cubre se salta y decide la siguiente. Sin `elegida`, es
 * la variante sugerida.
 */
export function resolverVariante(a: {
  tipo: TipoDoc;
  proyecto?: Pick<Proyecto, "tipo"> | null;
  cliente?: (Pick<Cliente, "variante"> & Partial<Pick<Cliente, "nombre">>) | null;
  config: Pick<Config, "tiposProyecto">;
  /** Variante elegida en el documento (asistente o selector «Formato»). */
  elegida?: string;
}): string {
  // Formato propio de un cliente (acta de Fortox): siempre el de su dueño
  const dueño = propietarioDe(a.tipo);
  if (dueño) return dueño.clave;
  if (a.elegida) return varianteParaTipo(a.tipo, a.elegida).clave;
  // En orden: proyecto, formato del cliente, nombre del cliente; vale el primero que cubra el tipo
  const candidatas = [varianteDeTipoProyecto(a.config, a.proyecto?.tipo), a.cliente?.variante, varianteDeNombreCliente(a.cliente?.nombre)];
  const clave = candidatas.find((c) => c && VARIANTES.some((v) => v.clave === c && cubre(v, a.tipo)));
  return clave ?? VARIANTE_BASE;
}

/**
 * Formato propio de un cliente: si el documento es de ese cliente. Cuenta el tipo del proyecto
 * («Servicios Fortox»), el formato por defecto del cliente o su nombre («Oficina Fortox»).
 * `propietario` undefined = el tipo no es un formato propio (siempre `coincide`).
 */
export function esDelPropietario(a: {
  tipo: TipoDoc;
  proyecto?: Pick<Proyecto, "tipo"> | null;
  cliente?: (Pick<Cliente, "variante"> & Partial<Pick<Cliente, "nombre">>) | null;
  config: Pick<Config, "tiposProyecto">;
}): { propietario?: VarianteFormato; coincide: boolean } {
  const propietario = propietarioDe(a.tipo);
  if (!propietario) return { coincide: true };
  const candidatas = [varianteDeTipoProyecto(a.config, a.proyecto?.tipo), a.cliente?.variante, varianteDeNombreCliente(a.cliente?.nombre)];
  return { propietario, coincide: candidatas.includes(propietario.clave) };
}

/**
 * Formatos que se pueden elegir para un tipo de documento: las variantes que lo cubren, en el
 * orden de `VARIANTES`. Con una sola (solo SOTEC), no hace falta preguntar.
 */
export function formatosPara(tipo: TipoDoc): VarianteFormato[] {
  const r = VARIANTES.filter((v) => cubre(v, tipo));
  return r.length > 1 ? r : [];
}
