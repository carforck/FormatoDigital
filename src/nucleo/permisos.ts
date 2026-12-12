/**
 * Permisos por rol en la app: matriz de acciones y reglas de quién ve, edita o
 * revisa cada documento, cuenta y proyecto. Replican las políticas RLS y los
 * triggers de la base (0008 separación de funciones, 0009 proyectos, 0011 lo
 * comercial solo admin, 0013 trabajo de campo); `DemoProvider` los vuelve a
 * aplicar en cada acción.
 */
import type { CuentaCobro } from "@/modulos/cobros/tipos";
import { infoDoc } from "@/modulos/registro";
import { admiteAnexos } from "@/nucleo/anexos";
import { cotizacionDe } from "@/modulos/requerimientos/conversion";
import type { Documento, Proyecto, Rol, TipoDoc, Usuario } from "@/nucleo/tipos";

/** Acciones que un rol puede tener (ver `MATRIZ` y `DESCRIPCION_ACCION`). */
export type Accion =
  | "crear"
  | "cotizar"
  | "ver_todos"
  | "revisar"
  | "cerrar_permiso"
  | "firmar_cliente"
  | "clientes"
  | "registrar_clientes"
  | "cobros"
  | "proyectos"
  | "equipos"
  | "agenda"
  | "asignar_actividades"
  | "ver_cobros"
  | "usuarios"
  | "config"
  | "auditoria"
  | "mapa";

/**
 * Matriz de roles. Lo COMERCIAL (cotizaciones y cuentas de cobro: `cotizar`, `cobros`,
 * `ver_cobros`) es solo de la administración; el técnico y el Coordinador SST no lo ven.
 * El cliente consulta sus cotizaciones (por `visibleCliente`) y sus cuentas emitidas.
 */
const MATRIZ: Record<Rol, Accion[]> = {
  tecnico: ["crear", "registrar_clientes", "equipos", "agenda"],
  supervisor: ["crear", "ver_todos", "revisar", "cerrar_permiso", "clientes", "registrar_clientes", "proyectos", "equipos", "agenda", "asignar_actividades"],
  admin: ["crear", "cotizar", "ver_todos", "revisar", "cerrar_permiso", "clientes", "registrar_clientes", "cobros", "ver_cobros", "proyectos", "equipos", "agenda", "asignar_actividades", "usuarios", "config", "auditoria", "mapa"],
  cliente: ["firmar_cliente", "ver_cobros"],
};

/** Texto de cada acción para la pantalla de usuarios y roles. */
export const DESCRIPCION_ACCION: Record<Accion, string> = {
  crear: "Crear reportes, permisos, legalizaciones de gastos, entregas de EPP, requerimientos y actas de entrega",
  cotizar: "Crear, aprobar y enviar cotizaciones al cliente (comercial)",
  ver_todos: "Ver documentos de todo el equipo",
  revisar: "Aprobar o rechazar documentos",
  cerrar_permiso: "Cerrar permisos de trabajo",
  firmar_cliente: "Firmar reportes como cliente",
  clientes: "Gestionar clientes (editar, desactivar y eliminar)",
  registrar_clientes: "Agregar al directorio el cliente nuevo escrito en un formato",
  cobros: "Crear y emitir cuentas de cobro (comercial)",
  proyectos: "Crear y gestionar proyectos",
  equipos: "Registrar, editar y retirar equipos de los clientes",
  agenda: "Ver el calendario de actividades (el técnico, solo las suyas, y marca su estado)",
  asignar_actividades: "Asignar actividades a los técnicos en el calendario (crear, editar, reasignar y eliminar)",
  ver_cobros: "Consultar cuentas de cobro",
  usuarios: "Gestionar usuarios y roles",
  config: "Configurar formatos y consecutivos",
  auditoria: "Consultar la auditoría",
  mapa: "Ver el mapa del sistema (módulos, base de datos y permisos)",
};

/** Todas las acciones, en el orden de `DESCRIPCION_ACCION`. */
export const ACCIONES = Object.keys(DESCRIPCION_ACCION) as Accion[];

/** Si el rol tiene la acción en la matriz. */
export function puede(rol: Rol, accion: Accion): boolean {
  return MATRIZ[rol].includes(accion);
}

/**
 * Si el perfil tiene acceso al módulo de un tipo de documento. El personal interno
 * necesita el permiso que exige el módulo (`requiere`, p. ej. `cotizar`); el cliente
 * ve en su portal los formatos visibles para él (`visibleCliente`).
 */
export function puedeUsarTipo(rol: Rol, tipo: TipoDoc): boolean {
  const info = infoDoc(tipo);
  if (rol === "cliente") return info.visibleCliente;
  return !info.requiere || puede(rol, info.requiere);
}

/** Si el perfil diligencia documentos nuevos de ese tipo (generador, «Nuevo», duplicar). */
export function puedeCrearTipo(rol: Rol, tipo: TipoDoc): boolean {
  return puede(rol, "crear") && puedeUsarTipo(rol, tipo);
}

/** Qué documentos ve cada usuario. */
export function puedeVerDoc(u: Usuario, d: Documento): boolean {
  // Módulos restringidos (lo comercial): sin el permiso no se ven, ni los propios
  if (!puedeUsarTipo(u.rol, d.tipo)) return false;
  if (puede(u.rol, "ver_todos")) return true;
  // Igual que la política documentos_ver de la base: solo aprobados o cerrados, y nunca
  // formatos internos (gastos; formatos.visible_cliente = false)
  if (u.rol === "cliente") return infoDoc(d.tipo).visibleCliente && d.clienteId === u.clienteId && (d.estado === "aprobado" || d.estado === "cerrado");
  return d.autorId === u.id;
}

/** Acción del historial al corregir un documento mientras sigue en revisión. */
export const CORRIGIO_EN_REVISION = "Corrigió mientras estaba en revisión";

/**
 * En revisión y sin que nadie lo haya revisado todavía: desde el último «Envió a revisión»
 * solo hay movimientos del autor (corregirlo, la firma del cliente en sitio). Si el revisor
 * ya actuó (aprobó, rechazó o dejó cualquier otro evento), deja de serlo.
 */
export function revisionSinTocar(d: Documento): boolean {
  if (d.estado !== "en_revision" || infoDoc(d.tipo).flujo.aprobarAlEnviar) return false;
  const i = d.historial.map((e) => e.accion).lastIndexOf("Envió a revisión");
  return d.historial.slice(i + 1).every((e) => e.usuarioId === d.autorId);
}

/**
 * Solo el autor edita su documento: en borrador o rechazado y, en revisión, mientras nadie
 * lo haya revisado (pedido de Magno: corrige sin retirarlo y sigue en revisión). Aprobado o
 * cerrado ya no se modifica. Los revisores no editan contenido ajeno: lo aprueban o lo
 * devuelven con motivo (separación de funciones del SGC; la base de datos aplica la misma regla).
 */
export function puedeEditarDoc(u: Usuario, d: Documento): boolean {
  if (u.rol === "cliente" || !puedeUsarTipo(u.rol, d.tipo) || d.autorId !== u.id) return false;
  return d.estado === "borrador" || d.estado === "rechazado" || revisionSinTocar(d);
}

/**
 * Quién agrega o quita documentos anexos (reporte técnico y cotización). Igual que lo que
 * acepta guardar_espacio (0016): la administración siempre; el autor mientras no esté aprobado
 * ni cerrado (lo aprobado no cambia de contenido); el supervisor no toca el contenido ajeno.
 */
export function puedeAnexar(u: Usuario, d: Documento): boolean {
  if (!admiteAnexos(d.tipo) || u.rol === "cliente" || !puedeUsarTipo(u.rol, d.tipo)) return false;
  if (u.rol === "admin") return true;
  return d.autorId === u.id && d.estado !== "aprobado" && d.estado !== "cerrado";
}

/**
 * El autor retira su envío mientras sigue en revisión (pedido de Magno): vuelve a borrador
 * para corregirlo y reenviarlo. Ya aprobado no se retira: solo el revisor lo devuelve con
 * motivo (rechazo). No aplica a lo que se aprueba al enviar (cotización).
 */
export function puedeRetirarDoc(u: Usuario, d: Documento): boolean {
  return d.autorId === u.id && d.estado === "en_revision" && u.rol !== "cliente" && puedeUsarTipo(u.rol, d.tipo) && !infoDoc(d.tipo).flujo.aprobarAlEnviar;
}

/**
 * El autor toma en sitio la firma del cliente (su «recibido») que faltó antes de enviar:
 * en revisión (queda para cuando se apruebe) o ya aprobado (lo cierra). Solo formatos que
 * cierra la firma del cliente y pasan por revisión (reporte).
 */
export function puedeFirmaClienteEnSitio(u: Usuario, d: Documento): boolean {
  const { flujo } = infoDoc(d.tipo);
  const campo = flujo.campoFirmaCliente;
  if (flujo.cierre !== "cliente" || !campo || flujo.aprobarAlEnviar) return false;
  const firmado = String((d.datos as unknown as Record<string, unknown>)[campo] ?? "").startsWith("data:image/");
  return d.autorId === u.id && u.rol !== "cliente" && puedeUsarTipo(u.rol, d.tipo) && (d.estado === "en_revision" || d.estado === "aprobado") && !firmado;
}

/** Revisa (aprueba o rechaza) un revisor, sobre un documento en revisión que no sea suyo. */
export function puedeRevisarDoc(u: Usuario, d: Documento): boolean {
  return puede(u.rol, "revisar") && puedeUsarTipo(u.rol, d.tipo) && d.estado === "en_revision" && d.autorId !== u.id;
}

/**
 * Convierte un requerimiento en cotización (pedido de Magno) quien puede crear cotizaciones
 * (la administración), una sola vez: si ya hay una cotización con ese origen, no. En revisión o
 * ya aprobado, también el que creó la misma administración (decisión de Magno: quien cotiza
 * aprueba el pedido al convertirlo, aunque sea suyo). En borrador o rechazado, no.
 */
export function puedeConvertirRequerimiento(u: Usuario, d: Documento, documentos: Documento[]): boolean {
  if (d.tipo !== "requerimiento" || !puedeCrearTipo(u.rol, "cotizacion") || cotizacionDe(d.id, documentos)) return false;
  return d.estado === "aprobado" || d.estado === "en_revision";
}

/**
 * Datos sensibles de un documento (claves del panel de alarma del acta de entrega, ver
 * @/modulos/actas/claves): los ven, con «Mostrar», el autor, la coordinación (supervisor) y la
 * administración (quienes revisan); el cliente y los demás, enmascarados (●●●●). /imprimir los
 * imprime solo para estos mismos perfiles.
 */
export function puedeVerSensibles(u: Usuario, d: Pick<Documento, "autorId" | "tipo">): boolean {
  if (u.rol === "cliente" || !puedeUsarTipo(u.rol, d.tipo)) return false;
  return d.autorId === u.id || puede(u.rol, "revisar");
}

/** El cliente solo ve sus cuentas ya emitidas; la administración, todas. */
export function puedeVerCuenta(u: Usuario, c: CuentaCobro): boolean {
  if (puede(u.rol, "cobros")) return true;
  return u.rol === "cliente" && c.clienteId === u.clienteId && ["emitida", "enviada", "pagada"].includes(c.estado);
}

/**
 * Qué proyectos ve cada usuario (igual que la política proyectos_ver de 0009):
 * administración y SST, todos; el técnico, los activos (para elegir) y los que
 * tienen documentos suyos; el cliente, solo los de su empresa.
 */
export function puedeVerProyecto(u: Usuario, p: Proyecto, documentos: Documento[] = []): boolean {
  if (puede(u.rol, "ver_todos")) return true;
  if (u.rol === "cliente") return p.clienteId === u.clienteId;
  return p.estado === "activo" || p.responsableId === u.id || documentos.some((d) => d.proyectoId === p.id && d.autorId === u.id);
}
